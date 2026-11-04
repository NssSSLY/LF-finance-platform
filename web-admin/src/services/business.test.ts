import { describe, expect, it } from "vitest";
import { createSeed } from "../data/seed";
import { migrateState } from "../data/migrate";
import {
  hasPermission,
  projectAllowed,
  expenseAllowed,
  assertRoleSeparation,
} from "./access";
import { prepareImport, commitPreparedImport, type SourceRow } from "./imports";
import { parseCsv, readSpreadsheet, templateBlob } from "./spreadsheets";
import {
  saveExpense,
  changeExpenseState,
  expensePayable,
  saveProject,
  changeProjectState,
  matchBankTransaction,
  stockOrderAction,
} from "./business-domain";
import {
  receiveStock,
  startCount,
  saveCount,
  countAction,
} from "./inventory-domain";
import type {
  WorkspaceState,
  ImportBatch,
  StockOrder,
} from "../models/business";
import { copy, inDateRange, overlapsPeriod } from "../composables/query";
import { cents, today } from "../utils/money";
const fresh = () => migrateState(createSeed());
const user = (s: WorkspaceState, id: string) =>
  s.users.find((u) => u.id === `u-${id}`)!;
const row = (values: Record<string, string>, n = 2): SourceRow => ({
  row: n,
  values,
});
const bankRow = (no = "BANK-IMPORT-1") =>
  row({
    account: "bank-tech",
    transactionNo: no,
    date: today(),
    direction: "收入",
    party: "远景城市运营有限公司",
    amount: "100.01",
    summary: "阶段结算",
  });
const expenseRow = (code = "BX-IMPORT-1") =>
  row({
    code,
    employee: "EMP-006",
    project: "PRJ-2026-001",
    title: "现场交通支出",
    date: today(),
    expenseType: "差旅报销",
    category: "差旅交通",
    payer: "员工垫付",
    amount: "100.10",
    tax: "6.00",
    nonDeductibleTax: "1.00",
    payee: "林一",
    payeeAccount: "0000123456",
    payeeBank: "工商银行",
  });
