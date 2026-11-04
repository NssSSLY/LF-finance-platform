import type {
  WorkspaceState,
  User,
  ExpenseLine,
  StockOrder,
} from "../models/business";
import type { Expense, Project } from "../types";
import {
  requirePermission,
  expenseAllowed,
  projectAllowed,
  entityAllowed,
} from "./access";
import {
  cents,
  decimal,
  sumMoney,
  subtractMoney,
  multiplyMoney,
  uid,
  today,
} from "../utils/money";
import { validDay } from "../composables/query";
import {
  reviewExpense,
  confirmPayment,
  settleLedger,
  moveStock,
} from "./domain";

export function logAction(
  s: WorkspaceState,
  user: User,
  type: string,
  id: string,
  detail: string,
) {
  s.audit.unshift({
    id: uid("audit"),
    type,
    subjectId: id,
    userId: user.id,
    date: new Date().toISOString(),
    detail,
  });
}
export function expensePayable(e: Expense) {
  const gross = e.lines
    ? sumMoney(
        e.lines.filter((l) => l.payer === "员工垫付").map((l) => l.amount),
      )
    : e.amount;
  return subtractMoney(gross, e.advanceOffset || "0.00");
}
export function validateExpense(
  s: WorkspaceState,
  user: User,
  e: Expense,
  submit = false,
) {
  requirePermission(s, user, "expense.create");
  if (e.source !== "LOCAL" || e.applicantId !== user.id)
    throw new Error("仅可维护本人本地报销单据");
  if (e.title.trim().length < 2) throw new Error("请填写费用事由");
  if (!e.lines?.length) throw new Error("请至少添加一条费用明细");
  const invoiceSet = new Set<string>();
  const entitySet = new Set<string>();
  for (const line of e.lines) {
    const p = s.projects.find((p) => p.id === line.projectId);
    if (
      !p ||
      !projectAllowed(s, user, p) ||
      !["进行中", "待结项"].includes(p.status)
    )
      throw new Error("费用项目不存在、无权限或已停用");
    entitySet.add(p.entityId);
    if (!validDay(line.date)) throw new Error("费用日期无效");
    if (
      !s.dictionaries.some(
        (d) => d.type === "费用类别" && d.name === line.category && d.enabled,
      )
    )
      throw new Error("费用类别未启用");
    if (
      cents(line.amount) <= 0n ||
      cents(line.tax) < 0n ||
      cents(line.tax) > cents(line.amount) ||
      cents(line.nonDeductibleTax) < 0n ||
      cents(line.nonDeductibleTax) > cents(line.tax)
    )
      throw new Error("明细金额、税额或不可抵扣税额不正确");
    if (line.invoiceNumber) {
      if (
        invoiceSet.has(line.invoiceNumber) ||
        s.expenses.some(
          (other) =>
            other.id !== e.id &&
            other.status !== "已退回" &&
            other.lines?.some((l) => l.invoiceNumber === line.invoiceNumber),
        )
      )
        throw new Error(`发票号码 ${line.invoiceNumber} 已被引用`);
      invoiceSet.add(line.invoiceNumber);
    }
  }
  if (entitySet.size !== 1) throw new Error("同一报销单不能跨法人归集费用");
  e.amount = sumMoney(e.lines.map((l) => l.amount));
  e.projectId = e.lines[0]!.projectId;
  e.date = e.lines[0]!.date;
  const offset = cents(e.advanceOffset || "0.00");
  const employeeTotal = cents(
    sumMoney(
      e.lines.filter((l) => l.payer === "员工垫付").map((l) => l.amount),
    ),
  );
  if (offset < 0n || offset > employeeTotal)
    throw new Error("冲借款金额不能超过员工垫付费用");
  if (offset > 0n) {
    const advance = s.advances.find((a) => a.id === e.advanceId);
    if (
      !advance ||
      advance.userId !== user.id ||
      offset > cents(advance.remaining)
    )
      throw new Error("员工借款不存在、非本人或可冲余额不足");
  }
  if (
    submit &&
    cents(expensePayable(e)) > 0n &&
    (!e.payee?.trim() || !e.payeeAccount?.trim() || !e.payeeBank?.trim())
  )
    throw new Error("提交前请补齐收款户名、收款账号与开户行");
}
export function saveExpense(
  s: WorkspaceState,
  user: User,
  input: Expense,
  submit: boolean,
) {
  const e = structuredClone(input);
  const old = s.expenses.find((r) => r.id === e.id);
  if (
    !e.code.trim() ||
    s.expenses.some((r) => r.id !== e.id && r.code === e.code)
  )
    throw new Error("报销单号为空或已存在");
  if (
    old &&
    (!["草稿", "已退回"].includes(old.status) ||
      old.source !== "LOCAL" ||
      old.applicantId !== user.id)
  )
    throw new Error("当前单据不可编辑");
  validateExpense(s, user, e, submit);
  e.status = submit ? "待复核" : "草稿";
  e.createdAt ??= today();
  if (submit) e.submittedAt = new Date().toISOString();
  if (old) Object.assign(old, e);
  else s.expenses.unshift(e);
  logAction(s, user, submit ? "提交报销" : "保存报销", e.id, e.title);
}
export function changeExpenseState(
  s: WorkspaceState,
  user: User,
  id: string,
  action: "submit" | "withdraw" | "review" | "return",
  note = "",
) {
  const e = s.expenses.find((e) => e.id === id);
  if (!e || !expenseAllowed(s, user, e))
    throw new Error("单据不存在或不在授权范围");
  if (action === "submit") {
    validateExpense(s, user, e, true);
    if (!["草稿", "已退回"].includes(e.status))
      throw new Error("当前状态不允许提交");
    e.status = "待复核";
    e.submittedAt = new Date().toISOString();
  }
  if (action === "withdraw") {
    if (
      e.source !== "LOCAL" ||
      e.applicantId !== user.id ||
      e.status !== "待复核"
    )
      throw new Error("仅可撤回本人尚未复核的本地单据");
    e.status = "草稿";
  }
  if (action === "review" || action === "return") {
    requirePermission(s, user, "expense.review");
    if (e.applicantId === user.id) throw new Error("申请人不能复核本人报销");
    if (e.status !== "待复核") throw new Error("单据已被处理，请刷新");
    if (note.trim().length < 2) throw new Error("请填写复核意见");
    if (action === "review") {
      if (e.source === "DINGTALK" && e.approvalResult !== "agree")
        throw new Error("原审批未通过");
      const allocations = new Map<string, bigint>();
      for (const l of e.lines || [])
        allocations.set(
          l.projectId,
          (allocations.get(l.projectId) || 0n) +
            cents(l.amount) -
            cents(l.tax) +
            cents(l.nonDeductibleTax),
        );
      for (const [projectId, cost] of allocations) {
        const p = s.projects.find((p) => p.id === projectId);
        if (!p || !["进行中", "待结项"].includes(p.status))
          throw new Error("费用归属项目未生效或已停用");
        if (cents(p.cost) + cost > cents(p.budget))
          throw new Error(`项目“${p.name}”超出有效预算，请先处理预算调整`);
      }
      const amount = expensePayable(e);
      if (cents(amount) < 0n) throw new Error("待支付金额无效");
      if (cents(e.advanceOffset || "0.00") > 0n) {
        const a = s.advances.find((a) => a.id === e.advanceId);
        if (
          !a ||
          a.userId !== e.applicantId ||
          cents(a.remaining) < cents(e.advanceOffset!)
        )
          throw new Error("可冲借款余额不足");
        a.remaining = subtractMoney(a.remaining, e.advanceOffset!);
      }
      if (cents(amount) > 0n) {
        reviewExpense(s, e.id, true);
        const payment = s.payments.find((p) => p.expenseId === id)!;
        payment.amount = amount;
        payment.payee = e.payee || e.applicant;
        payment.approvalStatus = "已通过";
      } else e.status = "已完成";
    } else reviewExpense(s, e.id, false);
    if (
      action === "review" &&
      !s.financialEvents.some((v) => v.source === e.id)
    )
      for (const line of e.lines || []) {
        const p = s.projects.find((p) => p.id === line.projectId)!;
        const cost = decimal(
          cents(line.amount) - cents(line.tax) + cents(line.nonDeductibleTax),
        );
        p.cost = sumMoney([p.cost, cost]);
        s.financialEvents.unshift({
          id: uid("cost"),
          projectId: p.id,
          date: line.date,
          kind: "成本",
          amount: cost,
          source: e.id,
          posted: false,
          category: line.category,
        });
      }
    e.reviewedBy = user.id;
    e.reviewNote = note.trim();
  }
  logAction(s, user, action, id, note || e.title);
}
export function changeProjectState(
  s: WorkspaceState,
  user: User,
  id: string,
  action: "submit" | "withdraw" | "approve" | "reject" | "pause" | "resume",
  note = "",
) {
  const p = s.projects.find((p) => p.id === id);
  if (!p || !projectAllowed(s, user, p)) throw new Error("项目不存在或无权限");
  if (action === "approve" || action === "reject") {
    requirePermission(s, user, "project.approve");
    if (p.creatorId === user.id) throw new Error("不能审核本人发起的立项");
    if (p.status !== "审批中") throw new Error("立项不处于审批中");
    if (note.trim().length < 2) throw new Error("请填写审核意见");
    p.status = action === "approve" ? "进行中" : "已驳回";
    p.reviewNote = note;
    if (action === "approve") p.approvedAt = today();
  } else {
    requirePermission(s, user, "project.write");
    if (action === "submit") {
      if (!["草稿", "已驳回"].includes(p.status))
        throw new Error("当前状态不可送审");
      p.status = "审批中";
    }
    if (action === "withdraw") {
      if (p.creatorId !== user.id || p.status !== "审批中")
        throw new Error("只能撤回本人待审立项");
      p.status = "草稿";
    }
    if (action === "pause") {
      if (p.status !== "进行中") throw new Error("仅能暂停进行中项目");
      p.status = "已暂停";
    }
    if (action === "resume") {
      if (p.status !== "已暂停") throw new Error("项目未暂停");
      p.status = "进行中";
    }
  }
  p.updatedAt = today();
  logAction(s, user, action, id, note || p.name);
}
export function saveProject(
  s: WorkspaceState,
  user: User,
  input: Project,
  submit: boolean,
) {
  requirePermission(s, user, "project.write");
  const old = s.projects.find((p) => p.id === input.id);
  if (
    !entityAllowed(user, input.entityId) ||
    (old && !projectAllowed(s, user, old))
  )
    throw new Error("项目法人或数据范围无权限");
  if (input.name.trim().length < 2 || input.customer.trim().length < 2)
    throw new Error("项目名称、客户为必填");
  if (
    !input.code.trim() ||
    !s.users.some(
      (u) =>
        u.name === input.owner &&
        u.enabled &&
        u.entityIds.includes(input.entityId),
    )
  )
    throw new Error("项目编号与有效负责人为必填");
  if (
    !s.dictionaries.some(
      (d) => d.type === "项目类型" && d.name === input.category && d.enabled,
    )
  )
    throw new Error("项目类型未启用");
  if (
    input.members?.some(
      (id) =>
        !s.users.some(
          (u) =>
            u.id === id && u.enabled && u.entityIds.includes(input.entityId),
        ),
    )
  )
    throw new Error("项目成员须属于项目法人");
  if (
    !validDay(input.startDate) ||
    !validDay(input.endDate) ||
    input.endDate < input.startDate
  )
    throw new Error("项目起止日期不正确");
  if (
    cents(input.budget) <= 0n ||
    cents(input.estimatedRevenue || "0") < 0n ||
    cents(input.estimatedCost || "0") < 0n
  )
    throw new Error("预算须为正数，收入成本估计不能为负");
  if (
    s.projects.some(
      (p) =>
        p.id !== input.id &&
        p.entityId === input.entityId &&
        (p.code === input.code || p.name === input.name),
    )
  )
    throw new Error("同法人项目编号或名称重复");
  if (old && !["草稿", "已驳回"].includes(old.status)) {
    if (input.entityId !== old.entityId || input.budget !== old.budget)
      throw new Error("生效项目的法人和预算不可在资料编辑中修改");
    Object.assign(old, {
      customer: input.customer,
      owner: input.owner,
      description: input.description,
      members: input.members,
      endDate: input.endDate,
      updatedAt: today(),
    });
  } else {
    const p = {
      ...input,
      status: submit ? ("审批中" as const) : ("草稿" as const),
      creatorId: old?.creatorId || user.id,
      createdAt: old?.createdAt || today(),
      updatedAt: today(),
    };
    if (old) Object.assign(old, p);
    else s.projects.unshift(p);
  }
  logAction(s, user, "保存立项", input.id, submit ? "已送审" : "草稿");
}
export function matchBankTransaction(
  s: WorkspaceState,
  user: User,
  bankId: string,
  targetType: "payment" | "ledger",
  targetId: string,
  amount: string,
) {
  requirePermission(s, user, "bank.match");
  const tx = s.bankTransactions.find((t) => t.id === bankId);
  const account = s.bankAccounts.find((a) => a.id === tx?.accountId);
  if (!tx || !account || !entityAllowed(user, account.entityId))
    throw new Error("银行流水不存在或无权限");
  if (
    cents(amount) <= 0n ||
    cents(amount) > cents(subtractMoney(tx.amount, tx.allocated))
  )
    throw new Error("认领金额超过银行流水可用额");
  let projectId = "";
  if (targetType === "payment") {
    requirePermission(s, user, "treasury.confirm");
    const payment = s.payments.find((p) => p.id === targetId);
    if (
      !payment ||
      payment.status !== "待确认" ||
      tx.direction !== "支出" ||
      payment.payee !== tx.party ||
      cents(payment.amount) !== cents(amount)
    )
      throw new Error("银行支出、收款人和付款申请金额必须一致");
    const expense = s.expenses.find((e) => e.id === payment.expenseId);
    if (expense?.reviewedBy === user.id)
      throw new Error("复核人员不能确认同一笔付款");
    projectId = payment.projectId;
    const project = s.projects.find((p) => p.id === projectId);
    if (project?.entityId !== account.entityId)
      throw new Error("禁止跨法人匹配");
    if (!projectAllowed(s, user, project))
      throw new Error("目标项目不在授权范围");
    confirmPayment(s, payment.id, `${tx.transactionNo} ${tx.date}`);
    payment.accountId = account.id;
    payment.bankTransactionId = tx.id;
    payment.bankTransactionNo = tx.transactionNo;
    payment.paidAt = tx.date;
  } else {
    const ledger = s.ledger.find((l) => l.id === targetId);
    if (
      !ledger ||
      ledger.party !== tx.party ||
      (ledger.kind === "应收" ? "收入" : "支出") !== tx.direction
    )
      throw new Error("收支方向及往来单位必须与目标一致");
    projectId = ledger.projectId;
    const project = s.projects.find((p) => p.id === projectId);
    if (project?.entityId !== account.entityId)
      throw new Error("禁止跨法人核销");
    if (!projectAllowed(s, user, project))
      throw new Error("目标项目不在授权范围");
    settleLedger(s, ledger.id, amount, `${tx.transactionNo} ${tx.date}`);
  }
  tx.allocated = sumMoney([tx.allocated, amount]);
  tx.projectId = projectId;
  const cash = s.cash[0]!;
  cash.date = tx.date;
  cash.accountId = account.id;
  cash.bankTransactionId = tx.id;
  cash.transactionNo = tx.transactionNo;
  logAction(
    s,
    user,
    "银行流水认领",
    tx.id,
    `${targetType}:${targetId} ${amount}`,
  );
}
export function stockOrderAction(
  s: WorkspaceState,
  user: User,
  id: string,
  action: "submit" | "withdraw" | "approve" | "return" | "dispatch" | "receive",
  received = 0,
  note = "",
) {
  const order = s.stockOrders.find((o) => o.id === id);
  const item = s.stock.find((i) => i.id === order?.stockId);
  const project = s.projects.find((p) => p.id === order?.projectId);
  if (
    !order ||
    !item ||
    !project ||
    !entityAllowed(user, item.entityId) ||
    !projectAllowed(s, user, project)
  )
    throw new Error("仓储单据不在授权范围");
  if (action === "submit") {
    requirePermission(s, user, "inventory.write");
    if (order.status !== "草稿" || order.creatorId !== user.id)
      throw new Error("只有本人草稿可提交");
    order.status = "待审核";
  } else if (action === "withdraw") {
    requirePermission(s, user, "inventory.write");
    if (order.creatorId !== user.id || order.status !== "待审核")
      throw new Error("仅可撤回本人待审核单据");
    order.status = "草稿";
  } else if (action === "approve" || action === "return") {
    requirePermission(s, user, "inventory.approve");
    if (order.creatorId === user.id || order.status !== "待审核")
      throw new Error("不能审核本人或非待审核单据");
    if (note.trim().length < 2) throw new Error("请填写复核意见");
    order.status = action === "approve" ? "已批准" : "已退回";
    order.reviewedBy = user.id;
  } else if (action === "dispatch") {
    requirePermission(s, user, "inventory.write");
    if (order.status !== "已批准") throw new Error("单据未批准或已经执行");
    if (
      s.counts.some(
        (p) =>
          p.warehouse === item.warehouse &&
          ["盘点中", "待复核"].includes(p.status),
      )
    )
      throw new Error("仓库盘点冻结中，禁止出库");
    if (order.quantity > item.quantity - item.reserved - (item.frozen || 0))
      throw new Error("可用库存不足");
    if (order.type === "耗用") {
      if (!["进行中", "待结项"].includes(project.status))
        throw new Error("项目未生效或已停用");
      if (
        cents(project.cost) +
          cents(multiplyMoney(item.unitCost, order.quantity)) >
        cents(project.budget)
      )
        throw new Error("本次耗用超出项目有效预算");
      moveStock(s, {
        stockId: item.id,
        quantity: order.quantity,
        projectId: project.id,
        type: "consume",
        remark: order.remark,
      });
      s.movements[0]!.operator = user.name;
      s.movements[0]!.groupId = order.id;
      s.financialEvents.unshift({
        id: uid("cost"),
        projectId: project.id,
        date: today(),
        kind: "成本",
        amount: multiplyMoney(item.unitCost, order.quantity),
        source: order.id,
        posted: false,
        category: "物料耗用",
      });
      order.status = "已完成";
    } else {
      if (item.warehouseType !== "公司仓")
        throw new Error("调拨源必须为公司仓");
      item.quantity -= order.quantity;
      item.inTransit = (item.inTransit || 0) + order.quantity;
      s.movements.unshift({
        id: uid("movement"),
        groupId: order.id,
        stockId: item.id,
        date: today(),
        type: "调拨出库",
        quantity: -order.quantity,
        projectId: project.id,
        cost: "0.00",
        operator: user.name,
        remark: order.remark,
      });
      order.status = "在途";
    }
  } else if (action === "receive") {
    requirePermission(s, user, "inventory.write");
    if (
      order.status !== "在途" ||
      !Number.isSafeInteger(received) ||
      received <= 0 ||
      received > order.quantity - order.received
    )
      throw new Error("签收数量超出未签收数量");
    let target = s.stock.find(
      (i) =>
        i.sku === item.sku &&
        i.projectId === project.id &&
        i.entityId === item.entityId &&
        (i.batch || "") === (item.batch || "") &&
        i.unitCost === item.unitCost,
    );
    if (!target) {
      target = {
        ...item,
        id: uid("stock"),
        quantity: 0,
        reserved: 0,
        frozen: 0,
        inTransit: 0,
        warehouse: `${project.name}现场仓`,
        warehouseType: "项目仓",
        projectId: project.id,
        createdAt: today(),
      };
      s.stock.push(target);
    }
    if (
      s.counts.some(
        (c) =>
          c.warehouse === target.warehouse &&
          ["盘点中", "待复核"].includes(c.status),
      )
    )
      throw new Error("目标仓库盘点冻结中，禁止签收");
    target.quantity += received;
    item.inTransit = (item.inTransit || 0) - received;
    order.received += received;
    s.movements.unshift({
      id: uid("movement"),
      groupId: order.id,
      stockId: target.id,
      date: today(),
      type: "调拨入库",
      quantity: received,
      projectId: project.id,
      cost: "0.00",
      operator: user.name,
      remark: order.remark,
    });
    if (order.received === order.quantity) order.status = "已完成";
  }
  logAction(s, user, `仓储${action}`, id, note || order.remark);
}
