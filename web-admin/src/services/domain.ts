import type { DemoState } from "../types";
import {
  cents,
  decimal,
  multiplyMoney,
  subtractMoney,
  sumMoney,
  today,
  uid,
} from "../utils/money";

export function adoptApproval(state: DemoState, id: string) {
  const approval = state.approvals.find((item) => item.id === id);
  if (!approval || approval.result !== "agree")
    throw new Error("原审批未同意，不能形成执行资格");
  if (!approval.mapped) throw new Error("模板尚未映射，请先完成字段映射复核");
  const existing = state.expenses.find((item) => item.externalId === id);
  if (existing) return { id: existing.id, created: false };
  const expense = {
    id: uid("expense"),
    code: `BX-${String(state.expenses.length + 1).padStart(3, "0")}`,
    title: approval.title,
    applicant: approval.applicant,
    department: "项目交付部",
    projectId: approval.projectId,
    amount: approval.amount,
    date: approval.date,
    source: "DINGTALK" as const,
    externalId: id,
    approvalResult: "agree" as const,
    status: "待复核" as const,
    remark: "钉钉审批来源，原始字段只读。",
  };
  state.expenses.unshift(expense);
  return { id: expense.id, created: true };
}
export function reviewExpense(state: DemoState, id: string, agree: boolean) {
  const expense = state.expenses.find((item) => item.id === id);
  if (!expense || expense.status !== "待复核")
    throw new Error("当前单据不处于待复核状态");
  if (expense.source === "DINGTALK" && expense.approvalResult !== "agree")
    throw new Error("钉钉原审批未同意");
  if (!agree) {
    expense.status = "已退回";
    return;
  }
  expense.status = "待付款";
  if (!state.payments.some((item) => item.expenseId === id))
    state.payments.unshift({
      id: uid("payment"),
      code: `FK-${state.payments.length + 1}`,
      payee: expense.applicant,
      projectId: expense.projectId,
      amount: expense.amount,
      expenseId: id,
      purpose: expense.title,
      date: today(),
      status: "待确认",
    });
}
export function confirmPayment(state: DemoState, id: string, proof: string) {
  const payment = state.payments.find((item) => item.id === id);
  if (!payment || payment.status !== "待确认")
    throw new Error("付款记录已确认或不存在");
  if (proof.trim().length < 5) throw new Error("请关联有效的银行付款依据");
  payment.status = "已确认";
  payment.proof = proof.trim();
  const expense = state.expenses.find((item) => item.id === payment.expenseId);
  if (expense) expense.status = "已完成";
  state.cash.unshift({
    id: uid("cash"),
    projectId: payment.projectId,
    direction: "支出",
    amount: payment.amount,
    date: today(),
    party: payment.payee,
    proof: proof.trim(),
    source: id,
  });
}
export function settleLedger(
  state: DemoState,
  id: string,
  amount: string,
  proof: string,
) {
  const row = state.ledger.find((item) => item.id === id);
  if (!row) throw new Error("往来记录不存在");
  if (
    cents(amount) <= 0n ||
    cents(amount) > cents(subtractMoney(row.amount, row.settled))
  )
    throw new Error("登记金额须大于0，且不能超过未结余额");
  if (proof.trim().length < 5) throw new Error("请提供有效的核销依据");
  row.settled = sumMoney([row.settled, amount]);
  state.cash.unshift({
    id: uid("cash"),
    projectId: row.projectId,
    direction: row.kind === "应收" ? "收入" : "支出",
    amount: decimal(cents(amount)),
    date: today(),
    party: row.party,
    proof: proof.trim(),
    source: row.id,
  });
}
export function moveStock(
  state: DemoState,
  input: {
    stockId: string;
    quantity: number;
    projectId: string;
    type: "transfer" | "consume";
    remark: string;
  },
) {
  const item = state.stock.find((row) => row.id === input.stockId);
  const project = state.projects.find((row) => row.id === input.projectId);
  if (!item || !project || item.entityId !== project.entityId)
    throw new Error("物料和项目必须属于同一法人");
  if (project.status === "已结项")
    throw new Error("已结项项目不允许新增物料流转");
  if (
    !Number.isSafeInteger(input.quantity) ||
    input.quantity <= 0 ||
    input.quantity > item.quantity - item.reserved
  )
    throw new Error("数量须为正整数，且不能超过可用库存");
  if (input.remark.trim().length < 2) throw new Error("请填写用途或调拨说明");
  if (input.type === "transfer" && item.warehouseType !== "公司仓")
    throw new Error("首版仅支持公司仓调拨至项目仓");
  if (
    input.type === "consume" &&
    item.projectId &&
    item.projectId !== input.projectId
  )
    throw new Error("项目仓物料只能计入所属项目");
  const groupId = uid("movement");
  const amount = multiplyMoney(item.unitCost, input.quantity);
  item.quantity -= input.quantity;
  state.movements.unshift({
    id: uid("movement-row"),
    groupId,
    stockId: item.id,
    date: today(),
    type: input.type === "transfer" ? "调拨出库" : "实际耗用",
    quantity: -input.quantity,
    projectId: project.id,
    cost: input.type === "consume" ? amount : "0.00",
    operator: "仓库经办人",
    remark: input.remark,
  });
  if (input.type === "consume") project.cost = sumMoney([project.cost, amount]);
  else {
    let target = state.stock.find(
      (row) =>
        row.sku === item.sku &&
        row.projectId === project.id &&
        row.unitCost === item.unitCost,
    );
    if (!target) {
      target = {
        ...item,
        id: uid("stock"),
        quantity: 0,
        reserved: 0,
        projectId: project.id,
        warehouse: `${project.name}现场仓`,
        warehouseType: "项目仓",
      };
      state.stock.push(target);
    }
    target.quantity += input.quantity;
    state.movements.unshift({
      id: uid("movement-row"),
      groupId,
      stockId: target.id,
      date: today(),
      type: "调拨入库",
      quantity: input.quantity,
      projectId: project.id,
      cost: "0.00",
      operator: "仓库经办人",
      remark: input.remark,
    });
  }
}
