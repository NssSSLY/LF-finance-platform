import type {
  Permission,
  Role,
  User,
  WorkspaceState,
} from "../models/business";
import type { EntityId, Expense, Project } from "../types";

export function permissionsFor(
  state: Pick<WorkspaceState, "roles">,
  user: User,
): Set<Permission> {
  return new Set(
    state.roles
      .filter((r) => user.roleIds.includes(r.id))
      .flatMap((r) => r.permissions),
  );
}
export function hasPermission(
  state: Pick<WorkspaceState, "roles">,
  user: User,
  permission: Permission,
) {
  return user.enabled && permissionsFor(state, user).has(permission);
}
export function scopeFor(
  roles: Role[],
  user: User,
  permission?: Permission,
): Role["scope"] {
  const scopes = roles
    .filter(
      (r) =>
        user.roleIds.includes(r.id) &&
        (!permission || r.permissions.includes(permission)),
    )
    .map((r) => r.scope);
  return (
    (["all", "entity", "project", "self"] as const).find((s) =>
      scopes.includes(s),
    ) || "self"
  );
}
export function entityAllowed(user: User, entityId: EntityId) {
  return user.enabled && user.entityIds.includes(entityId);
}
export function projectAllowed(
  state: WorkspaceState,
  user: User,
  project: Project,
) {
  if (!project || !entityAllowed(user, project.entityId)) return false;
  const permission = hasPermission(state, user, "project.read")
    ? "project.read"
    : hasPermission(state, user, "integrations.read")
      ? "integrations.read"
      : "expense.create";
  const scope = scopeFor(state.roles, user, permission);
  return (
    scope === "all" ||
    scope === "entity" ||
    user.projectIds.includes(project.id) ||
    project.creatorId === user.id ||
    project.members?.includes(user.id) === true
  );
}
export function expenseAllowed(
  state: WorkspaceState,
  user: User,
  expense: Expense,
) {
  const ids = expense.lines?.map((l) => l.projectId) || [expense.projectId];
  const projects = ids.map((id) => state.projects.find((p) => p.id === id));
  if (projects.some((p) => !p || !entityAllowed(user, p.entityId)))
    return false;
  if (scopeFor(state.roles, user, "expense.read") === "self")
    return (
      expense.applicantId === user.id ||
      expense.ccUserIds?.includes(user.id) === true
    );
  return projects.every((p) => projectAllowed(state, user, p!));
}
export function requirePermission(
  state: WorkspaceState,
  user: User,
  permission: Permission,
) {
  if (!hasPermission(state, user, permission))
    throw new Error("当前账号无此操作权限");
}
export function assertRoleSeparation(state: WorkspaceState, roleIds: string[]) {
  const perms = new Set(
    state.roles
      .filter((r) => roleIds.includes(r.id))
      .flatMap((r) => r.permissions),
  );
  if (perms.has("expense.review") && perms.has("treasury.confirm"))
    throw new Error("财务复核与付款执行应由不同人员承担，不能同时授权");
}
