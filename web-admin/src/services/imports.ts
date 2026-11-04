import type {
  ImportBatch,
  ImportKind,
  User,
  WorkspaceState,
} from "../models/business";
import type { Expense, Project } from "../types";
import { entities } from "../models/business";
import { importSchemas } from "./import-schema";
import {
  entityAllowed,
  hasPermission,
  projectAllowed,
  scopeFor,
  requirePermission,
} from "./access";
import { copy, validDay } from "../composables/query";
import { cents, decimal, today, uid } from "../utils/money";
import { saveProject, validateExpense, logAction } from "./business-domain";
export interface SourceRow {
  row: number;
  values: Record<string, string>;
}
export interface ImportError {
  row: number;
  column: string;
  message: string;
  value: string;
}
export interface ImportPreview {
  rows: SourceRow[];
  errors: ImportError[];
  records: number;
}
export const MAX_IMPORT_ROWS = 5000;
const blank = (s: unknown) => String(s ?? "").trim();
function needMoney(v: string, positive = false) {
  const amount = cents(v || "0");
  if (
    amount < 0n ||
    (positive && amount === 0n) ||
    amount >= 100000000000000000000n
  )
    throw new Error(
      positive ? "须为大于0且不超过字段精度的金额" : "须为非负金额",
    );
  return decimal(amount);
}
function day(v: string) {
  if (!validDay(v)) throw new Error("须为有效的YYYY-MM-DD日期");
  return v;
}
function integer(v: string, positive = false) {
  if (!/^\d+$/.test(v || "0")) throw new Error("须为非负整数");
  const n = Number(v || "0");
  if (!Number.isSafeInteger(n) || n > 1000000000 || (positive && n === 0))
    throw new Error("数量超出范围或不是正整数");
  return n;
}
function entity(v: string, user: User) {
  const e = entities.find((e) => e.code === v || e.id === v || e.name === v);
  if (!e || !entityAllowed(user, e.id))
    throw new Error("法人编码不存在或不在授权范围");
  return e.id;
}
function project(v: string, s: WorkspaceState, user: User) {
  const p = s.projects.find((p) => p.code === v);
  if (!p || !projectAllowed(s, user, p))
    throw new Error("项目不存在或不在授权范围");
  return p;
}
function dict(s: WorkspaceState, type: string, name: string) {
  if (
    !s.dictionaries.some(
      (d) =>
        d.type === type &&
        d.name === name &&
        d.enabled &&
        (!d.effectiveFrom || d.effectiveFrom <= today()) &&
        (!d.effectiveTo || d.effectiveTo >= today()),
    )
  )
    throw new Error("字典值不存在、未启用或不在有效期");
}
/** Validate against a private copy, so failed previews and stale commits cannot mutate live state. */
export function prepareImport(
  kind: ImportKind,
  rows: SourceRow[],
  state: WorkspaceState,
  user: User,
  batchId = "preview",
): { preview: ImportPreview; next: WorkspaceState } {
  const schema = importSchemas[kind];
  requirePermission(state, user, schema.permission);
  const next = copy(state);
  const errors: ImportError[] = [];
  const expenseGroups = new Map<string, { expense: Expense; rows: number[] }>();
  let records = 0;
  const error = (row: number, column: string, message: string, value = "") =>
    errors.push({ row, column, message, value });
  if (!rows.length) error(1, "文件", "没有可导入的数据");
  if (rows.length > MAX_IMPORT_ROWS)
    error(1, "文件", `单次最多${MAX_IMPORT_ROWS}行`);
  for (const row of rows.slice(0, MAX_IMPORT_ROWS)) {
    const v = Object.fromEntries(
      Object.entries(row.values).map(([k, v]) => [k, blank(v)]),
    );
    let missing = false;
    for (const column of schema.columns)
      if (column.required && !v[column.key]) {
        error(row.row, column.label, "必填字段为空");
        missing = true;
      }
    if (missing) continue;
    try {
      if (kind === "projects") {
        const entityId = entity(v.entity!, user);
        dict(next, "项目类型", v.category!);
        const owner = next.users.find(
          (u) =>
            u.employeeCode === v.owner &&
            u.enabled &&
            u.entityIds.includes(entityId),
        );
        if (!owner) throw new Error("负责人工号不存在、已停用或不属于该法人");
        const p: Project = {
          id: uid("project"),
          code: v.code!,
          entityId,
          name: v.name!,
          customer: v.customer!,
          owner: owner.name,
          color: "blue",
          category: v.category!,
          status: "草稿",
          budget: needMoney(v.budget!, true),
          estimatedRevenue: needMoney(v.estimatedRevenue!),
          estimatedCost: needMoney(v.estimatedCost!),
          startDate: day(v.start!),
          endDate: day(v.end!),
          revenue: "0.00",
          cost: "0.00",
          progress: 0,
          description: v.remark,
          creatorId: user.id,
          members: [user.id, owner.id],
          createdAt: today(),
        };
        saveProject(next, user, p, false);
        records++;
      } else if (kind === "expenses") {
        const employee = next.users.find(
          (u) => u.employeeCode === v.employee && u.enabled,
        );
        if (!employee) throw new Error("申请人工号不存在或已停用");
        if (
          scopeFor(next.roles, user, "expense.import") === "self" &&
          employee.id !== user.id
        )
          throw new Error("只能导入本人报销");
        const p = project(v.project!, next, user);
        if (!employee.entityIds.includes(p.entityId))
          throw new Error("申请人与项目法人不一致");
        if (!["差旅报销", "日常报销", "项目费用"].includes(v.expenseType!))
          throw new Error("报销类型无效");
        dict(next, "费用类别", v.category!);
        if (!["员工垫付", "公司卡"].includes(v.payer!))
          throw new Error("支付方必须为员工垫付或公司卡");
        if (next.expenses.some((e) => e.code === v.code))
          throw new Error("报销单号已存在");
        let group = expenseGroups.get(v.code!);
        if (!group) {
          group = {
            expense: {
              id: uid("expense"),
              code: v.code!,
              title: v.title!,
              applicant: employee.name,
              applicantId: employee.id,
              department: employee.department,
              projectId: p.id,
              amount: "0.00",
              date: day(v.date!),
              createdAt: today(),
              source: "LOCAL",
              status: "草稿",
              remark: "",
              expenseType: v.expenseType,
              advanceOffset: "0.00",
              payee: v.payee || employee.name,
              payeeAccount: v.payeeAccount || "",
              payeeBank: v.payeeBank || "",
              lines: [],
              attachments: [],
            },
            rows: [],
          };
          expenseGroups.set(v.code!, group);
        }
        const e = group.expense;
        if (
          e.applicantId !== employee.id ||
          e.title !== v.title ||
          e.payee !== (v.payee || employee.name) ||
          e.payeeBank !== (v.payeeBank || "") ||
          e.payeeAccount !== (v.payeeAccount || "") ||
          e.expenseType !== v.expenseType
        )
          throw new Error("同一报销单号的单头字段不一致");
        const otherProject = next.projects.find((p) => p.id === e.projectId)!;
        if (otherProject.entityId !== p.entityId)
          throw new Error("同一报销单不能跨法人");
        e.lines!.push({
          id: uid("expense-line"),
          projectId: p.id,
          date: day(v.date!),
          category: v.category!,
          amount: needMoney(v.amount!, true),
          tax: needMoney(v.tax!),
          nonDeductibleTax: needMoney(v.nonDeductibleTax!),
          invoiceNumber: v.invoice || "",
          payer: v.payer as "员工垫付" | "公司卡",
          remark: v.remark || "",
        });
        group.rows.push(row.row);
      } else if (kind === "ledger-receivable" || kind === "ledger-payable") {
        const entityId = entity(v.entity!, user);
        const p = project(v.project!, next, user);
        if (p.entityId !== entityId) throw new Error("项目与法人不一致");
        if (
          next.ledger.some(
            (l) =>
              l.code === v.code ||
              (l.sourceRef === v.sourceRef &&
                l.kind === (kind === "ledger-receivable" ? "应收" : "应付")),
          )
        )
          throw new Error("单据编号或来源单号重复");
        const date = day(v.date!),
          due = day(v.due!);
        if (due < date) throw new Error("到期日期不能早于账单日期");
        next.ledger.push({
          id: uid("ledger"),
          code: v.code!,
          kind: kind === "ledger-receivable" ? "应收" : "应付",
          party: v.party!,
          projectId: p.id,
          amount: needMoney(v.amount!, true),
          settled: "0.00",
          date,
          dueDate: due,
          source: v.source!,
          sourceRef: v.sourceRef!,
          contractNo: v.contract || "",
          creatorId: user.id,
          accountingDate: date,
        });
        records++;
      } else if (kind === "stock") {
        const entityId = entity(v.entity!, user);
        if (!["公司仓", "项目仓"].includes(v.warehouseType!))
          throw new Error("仓库类型必须为公司仓或项目仓");
        const p = v.project ? project(v.project, next, user) : undefined;
        if (
          (v.warehouseType === "项目仓" && !p) ||
          (v.warehouseType === "公司仓" && p)
        )
          throw new Error("项目仓必须填写项目，公司仓项目须留空");
        if (p && p.entityId !== entityId)
          throw new Error("项目仓与项目不属于同一法人");
        const existingWarehouse = next.stock.find(
          (s) => s.warehouse === v.warehouse,
        );
        if (
          existingWarehouse &&
          (existingWarehouse.entityId !== entityId ||
            existingWarehouse.warehouseType !== v.warehouseType ||
            existingWarehouse.projectId !== p?.id)
        )
          throw new Error("仓库归属与已有仓库不一致");
        if (
          next.counts.some(
            (c) =>
              c.warehouse === v.warehouse &&
              ["盘点中", "待复核"].includes(c.status),
          )
        )
          throw new Error("仓库盘点冻结中，禁止导入库存");
        if (
          next.stock.some(
            (s) =>
              s.entityId === entityId &&
              s.warehouse === v.warehouse &&
              s.sku === v.sku &&
              (s.batch || "") === (v.batch || ""),
          )
        )
          throw new Error("该仓库、物料及批次组合已存在，不得覆盖已有库存");
        const existingMaterial = next.stock.find((s) => s.sku === v.sku);
        if (
          existingMaterial &&
          (existingMaterial.name !== v.name || existingMaterial.unit !== v.unit)
        )
          throw new Error("物料编码与已有名称或基本单位不一致");
        dict(next, "物料分类", v.category!);
        const date = day(v.date!);
        if (date > today()) throw new Error("期初日期不能晚于当前日期");
        const item = {
          id: uid("stock"),
          sku: v.sku!,
          name: v.name!,
          specification: v.specification || "",
          category: v.category!,
          unit: v.unit!,
          entityId,
          warehouse: v.warehouse!,
          warehouseType: v.warehouseType as "公司仓" | "项目仓",
          projectId: p?.id,
          quantity: integer(v.quantity!, true),
          reserved: 0,
          frozen: 0,
          inTransit: 0,
          minimum: integer(v.minimum!),
          unitCost: needMoney(v.unitCost!),
          color: "blue",
          location: v.location || "",
          batch: v.batch || "",
          createdAt: date,
        };
        next.stock.push(item);
        next.movements.push({
          id: uid("opening"),
          groupId: batchId,
          stockId: item.id,
          date,
          type: "期初入库",
          quantity: item.quantity,
          cost: "0.00",
          operator: user.name,
          remark: `期初导入 ${batchId}`,
        });
        records++;
      } else if (kind === "bank") {
        const account = next.bankAccounts.find(
          (a) => a.id === v.account && entityAllowed(user, a.entityId),
        );
        if (!account) throw new Error("银行账户编号不存在或无权限");
        if (!["收入", "支出"].includes(v.direction!))
          throw new Error("收支方向必须为收入或支出");
        if (
          next.bankTransactions.some(
            (t) =>
              t.accountId === account.id && t.transactionNo === v.transactionNo,
          )
        )
          throw new Error("同银行账户的交易号已存在");
        const date = day(v.date!);
        if (date > today()) throw new Error("交易日期不能晚于当前日期");
        next.bankTransactions.push({
          id: uid("bank-transaction"),
          accountId: account.id,
          transactionNo: v.transactionNo!,
          date,
          direction: v.direction as "收入" | "支出",
          party: v.party!,
          partyAccount: v.partyAccount || "",
          amount: needMoney(v.amount!, true),
          allocated: "0.00",
          summary: v.summary || "",
          batchId,
        });
        records++;
      } else {
        if (!["费用类别", "物料分类", "项目类型"].includes(v.type!))
          throw new Error("字典类型不允许通过普通业务导入维护");
        if (!/^[A-Z][A-Z0-9_]{1,39}$/.test(v.code!))
          throw new Error("字典编码须为2至40位大写字母、数字或下划线");
        const entityId = v.entity ? entity(v.entity, user) : "all";
        if (entityId === "all" && scopeFor(next.roles, user) !== "all")
          throw new Error("共用字典需要全局管理权限");
        if (
          next.dictionaries.some(
            (d) =>
              d.type === v.type &&
              d.code === v.code &&
              (d.entityId || "all") === entityId,
          )
        )
          throw new Error("同类型与法人范围下字典编码已存在");
        const from = day(v.from!),
          to = v.to ? day(v.to) : "";
        if (to && to < from) throw new Error("失效日期不能早于生效日期");
        next.dictionaries.push({
          id: uid("dictionary"),
          type: v.type!,
          code: v.code!,
          name: v.name!,
          entityId,
          sort: integer(v.sort!),
          effectiveFrom: from,
          effectiveTo: to,
          enabled: false,
          used: false,
          version: 0,
          updatedAt: today(),
          updatedBy: user.name,
        });
        records++;
      }
    } catch (e) {
      error(row.row, "业务校验", (e as Error).message);
    }
  }
  for (const { expense, rows: sourceRows } of expenseGroups.values()) {
    try {
      const applicant = next.users.find((u) => u.id === expense.applicantId)!;
      const ownerContext = { ...user, id: applicant.id };
      validateExpense(next, ownerContext, expense, false);
      next.expenses.unshift(expense);
      records++;
    } catch (e) {
      for (const row of sourceRows)
        error(row, "报销明细", (e as Error).message);
    }
  }
  return { preview: { rows, errors, records }, next };
}
export function commitPreparedImport(
  kind: ImportKind,
  rows: SourceRow[],
  s: WorkspaceState,
  user: User,
  batch: ImportBatch,
) {
  if (
    s.importBatches.some(
      (b) => b.kind === kind && b.checksum === batch.checksum,
    )
  )
    throw new Error("该文件已成功导入，不能重复提交");
  const { preview, next } = prepareImport(kind, rows, s, user, batch.id);
  if (preview.errors.length)
    throw new Error("数据或权限已变化，请重新校验后导入");
  next.importBatches.unshift({ ...batch, count: preview.records });
  logAction(
    next,
    user,
    "导入数据",
    batch.id,
    `${importSchemas[kind].name} ${preview.records}条`,
  );
  return next;
}
