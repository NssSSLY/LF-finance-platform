import type { WorkspaceState, User, CountPlan } from "../models/business";
import { entityAllowed, projectAllowed, requirePermission } from "./access";
import { today, uid } from "../utils/money";
import { validDay } from "../composables/query";
import { logAction } from "./business-domain";
export const warehouseFrozen = (s: WorkspaceState, warehouse: string) =>
  s.counts.some(
    (p) => p.warehouse === warehouse && ["盘点中", "待复核"].includes(p.status),
  );
function accessible(s: WorkspaceState, u: User, id: string) {
  const i = s.stock.find((x) => x.id === id);
  if (
    !i ||
    !entityAllowed(u, i.entityId) ||
    (i.projectId &&
      !projectAllowed(
        s,
        u,
        s.projects.find((p) => p.id === i.projectId)!,
      ))
  )
    throw new Error("物料不在授权范围");
  return i;
}
export function receiveStock(
  s: WorkspaceState,
  u: User,
  input: {
    stockId: string;
    quantity: number;
    date: string;
    reference: string;
    remark: string;
  },
) {
  requirePermission(s, u, "inventory.write");
  const i = accessible(s, u, input.stockId);
  if (warehouseFrozen(s, i.warehouse))
    throw new Error("仓库盘点冻结中，禁止入库");
  if (!Number.isSafeInteger(input.quantity) || input.quantity <= 0)
    throw new Error("入库数量须为正整数");
  if (
    !validDay(input.date) ||
    input.date > today() ||
    input.date < (i.createdAt || "0000-01-01")
  )
    throw new Error("入库日期无效或早于期初日期");
  if (input.reference.trim().length < 2)
    throw new Error("请填写验收或采购来源单号");
  if (
    s.movements.some(
      (m) =>
        m.stockId === i.id &&
        m.type === "采购入库" &&
        m.groupId === input.reference.trim(),
    )
  )
    throw new Error("该物料及来源单号已入库");
  i.quantity += input.quantity;
  s.movements.unshift({
    id: uid("movement"),
    groupId: input.reference.trim(),
    stockId: i.id,
    date: input.date,
    type: "采购入库",
    quantity: input.quantity,
    projectId: i.projectId,
    cost: "0.00",
    operator: u.name,
    remark: input.remark,
  });
  logAction(s, u, "采购入库", i.id, input.reference);
}
export function startCount(s: WorkspaceState, u: User, warehouse: string) {
  requirePermission(s, u, "inventory.write");
  if (warehouseFrozen(s, warehouse)) throw new Error("该仓库已有未完成盘点");
  const items = s.stock.filter(
    (i) => i.warehouse === warehouse && entityAllowed(u, i.entityId),
  );
  if (!items.length) throw new Error("仓库不存在或无权限");
  for (const i of items) accessible(s, u, i.id);
  const plan: CountPlan = {
    id: uid("count"),
    code: `PD-${today().replaceAll("-", "")}-${s.counts.length + 1}`,
    warehouse,
    date: today(),
    snapshotAt: new Date().toISOString(),
    creatorId: u.id,
    status: "盘点中",
    lines: items.map((i) => {
      const line = {
        stockId: i.id,
        book: i.quantity,
        actual: i.quantity,
        reason: "",
        frozenBefore: i.frozen || 0,
      };
      i.frozen = i.quantity;
      return line;
    }),
  };
  s.counts.unshift(plan);
  logAction(s, u, "创建盘点", plan.id, warehouse);
  return plan.id;
}
export function saveCount(
  s: WorkspaceState,
  u: User,
  id: string,
  lines: CountPlan["lines"],
  submit: boolean,
) {
  requirePermission(s, u, "inventory.write");
  const p = s.counts.find((p) => p.id === id);
  if (!p || p.creatorId !== u.id || p.status !== "盘点中")
    throw new Error("仅可维护本人盘点中的任务");
  if (
    lines.length !== p.lines.length ||
    new Set(lines.map((l) => l.stockId)).size !== lines.length
  )
    throw new Error("盘点行不完整");
  for (const l of lines) {
    accessible(s, u, l.stockId);
    const base = p.lines.find((x) => x.stockId === l.stockId);
    if (!base || !Number.isSafeInteger(l.actual) || l.actual < 0)
      throw new Error("实盘数量须为非负整数");
    if (submit && l.actual !== base.book && l.reason.trim().length < 2)
      throw new Error("盘点差异须填写原因");
    base.actual = l.actual;
    base.reason = l.reason;
  }
  if (submit) p.status = "待复核";
  logAction(s, u, submit ? "提交盘点" : "保存实盘", p.id, p.warehouse);
}
export function countAction(
  s: WorkspaceState,
  u: User,
  id: string,
  action: "approve" | "return" | "cancel",
  note: string,
) {
  const p = s.counts.find((p) => p.id === id);
  if (!p) throw new Error("盘点单不存在");
  for (const l of p.lines) accessible(s, u, l.stockId);
  if (action === "cancel") {
    requirePermission(s, u, "inventory.write");
    if (p.creatorId !== u.id || p.status !== "盘点中")
      throw new Error("仅可取消本人盘点中的任务");
  } else {
    requirePermission(s, u, "inventory.approve");
    if (p.creatorId === u.id || p.status !== "待复核")
      throw new Error("不能复核本人或非待复核的盘点任务");
    if (note.trim().length < 2) throw new Error("请填写复核意见");
  }
  if (action === "return") p.status = "盘点中";
  else {
    for (const l of p.lines) {
      const i = s.stock.find((i) => i.id === l.stockId)!;
      if (action === "approve") {
        if (i.quantity !== l.book) throw new Error("账面快照已变更，禁止调整");
        if (l.actual < i.reserved + (l.frozenBefore || 0))
          throw new Error("实盘数量不能少于已预留及原冻结库存");
        const delta = l.actual - l.book;
        if (delta)
          s.movements.unshift({
            id: uid("movement"),
            groupId: p.id,
            stockId: i.id,
            date: today(),
            type: delta > 0 ? "盘盈入库" : "盘亏出库",
            quantity: delta,
            projectId: i.projectId,
            cost: "0.00",
            operator: u.name,
            remark: `${l.reason}；复核：${note}`,
          });
        i.quantity = l.actual;
      }
      i.frozen = l.frozenBefore || 0;
    }
    p.status = action === "approve" ? "已调整" : "已取消";
    p.reviewerId = action === "approve" ? u.id : undefined;
  }
  logAction(s, u, `盘点${action}`, id, note);
}
