export interface WorkspaceTab {
  path: string;
  fullPath: string;
  title: string;
  id: string;
  pinned: boolean;
}
export type TabAction = "current" | "others" | "all" | "left" | "right";
export const homeTab = (): WorkspaceTab => ({
  path: "/",
  fullPath: "/",
  title: "我的工作台",
  id: "workspace-home",
  pinned: true,
});
export function closeWorkspaceTabs(
  tabs: WorkspaceTab[],
  active: string,
  target: string,
  action: TabAction,
) {
  const index = tabs.findIndex((t) => t.path === target);
  if (index < 0 && action !== "all") return { tabs, active };
  const next = tabs.filter(
    (t, i) =>
      t.pinned ||
      (action === "all"
        ? false
        : action === "current"
          ? t.path !== target
          : action === "others"
            ? t.path === target
            : action === "left"
              ? i >= index
              : i <= index),
  );
  if (!next.length) next.push(homeTab());
  const path = next.some((t) => t.path === active)
    ? active
    : next[Math.min(Math.max(index, 0), next.length - 1)]!.path;
  return { tabs: next, active: path };
}