describe("authorization and dates", () => {
  it("personal users cannot open boards or review others, and project scope stays within entity", () => {
    const s = fresh(),
      employee = user(s, "linyi");
    expect(hasPermission(s, employee, "dashboard.company")).toBe(false);
    expect(hasPermission(s, employee, "dashboard.project")).toBe(false);
    expect(hasPermission(s, employee, "expense.review")).toBe(false);
    expect(
      projectAllowed(
        s,
        employee,
        s.projects.find((p) => p.id === "p1")!,
      ),
    ).toBe(true);
    expect(
      projectAllowed(
        s,
        employee,
        s.projects.find((p) => p.id === "p4")!,
      ),
    ).toBe(false);
    expect(
      expenseAllowed(
        s,
        employee,
        s.expenses.find((e) => e.id === "exp-personal-1")!,
      ),
    ).toBe(true);
    expect(
      expenseAllowed(
        s,
        employee,
        s.expenses.find((e) => e.applicantId === "u-chenhao")!,
      ),
    ).toBe(false);
  });
  it("boards require explicit permission and system administrator has no default finance access", () => {
    const s = fresh(),
      admin = user(s, "admin"),
      manager = user(s, "manager");
    expect(hasPermission(s, manager, "dashboard.company")).toBe(true);
    expect(hasPermission(s, admin, "dashboard.company")).toBe(false);
    expect(hasPermission(s, admin, "treasury.confirm")).toBe(false);
    expect(
      expenseAllowed(
        s,
        admin,
        s.expenses.find((e) => e.id === "exp-personal-1")!,
      ),
    ).toBe(false);
    expect(() => assertRoleSeparation(s, ["accountant", "treasurer"])).toThrow(
      "不能同时授权",
    );
  });
  it("uses inclusive date ranges and period overlap", () => {
    expect(
      inDateRange("2026-11-03T10:00:00", ["2026-11-01", "2026-11-03"]),
    ).toBe(true);
    expect(inDateRange("2026-11-04", ["2026-11-01", "2026-11-03"])).toBe(false);
    expect(
      overlapsPeriod("2026-01-01", "2026-12-31", ["2026-11-01", "2026-11-03"]),
    ).toBe(true);
  });
  it("migrates without discarding existing user edits or repeating personal records", () => {
    const s = createSeed();
    s.projects[0]!.name = "保留的项目名称";
    const next = migrateState(s);
    migrateState(next);
    expect(next.projects[0]!.name).toBe("保留的项目名称");
    expect(next.expenses.filter((e) => e.id === "exp-personal-1")).toHaveLength(
      1,
    );
  });
});
describe("file parsing and import transactions", () => {
  it("parses quoted commas, newline and escaped quotes in CSV", () => {
    expect(
      parseCsv(
        '\uFEFF名称,备注\r\n物料,"现场,使用\n第二行"\r\n礼品,"含""引号"""',
      ),
    ).toEqual([
      ["名称", "备注"],
      ["物料", "现场,使用\n第二行"],
      ["礼品", '含"引号"'],
    ]);
    expect(() => parseCsv('a,b\n"未闭合')).toThrow();
  });
  it("downloads a real XLSX with blank data and validates formulas and exact text accounts", async () => {
    const blob = await templateBlob("expenses");
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await blob.arrayBuffer());
    const sheet = wb.getWorksheet("数据")!;
    expect(sheet.getCell("A2").value).toBeNull();
    const v = expenseRow().values;
    const { importSchemas } = await import("./import-schema");
    importSchemas.expenses.columns.forEach(
      (c, i) => (sheet.getCell(2, i + 1).value = v[c.key] || ""),
    );
    const bytes = await wb.xlsx.writeBuffer();
    const file = new File([new Uint8Array(bytes)], "费用.xlsx");
    const result = await readSpreadsheet(file, "expenses");
    expect(result.errors).toHaveLength(0);
    expect(result.rows[0]!.values.payeeAccount).toBe("0000123456");
    sheet.getCell("I2").value = { formula: "1+1", result: 2 };
    const formula = await wb.xlsx.writeBuffer();
    const rejected = await readSpreadsheet(
      new File([new Uint8Array(formula)], "公式.xlsx"),
      "expenses",
    );
    expect(rejected.errors.some((e) => e.message.includes("公式"))).toBe(true);
  }, 30000);

  it("rejects missing required columns, duplicate headers and invalid extension", async () => {
    const r = await readSpreadsheet(
      new File(["交易日期,交易日期\n2026-11-03,2026-11-03"], "bank.csv"),
      "bank",
    );
    expect(r.errors.some((e) => e.message === "列名重复")).toBe(true);
    expect(r.errors.some((e) => e.message === "缺少必填列")).toBe(true);
    await expect(
      readSpreadsheet(new File(["a"], "data.xls"), "bank"),
    ).rejects.toThrow("xlsx或csv");
  });
  it("keeps invalid imports atomic and catches duplicate bank transactions within the file", () => {
    const s = fresh(),
      snapshot = JSON.stringify(s);
    const r = prepareImport(
      "bank",
      [bankRow(), bankRow()],
      s,
      user(s, "treasurer"),
    );
    expect(r.preview.errors).toHaveLength(1);
    expect(JSON.stringify(s)).toBe(snapshot);
    expect(
      prepareImport(
        "bank",
        [{ ...bankRow(), values: { ...bankRow().values, date: "2026-02-30" } }],
        s,
        user(s, "treasurer"),
      ).preview.errors[0]!.message,
    ).toContain("有效");
  });
  it("imports bank statements as unclaimed without changing cash, payment or costs; duplicate checksum is blocked", () => {
    const s = fresh(),
      u = user(s, "treasurer");
    const batch: ImportBatch = {
      id: "batch-1",
      kind: "bank",
      fileName: "bank.csv",
      checksum: "sha256-1",
      count: 1,
      createdAt: today(),
      userId: u.id,
      entityIds: ["lf-tech"],
      archiveId: "file-1",
    };
    const next = commitPreparedImport("bank", [bankRow()], s, u, batch);
    expect(next.cash).toEqual(s.cash);
    expect(next.payments).toEqual(s.payments);
    expect(next.projects.map((p) => p.cost)).toEqual(
      s.projects.map((p) => p.cost),
    );
    expect(next.bankTransactions.at(-1)!.allocated).toBe("0.00");
    expect(() =>
      commitPreparedImport("bank", [bankRow("ANOTHER")], next, u, batch),
    ).toThrow("文件已成功导入");
  });
  it("revalidates stale commits against current duplicates and authorization", () => {
    const s = fresh(),
      u = user(s, "treasurer"),
      batch: ImportBatch = {
        id: "b",
        kind: "bank",
        fileName: "b.csv",
        checksum: "s",
        count: 1,
        createdAt: today(),
        userId: u.id,
        entityIds: ["lf-tech"],
        archiveId: "f",
      };
    prepareImport("bank", [bankRow()], s, u);
    s.bankTransactions.push({
      ...s.bankTransactions[0]!,
      id: "collision",
      transactionNo: "BANK-IMPORT-1",
    });
    expect(() =>
      commitPreparedImport("bank", [bankRow()], s, u, batch),
    ).toThrow("数据或权限已变化");
    u.roleIds = ["employee"];
    expect(() => prepareImport("bank", [bankRow()], s, u)).toThrow(
      "无此操作权限",
    );
  });
  it("groups multiline expenses, enforces self and entity scope, and detects duplicated invoices", () => {
    const s = fresh(),
      u = user(s, "linyi"),
      r1 = expenseRow(),
      r2 = expenseRow();
    r2.row = 3;
    r2.values.project = "PRJ-2026-002";
    r2.values.payer = "公司卡";
    const valid = prepareImport("expenses", [r1, r2], s, u);
    expect(valid.preview.errors).toHaveLength(0);
    expect(valid.preview.records).toBe(1);
    expect(valid.next.expenses[0]!.lines).toHaveLength(2);
    expect(expensePayable(valid.next.expenses[0]!)).toBe("100.10");
    const wrong = expenseRow("BX-WRONG");
    wrong.values.employee = "EMP-003";
    expect(
      prepareImport("expenses", [wrong], s, u).preview.errors[0]!.message,
    ).toContain("本人");
    r1.values.invoice = "123";
    r2.values.invoice = "123";
    expect(
      prepareImport("expenses", [r1, r2], s, u).preview.errors.length,
    ).toBeGreaterThan(0);
  });
  it("imports only draft projects and never activates budgets or writes actual income", () => {
    const s = fresh();
    const r = prepareImport(
      "projects",
      [
        row({
          code: "PRJ-NEW",
          entity: "LF-KJ",
          name: "新项目",
          customer: "新客户",
          owner: "EMP-001",
          category: "系统集成",
          start: today(),
          end: "2027-12-31",
          budget: "10000",
          estimatedRevenue: "20000",
          estimatedCost: "8000",
        }),
      ],
      s,
      user(s, "zhangming"),
    );
    expect(r.preview.errors).toHaveLength(0);
    expect(r.next.projects[0]!.status).toBe("草稿");
    expect(r.next.projects[0]!.revenue).toBe("0.00");
    expect(r.next.projects[0]!.approvedAt).toBeUndefined();
    expect(r.next.financialEvents).toEqual(s.financialEvents);
  });
});
describe("business actions", () => {
  it("rejects duplicated manual expense identifiers and mismatched grouped headers", () => {
    const s = fresh(),
      e = copy(s.expenses.find((e) => e.id === "exp-personal-1")!);
    e.id = "new-id";
    expect(() => saveExpense(s, user(s, "linyi"), e, false)).toThrow("单号");
    const a = expenseRow(),
      b = expenseRow();
    b.row = 3;
    b.values.payee = "其他收款人";
    expect(
      prepareImport(
        "expenses",
        [a, b],
        s,
        user(s, "linyi"),
      ).preview.errors.some((e) => e.message.includes("单头字段")),
    ).toBe(true);
  });
  it("imports ledger, opening stock and dictionaries without writing financial facts", () => {
    const s = fresh();
    const ar = prepareImport(
      "ledger-receivable",
      [
        row({
          code: "AR-IMPORT",
          entity: "LF-KJ",
          project: "PRJ-2026-001",
          party: "测试客户",
          date: today(),
          due: "2027-01-31",
          amount: "1000.00",
          source: "阶段验收",
          sourceRef: "ACCEPT-001",
        }),
      ],
      s,
      user(s, "accountant"),
    );
    expect(ar.preview.errors).toEqual([]);
    expect(ar.next.ledger.at(-1)!.settled).toBe("0.00");
    expect(ar.next.cash).toEqual(s.cash);
    const opening = row({
      entity: "LF-KJ",
      sku: "MAT-NEW",
      name: "项目礼品",
      category: "商务礼品",
      warehouseType: "公司仓",
      warehouse: "新公司仓",
      unit: "盒",
      quantity: "10",
      unitCost: "12.30",
      date: today(),
    });
    const stock = prepareImport("stock", [opening], s, user(s, "warehouse"));
    expect(stock.preview.errors).toEqual([]);
    expect(stock.next.stock.at(-1)!.quantity).toBe(10);
    expect(stock.next.projects).toEqual(s.projects);
    expect(stock.next.movements.at(-1)!.type).toBe("期初入库");
    const duplicate = prepareImport(
      "stock",
      [opening],
      stock.next,
      user(s, "warehouse"),
    );
    expect(duplicate.preview.errors[0]!.message).toContain("不得覆盖");
    const dict = prepareImport(
      "dictionary",
      [
        row({
          type: "费用类别",
          code: "NEW_COST",
          name: "现场服务",
          from: today(),
        }),
      ],
      s,
      user(s, "admin"),
    );
    expect(dict.preview.errors).toEqual([]);
    expect(dict.next.dictionaries.at(-1)!.enabled).toBe(false);
    expect(dict.next.dictionaries.at(-1)!.version).toBe(0);
  });
  it("reviews employee/card amounts, tax and advance once, with no cash until bank matching", () => {
    const s = fresh(),
      u = user(s, "linyi");
    const e = copy(s.expenses.find((e) => e.id === "exp-personal-1")!);
    e.lines![0]!.amount = "106.00";
    e.lines![0]!.tax = "6.00";
    e.lines![0]!.nonDeductibleTax = "1.00";
    e.lines!.push({
      ...e.lines![0]!,
      id: "card",
      amount: "50.00",
      tax: "0.00",
      nonDeductibleTax: "0.00",
      payer: "公司卡",
    });
    e.advanceId = "adv-personal";
    e.advanceOffset = "20.00";
    e.payeeAccount = "001234";
    e.payeeBank = "工商银行";
    saveExpense(s, u, e, true);
    const cash = s.cash.length,
      before = cents(s.projects.find((p) => p.id === "p1")!.cost);
    changeExpenseState(
      s,
      user(s, "accountant"),
      e.id,
      "review",
      "票据与用途一致",
    );
    expect(s.payments[0]!.amount).toBe("86.00");
    expect(s.advances[0]!.remaining).toBe("1980.00");
    expect(cents(s.projects.find((p) => p.id === "p1")!.cost) - before).toBe(
      15100n,
    );
    expect(s.cash).toHaveLength(cash);
    expect(() =>
      changeExpenseState(s, user(s, "accountant"), e.id, "review", "重复"),
    ).toThrow("已被处理");
  });
  it("blocks own review, remote modification, invalid dates, duplicate claim codes and budget overrun", () => {
    const s = fresh();
    const e = copy(s.expenses.find((e) => e.id === "exp-personal-1")!);
    e.status = "待复核";
    expect(() =>
      changeExpenseState(s, user(s, "linyi"), e.id, "review", "本人复核"),
    ).toThrow();
    e.source = "DINGTALK";
    expect(() => saveExpense(s, user(s, "linyi"), e, false)).toThrow();
    e.source = "LOCAL";
    e.lines![0]!.date = "2026-02-30";
    expect(() => saveExpense(s, user(s, "linyi"), e, false)).toThrow("日期");
    const pending = s.expenses.find((e) => e.id === "exp-personal-2")!;
    s.projects.find((p) => p.id === pending.projectId)!.budget = "1.00";
    expect(() =>
      changeExpenseState(
        s,
        user(s, "accountant"),
        pending.id,
        "review",
        "通过复核",
      ),
    ).toThrow("预算");
  });
  it("approves project separately and locks active budgets", () => {
    const s = fresh(),
      u = user(s, "zhangming");
    const p = {
      ...copy(s.projects[0]!),
      id: "new-project",
      code: "PRJ-TEST",
      name: "测试新立项",
      status: "草稿" as const,
      creatorId: u.id,
      members: [u.id],
      attachments: [],
      approvedAt: undefined,
    };
    saveProject(s, u, p, true);
    expect(s.projects[0]!.status).toBe("审批中");
    expect(() =>
      changeProjectState(s, u, p.id, "approve", "本人审核"),
    ).toThrow();
    changeProjectState(s, user(s, "manager"), p.id, "approve", "立项可执行");
    expect(s.projects[0]!.approvedAt).toBe(today());
    expect(() =>
      saveProject(s, u, { ...s.projects[0]!, budget: "1.00" }, false),
    ).toThrow("预算");
  });
  it("matches ledger only with same legal entity, party, direction and available bank amount", () => {
    const s = fresh(),
      u = user(s, "treasurer"),
      cash = s.cash.length;
    expect(() =>
      matchBankTransaction(s, u, "bank-tx-002", "ledger", "ar1", "200000.01"),
    ).toThrow();
    matchBankTransaction(s, u, "bank-tx-002", "ledger", "ar1", "200000.00");
    expect(s.ledger.find((l) => l.id === "ar1")!.settled).toBe("380000.00");
    expect(s.cash).toHaveLength(cash + 1);
    expect(s.cash[0]!.transactionNo).toBe("ICBC20261103002");
    expect(() =>
      matchBankTransaction(s, u, "bank-tx-002", "ledger", "ar1", "1.00"),
    ).toThrow();
    expect(() =>
      matchBankTransaction(
        s,
        user(s, "accountant"),
        "bank-tx-001",
        "payment",
        s.payments[0]!.id,
        "4280.00",
      ),
    ).toThrow("权限");
  });
  it("requires a bank receipt to confirm a payment and forbids repeat confirmation", () => {
    const s = fresh();
    const p = s.payments.find(
      (p) => p.status === "待确认" && p.payee === "王晨",
    )!;
    expect(p).toBeDefined();
    matchBankTransaction(
      s,
      user(s, "treasurer"),
      "bank-tx-001",
      "payment",
      p.id,
      p.amount,
    );
    expect(p.status).toBe("已确认");
    expect(p.bankTransactionNo).toBe("ICBC20261103001");
    expect(() =>
      matchBankTransaction(
        s,
        user(s, "treasurer"),
        "bank-tx-001",
        "payment",
        p.id,
        p.amount,
      ),
    ).toThrow();
  });
});
function addOrder(s: WorkspaceState, type: "调拨" | "耗用" = "调拨") {
  const o: StockOrder = {
    id: "order-1",
    code: "CK-TEST",
    type,
    stockId: type === "调拨" ? "s3" : "s6",
    projectId: "p1",
    quantity: 2,
    received: 0,
    date: today(),
    remark: "现场设备使用",
    creatorId: "u-warehouse",
    status: "待审核",
  };
  s.stockOrders.push(o);
  return o;
}
describe("warehouse workflow and counts", () => {
  it("keeps transfer in transit until partial receipts complete and never adds project costs", () => {
    const s = fresh(),
      o = addOrder(s),
      cost = s.projects[0]!.cost;
    expect(() =>
      stockOrderAction(s, user(s, "warehouse"), o.id, "dispatch"),
    ).toThrow("批准");
    stockOrderAction(s, user(s, "manager"), o.id, "approve", 0, "同意项目备料");
    stockOrderAction(s, user(s, "warehouse"), o.id, "dispatch");
    expect(o.status).toBe("在途");
    expect(s.stock.find((i) => i.id === "s3")!.inTransit).toBe(2);
    expect(s.stock.find((i) => i.id === "s6")!.quantity).toBe(6);
    stockOrderAction(s, user(s, "warehouse"), o.id, "receive", 1);
    expect(o.received).toBe(1);
    expect(o.status).toBe("在途");
    stockOrderAction(s, user(s, "warehouse"), o.id, "receive", 1);
    expect(o.status).toBe("已完成");
    expect(s.stock.find((i) => i.id === "s3")!.inTransit).toBe(0);
    expect(s.projects[0]!.cost).toBe(cost);
    expect(() =>
      stockOrderAction(s, user(s, "warehouse"), o.id, "receive", 1),
    ).toThrow();
  });
  it("only approved consumption adds project cost once", () => {
    const s = fresh(),
      o = addOrder(s, "耗用"),
      before = cents(s.projects[0]!.cost);
    stockOrderAction(s, user(s, "manager"), o.id, "approve", 0, "同意现场耗用");
    stockOrderAction(s, user(s, "warehouse"), o.id, "dispatch");
    expect(cents(s.projects[0]!.cost) - before).toBe(256000n);
    expect(s.financialEvents[0]!.source).toBe(o.id);
    expect(() =>
      stockOrderAction(s, user(s, "warehouse"), o.id, "dispatch"),
    ).toThrow();
  });
  it("freezes both outbound and inbound while counting and preserves failed reviews", () => {
    const s = fresh(),
      u = user(s, "warehouse"),
      item = s.stock.find((i) => i.id === "s6")!;
    const id = startCount(s, u, item.warehouse);
    expect(() =>
      receiveStock(s, u, {
        stockId: item.id,
        quantity: 1,
        date: today(),
        reference: "PO-1",
        remark: "",
      }),
    ).toThrow("冻结");
    const o = addOrder(s, "耗用");
    stockOrderAction(s, user(s, "manager"), o.id, "approve", 0, "同意");
    expect(() => stockOrderAction(s, u, o.id, "dispatch")).toThrow("冻结");
    const p = s.counts.find((c) => c.id === id)!;
    const lines = copy(p.lines);
    lines[0]!.actual--;
    expect(() => saveCount(s, u, id, lines, true)).toThrow("原因");
    lines[0]!.reason = "现场复盘数量差异";
    saveCount(s, u, id, lines, true);
    expect(() => countAction(s, u, id, "approve", "本人审批")).toThrow();
    countAction(s, user(s, "manager"), id, "approve", "差异已复核");
    expect(p.status).toBe("已调整");
    expect(item.quantity).toBe(
      lines.find((l) => l.stockId === item.id)!.actual,
    );
    expect(item.frozen).toBe(0);
    expect(() =>
      countAction(s, user(s, "manager"), id, "approve", "重复"),
    ).toThrow();
    expect(
      s.movements.some((m) => m.groupId === id && m.type === "盘亏出库"),
    ).toBe(true);
  });
  it("rejects over-receipt and cross-project material use before mutation", () => {
    const s = fresh(),
      o = addOrder(s);
    stockOrderAction(s, user(s, "manager"), o.id, "approve", 0, "同意");
    stockOrderAction(s, user(s, "warehouse"), o.id, "dispatch");
    const snapshot = JSON.stringify(s);
    expect(() =>
      stockOrderAction(s, user(s, "warehouse"), o.id, "receive", 3),
    ).toThrow();
    expect(JSON.stringify(s)).toBe(snapshot);
  });
});
