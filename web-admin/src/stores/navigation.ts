import { ref } from "vue";
import { defineStore } from "pinia";
import { pageByPath, systemPages } from "../navigation/catalogue";
import {
  closeWorkspaceTabs,
  homeTab,
  type TabAction,
  type WorkspaceTab,
} from "../services/tab-policy";
const KEY = "lingfei-workspace-navigation-v1";
export const useNavigation = defineStore("navigation", () => {
  let saved: any;
  try {
    saved = JSON.parse(sessionStorage.getItem(KEY) || "null");
  } catch {}
  const collapsed = ref(false);
  try {
    collapsed.value = localStorage.getItem("lingfei-sidebar-collapsed") === "1";
  } catch {}
  const tabs = ref<WorkspaceTab[]>([homeTab()]);
  const expanded = ref<string[]>(
    Array.isArray(saved?.expanded)
      ? saved.expanded.filter((x: unknown) => typeof x === "string")
      : ["workspace"],
  );
  if (Array.isArray(saved?.tabs))
    for (const t of saved.tabs) {
      const page = pageByPath(t.path);
      if (
        page &&
        page.path !== "/" &&
        !tabs.value.some((x) => x.path === page.path)
      )
        tabs.value.push({
          path: page.path,
          fullPath:
            typeof t.fullPath === "string" &&
            t.fullPath.split("?")[0] === page.path
              ? t.fullPath
              : page.path,
          title: page.title,
          id: `workspace-${crypto.randomUUID()}`,
          pinned: false,
        });
    }
  function persist() {
    try {
      sessionStorage.setItem(
        KEY,
        JSON.stringify({ tabs: tabs.value, expanded: expanded.value }),
      );
    } catch {}
  }
  function open(path: string, fullPath: string) {
    const page = pageByPath(path);
    if (!page) return;
    const old = tabs.value.find((t) => t.path === path);
    if (old) old.fullPath = fullPath;
    else
      tabs.value.push({
        path,
        fullPath,
        title: page.title,
        id: `workspace-${crypto.randomUUID()}`,
        pinned: false,
      });
    for (const p of page.parents)
      if (!expanded.value.includes(p.id)) expanded.value.push(p.id);
    persist();
  }
  function close(active: string, target: string, action: TabAction) {
    const next = closeWorkspaceTabs(tabs.value, active, target, action);
    tabs.value = next.tabs;
    persist();
    return tabs.value.find((t) => t.path === next.active)?.fullPath || "/";
  }
  function refresh(path: string) {
    const tab = tabs.value.find((t) => t.path === path);
    if (tab) {
      tab.id = `workspace-${crypto.randomUUID()}`;
      persist();
    }
  }
  function toggle() {
    collapsed.value = !collapsed.value;
    try {
      localStorage.setItem(
        "lingfei-sidebar-collapsed",
        collapsed.value ? "1" : "0",
      );
    } catch {}
  }
  function expand(id: string, open: boolean) {
    expanded.value = open
      ? [...new Set([...expanded.value, id])]
      : expanded.value.filter((k) => k !== id);
    persist();
  }
  function prune(
    can: (
      p: NonNullable<(typeof systemPages)[number]["permission"]>,
    ) => boolean,
  ) {
    tabs.value = tabs.value.filter((t) => {
      const p = pageByPath(t.path);
      return p && (!p.permission || can(p.permission));
    });
    if (!tabs.value.some((t) => t.path === "/")) tabs.value.unshift(homeTab());
    persist();
  }
  return {
    tabs,
    expanded,
    collapsed,
    open,
    close,
    refresh,
    toggle,
    expand,
    prune,
  };
});
