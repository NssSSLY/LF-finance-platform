import { createRouter, createWebHistory } from "vue-router";
import type { Permission } from "./models/business";
import { systemPages, pageById, pageByPath } from "./navigation/catalogue";
import { useWorkspace } from "./stores/workspace";
import { backendEnabled } from "./services/backend-api";
import { useBackendSession } from "./stores/backend-session";
const existing: Record<string, () => Promise<unknown>> = {
  "UI-001": () => import("./views/OverviewPage.vue"),
  "UI-002": () =>
    backendEnabled
      ? import("./views/backend/HomePage.vue")
      : import("./views/PersonalView.vue"),
  "UI-006": () => import("./views/AccessPage.vue"),
  "UI-009": () => import("./views/DingTalkPage.vue"),
  "UI-015": () =>
    backendEnabled
      ? import("./views/backend/ProjectsPage.vue")
      : import("./views/ProjectsPage.vue"),
  "UI-020": () => import("./views/ProjectBoardPage.vue"),
  "UI-031": () => import("./views/ExpensesPage.vue"),
  "UI-034": () => import("./views/LedgerPage.vue"),
  "UI-043": () => import("./views/TreasuryPage.vue"),
  "UI-059": () => import("./views/ReportsPage.vue"),
  "UI-073": () =>
    backendEnabled
      ? import("./views/backend/InventoryBookPage.vue")
      : import("./views/InventoryPage.vue"),
  "UI-094": () => import("./views/SettingsPage.vue"),
};
if (backendEnabled) {
  for (const id of ["UI-065", "UI-067"])
    existing[id] = () => import("./views/backend/InventoryMasterPage.vue");
  for (const id of ["UI-071", "UI-077", "UI-078", "UI-082", "UI-089", "UI-090"])
    existing[id] = () => import("./views/backend/InventoryBookPage.vue");
}
export const navigation = systemPages.map((p) => ({
  ...p,
  group: p.parents[0]?.title || "工作台",
  pageId: p.id,
}));
export const router = createRouter({
  history: createWebHistory(),
  routes: [
    ...(backendEnabled
      ? [{ path: "/login", component: () => import("./views/LoginView.vue") }]
      : []),
    ...systemPages.map((p) => ({
      path: p.path,
      name: p.id,
      component: (existing[p.id] ||
        (() => import("./views/BusinessModulePage.vue"))) as any,
      props: existing[p.id] ? undefined : { pageId: p.id },
      meta: { permission: p.permission, pageId: p.id, title: p.title },
    })),
    { path: "/requirements", redirect: "/" },
    {
      path: "/requirements/:pageId",
      redirect: (to) => pageById(String(to.params.pageId))?.path || "/",
    },
    {
      path: "/forbidden",
      component: () => import("./views/ForbiddenView.vue"),
    },
    { path: "/:pathMatch(.*)*", redirect: "/" },
  ],
  scrollBehavior: (to, from) =>
    to.path === from.path ? undefined : { top: 0 },
});
router.beforeEach(async (to) => {
  if (backendEnabled) {
    const session = useBackendSession();
    if (to.path === "/login") return true;
    try {
      await session.ensure();
    } catch {
      return { path: "/login", query: { redirect: to.fullPath } };
    }
    if (!session.user)
      return { path: "/login", query: { redirect: to.fullPath } };
    if (to.meta.pageId && !session.user.pages.includes(String(to.meta.pageId)))
      return { path: "/forbidden", replace: true };
  }
  const s = useWorkspace();
  if (!s.currentUser.enabled && to.path !== "/forbidden")
    return { path: "/forbidden", replace: true };
  const p = to.meta.permission as Permission | undefined;
  if (p && !s.can(p)) return { path: "/forbidden", replace: true };
  return true;
});
router.afterEach(
  (to) =>
    (document.title = `${pageByPath(to.path)?.title || "访问受限"} · 领飞财务协同`),
);
