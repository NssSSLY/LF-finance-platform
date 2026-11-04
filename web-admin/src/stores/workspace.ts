import { computed, ref, watch } from "vue";
import { defineStore } from "pinia";
import { createSeed } from "../data/seed";
import { migrateState } from "../data/migrate";
import { entities } from "../models/business";
import type {
  Permission,
  WorkspaceState,
  StockOrder,
  User,
} from "../models/business";
import type { Expense, Project } from "../types";
import {
  entityAllowed,
  expenseAllowed,
  hasPermission,
  projectAllowed,
  requirePermission,
  assertRoleSeparation,
} from "../services/access";
import {
  changeExpenseState,
  changeProjectState,
  logAction,
  matchBankTransaction,
  saveExpense,
  saveProject,
  stockOrderAction,
} from "../services/business-domain";
import { validDay } from "../composables/query";
import { copy } from "../composables/query";
import { today, uid } from "../utils/money";
import { backendEnabled } from "../services/backend-api";
import { useBackendSession } from "./backend-session";

export const STORAGE_KEY = "lingfei-finance-demo-v1";
export const SESSION_KEY = "lingfei-finance-session-user";
function restore(): WorkspaceState {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (
      value?.schemaVersion === 1 &&
      [
        "projects",
        "expenses",
        "stock",
        "movements",
        "ledger",
        "payments",
        "cash",
        "approvals",
        "events",
        "dictionaries",
      ].every((k) => Array.isArray(value[k])) &&
      value.settings
    ) {
      if (value.dataModelVersion !== 2)
        localStorage.setItem(
          "lingfei-finance-backup-before-v2",
          JSON.stringify(value),
        );
      return migrateState(value);
    }
  } catch {}
  return migrateState(createSeed());
}
export const useWorkspace = defineStore("workspace", () => {
  const session = useBackendSession();
  const initialState = backendEnabled ? migrateState(createSeed()) : restore();
  if (backendEnabled)
    for (const key of [
      "projects",
      "expenses",
      "stock",
      "movements",
      "ledger",
      "payments",
      "cash",
      "approvals",
      "events",
      "bankAccounts",
      "bankTransactions",
      "advances",
      "importBatches",
      "audit",
      "savedViews",
      "stockOrders",
      "counts",
      "financialEvents",
    ] as const)
      (initialState as any)[key] = [];
  const state = ref<WorkspaceState>(initialState);
  const entity = ref<"all" | "lf-tech" | "lf-engineering">("all");
  if (backendEnabled)
    watch(
      () => session.user?.id,
      () => {
        entity.value = "all";
      },
    );
  const persistenceError = ref(false);
  let initial = "u-platform";
  try {
    initial =
      localStorage.getItem(SESSION_KEY) ||
      import.meta.env.VITE_DEV_USER_ID ||
      "u-platform";
  } catch {}
  const userId = ref(initial);
  const currentUser = computed(
    () =>
      (backendEnabled
        ? session.user
          ? {
              ...session.user,
              employeeCode: session.user.username,
              roleIds: [],
              projectIds: [],
            }
          : undefined
        : state.value.users.find((u) => u.id === userId.value && u.enabled)) ||
      ({
        id: "unauthenticated",
        employeeCode: "",
        name: "未登录",
        department: "",
        roleIds: [],
        entityIds: [],
        projectIds: [],
        enabled: false,
      } as User),
  );
  const can = (permission: Permission) =>
    backendEnabled
      ? !!session.user?.permissions.includes(permission)
      : hasPermission(state.value, currentUser.value, permission);
  const roleNames = computed(() =>
    backendEnabled
      ? session.user?.permissions.includes("project.approve")
        ? "项目复核权限"
        : "项目业务权限"
      : state.value.roles
          .filter((r) => currentUser.value.roleIds.includes(r.id))
          .map((r) => r.name)
          .join(" / "),
  );
  const allowedEntities = computed(() =>
    backendEnabled
      ? session.metadata.entities
      : entities.filter((e) => entityAllowed(currentUser.value, e.id)),
  );
  const projectInScope = (p: Project) =>
    projectAllowed(state.value, currentUser.value, p) &&
    (entity.value === "all" || p.entityId === entity.value);
  const projects = computed(() => state.value.projects.filter(projectInScope));
  const projectIds = computed(() => new Set(projects.value.map((p) => p.id)));
  const expenses = computed(() =>
    can("expense.read")
      ? state.value.expenses.filter(
          (e) =>
            expenseAllowed(state.value, currentUser.value, e) &&
            (e.lines?.map((l) => l.projectId) || [e.projectId]).every((id) => {
              const p = state.value.projects.find((p) => p.id === id);
              return (
                !!p && (entity.value === "all" || p.entityId === entity.value)
              );
            }),
        )
      : [],
  );
  const stock = computed(() =>
    can("inventory.read")
      ? state.value.stock.filter(
          (s) =>
            entityAllowed(currentUser.value, s.entityId) &&
            (entity.value === "all" || s.entityId === entity.value) &&
            (!s.projectId || projectIds.value.has(s.projectId)),
        )
      : [],
  );
  const ledger = computed(() =>
    can("ledger.read")
      ? state.value.ledger.filter((r) => projectIds.value.has(r.projectId))
      : [],
  );
  const payments = computed(() =>
    can("treasury.read")
      ? state.value.payments.filter((r) => projectIds.value.has(r.projectId))
      : [],
  );
  const cash = computed(() =>
    can("treasury.read") || can("reports.read")
      ? state.value.cash.filter((r) => projectIds.value.has(r.projectId))
      : [],
  );
  const approvals = computed(() =>
    can("integrations.read")
      ? state.value.approvals.filter((a) => projectIds.value.has(a.projectId))
      : [],
  );
  const events = computed(() =>
    state.value.events.filter((e) =>
      approvals.value.some((a) => a.id === e.instanceId),
    ),
  );
  const bankAccounts = computed(() =>
    can("treasury.read")
      ? state.value.bankAccounts.filter(
          (a) =>
            entityAllowed(currentUser.value, a.entityId) &&
            (entity.value === "all" || entity.value === a.entityId),
        )
      : [],
  );
  const bankTransactions = computed(() =>
    state.value.bankTransactions.filter((t) =>
      bankAccounts.value.some((a) => a.id === t.accountId),
    ),
  );
  const stockOrders = computed(() =>
    state.value.stockOrders.filter(
      (o) =>
        stock.value.some((s) => s.id === o.stockId) &&
        projectIds.value.has(o.projectId),
    ),
  );
  const countPlans = computed(() =>
    state.value.counts.filter((p) =>
      stock.value.some((s) => s.warehouse === p.warehouse),
    ),
  );
  const people = computed(() =>
    state.value.users.filter(
      (u) =>
        u.enabled &&
        u.entityIds.some((id) => currentUser.value.entityIds.includes(id)),
    ),
  );
  const dictionaries = computed(() =>
    state.value.dictionaries.filter(
      (d) =>
        !d.entityId ||
        d.entityId === "all" ||
        entityAllowed(currentUser.value, d.entityId),
    ),
  );
  const dictionaryOptions = (type: string) =>
    dictionaries.value
      .filter(
        (d) =>
          d.type === type &&
          d.enabled &&
          (!d.effectiveFrom || d.effectiveFrom <= today()) &&
          (!d.effectiveTo || d.effectiveTo >= today()),
      )
      .sort((a, b) => (a.sort || 0) - (b.sort || 0));
  const projectName = (id?: string) =>
    projects.value.find((p) => p.id === id)?.name || "—";
  const userName = (id?: string) =>
    state.value.users.find((u) => u.id === id)?.name || "—";
  const personalExpenses = computed(() =>
    expenses.value.filter((e) => e.applicantId === currentUser.value.id),
  );
  const myTasks = computed(() => [
    ...expenses.value
      .filter(
        (e) =>
          (can("expense.review") &&
            e.status === "待复核" &&
            e.applicantId !== currentUser.value.id) ||
          (e.applicantId === currentUser.value.id &&
            ["草稿", "已退回"].includes(e.status)),
      )
      .map((e) => ({
        id: `task-${e.id}`,
        documentId: e.id,
        code: e.code,
        title: e.title,
        applicant: e.applicant,
        projectId: e.projectId,
        amount: e.amount,
        date: e.submittedAt || e.createdAt || e.date,
        status: e.status,
        type: "费用报销",
        node:
          e.status === "待复核"
            ? "财务复核"
            : e.status === "已退回"
              ? "补充材料"
              : "待提交",
        path: `/expenses?detail=${e.id}`,
      })),
    ...projects.value
      .filter(
        (p) =>
          (can("project.approve") &&
            p.status === "审批中" &&
            p.creatorId !== currentUser.value.id) ||
          (can("project.write") &&
            p.creatorId === currentUser.value.id &&
            ["草稿", "已驳回"].includes(p.status)),
      )
      .map((p) => ({
        id: `task-${p.id}`,
        documentId: p.id,
        code: p.code,
        title: p.name,
        applicant: userName(p.creatorId),
        projectId: p.id,
        amount: p.budget,
        date: p.updatedAt || p.createdAt || p.startDate,
        status: p.status,
        type: "项目立项",
        node: p.status === "审批中" ? "立项审核" : "待提交立项",
        path: `/projects?detail=${p.id}`,
      })),
    ...stockOrders.value
      .filter(
        (o) =>
          (can("inventory.approve") &&
            o.status === "待审核" &&
            o.creatorId !== currentUser.value.id) ||
          (can("inventory.write") &&
            o.creatorId === currentUser.value.id &&
            ["草稿", "已退回", "已批准", "在途"].includes(o.status)),
      )
      .map((o) => ({
        id: `task-${o.id}`,
        documentId: o.id,
        code: o.code,
        title: `物料${o.type}申请`,
        applicant: userName(o.creatorId),
        projectId: o.projectId,
        amount: "0.00",
        date: o.date,
        status: o.status,
        type: "仓储申请",
        node:
          o.status === "待审核"
            ? "仓储复核"
            : o.status === "已批准"
              ? "待出库"
              : o.status === "在途"
                ? "待签收"
                : "待提交申请",
        path: `/inventory?tab=orders&detail=${o.id}`,
      })),
  ]);
  function transact<T>(action: (draft: WorkspaceState, user: User) => T): T {
    if (backendEnabled) throw new Error("该业务尚未接入后端");
    const next = copy(state.value) as WorkspaceState;
    const actor = next.users.find((u) => u.id === currentUser.value.id)!;
    const result = action(next, actor);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      persistenceError.value = false;
    } catch {
      persistenceError.value = true;
      throw new Error("数据未保存：浏览器存储空间不足或不可用");
    }
    state.value = next;
    return result;
  }
  watch(
    state,
    (value) => {
      if (backendEnabled) return;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
        persistenceError.value = false;
      } catch {
        persistenceError.value = true;
      }
    },
    { deep: true },
  );
  function createStockOrder(
    input: Omit<
      StockOrder,
      "id" | "code" | "creatorId" | "received" | "status"
    >,
    submit: boolean,
    existingId?: string,
  ) {
    return transact((s, user) => {
      requirePermission(s, user, "inventory.write");
      const old = existingId
        ? s.stockOrders.find((o) => o.id === existingId)
        : undefined;
      if (
        existingId &&
        (!old ||
          old.creatorId !== user.id ||
          !["草稿", "已退回"].includes(old.status))
      )
        throw new Error("仅可修改本人草稿或退回的申请");
      const item = s.stock.find((i) => i.id === input.stockId);
      const p = s.projects.find((p) => p.id === input.projectId);
      if (
        !item ||
        !p ||
        !entityAllowed(user, item.entityId) ||
        p.entityId !== item.entityId ||
        !projectAllowed(s, user, p) ||
        !["进行中", "待结项"].includes(p.status)
      )
        throw new Error("物料与项目范围不正确");
      if (
        !Number.isSafeInteger(input.quantity) ||
        input.quantity <= 0 ||
        input.quantity > item.quantity - item.reserved - (item.frozen || 0)
      )
        throw new Error("申请数量超过可用库存");
      if (
        (input.type === "调拨" && item.warehouseType !== "公司仓") ||
        (input.type === "耗用" && item.projectId && item.projectId !== p.id)
      )
        throw new Error("仓库及项目归属不正确");
      if (input.remark.trim().length < 2) throw new Error("请填写用途说明");
      if (!validDay(input.date) || input.date > today())
        throw new Error("申请日期无效或晚于当前日期");
      const order = {
        ...input,
        id: old?.id || uid("stock-order"),
        code:
          old?.code ||
          `CK-${today().replaceAll("-", "")}-${s.stockOrders.length + 1}`,
        creatorId: user.id,
        received: 0,
        status: submit ? ("待审核" as const) : ("草稿" as const),
      };
      if (old) Object.assign(old, order, { reviewedBy: undefined });
      else s.stockOrders.unshift(order);
      logAction(s, user, "新建仓储申请", order.id, order.remark);
      return order.id;
    });
  }
  return {
    state,
    entity,
    currentUser,
    roleNames,
    can,
    allowedEntities,
    projects,
    projectIds,
    expenses,
    personalExpenses,
    myTasks,
    stock,
    ledger,
    payments,
    cash,
    approvals,
    events,
    bankAccounts,
    bankTransactions,
    stockOrders,
    countPlans,
    people,
    dictionaries,
    dictionaryOptions,
    persistenceError,
    projectName,
    userName,
    transact,
    createStockOrder,
    saveExpense: (e: Expense, submit: boolean) =>
      transact((s, u) => saveExpense(s, u, e, submit)),
    expenseAction: (
      id: string,
      action: Parameters<typeof changeExpenseState>[3],
      note = "",
    ) => transact((s, u) => changeExpenseState(s, u, id, action, note)),
    saveProject: (p: Project, submit: boolean) =>
      transact((s, u) => saveProject(s, u, p, submit)),
    projectAction: (
      id: string,
      action: Parameters<typeof changeProjectState>[3],
      note = "",
    ) => transact((s, u) => changeProjectState(s, u, id, action, note)),
    matchBank: (
      id: string,
      type: "payment" | "ledger",
      targetId: string,
      amount: string,
    ) =>
      transact((s, u) =>
        matchBankTransaction(s, u, id, type, targetId, amount),
      ),
    stockOrderAction: (
      id: string,
      action: Parameters<typeof stockOrderAction>[3],
      qty = 0,
      note = "",
    ) => transact((s, u) => stockOrderAction(s, u, id, action, qty, note)),
    assignRoles: (id: string, roleIds: string[]) =>
      transact((s, u) => {
        requirePermission(s, u, "access.manage");
        if (id === u.id) throw new Error("不能修改本人权限");
        assertRoleSeparation(s, roleIds);
        const target = s.users.find((x) => x.id === id);
        if (!target) throw new Error("人员不存在");
        target.roleIds = roleIds;
        logAction(s, u, "调整角色", id, roleIds.join(","));
      }),
  };
});
