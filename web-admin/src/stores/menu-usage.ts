import { defineStore } from "pinia";
import { ref } from "vue";
import { pageByPath } from "../navigation/catalogue";
export const useMenuUsage = defineStore("menu-usage", () => {
  type Entry = { count: number; lastVisited: number };
  const visits = ref<Record<string, Record<string, Entry>>>({});
  try {
    const value = JSON.parse(
      localStorage.getItem("lingfei-menu-usage-v1") || "{}",
    );
    for (const [user, entries] of Object.entries(value)) {
      if (!entries || typeof entries !== "object") continue;
      const valid: Record<string, Entry> = {};
      for (const [path, e] of Object.entries(entries)) {
        const entry = e as Entry;
        if (
          pageByPath(path) &&
          path !== "/" &&
          Number.isFinite(entry?.count) &&
          entry.count > 0 &&
          Number.isFinite(entry.lastVisited)
        )
          valid[path] = entry;
      }
      visits.value[user] = valid;
    }
  } catch {}
  function record(user: string, fullPath: string) {
    const path = fullPath.split("?")[0]!;
    if (
      !pageByPath(path) ||
      path === "/" ||
      !user ||
      user === "unauthenticated"
    )
      return;
    const entries = (visits.value[user] ??= {});
    entries[path] = {
      count: (entries[path]?.count || 0) + 1,
      lastVisited: Date.now(),
    };
    try {
      localStorage.setItem(
        "lingfei-menu-usage-v1",
        JSON.stringify(visits.value),
      );
    } catch {}
  }
  return { visits, record };
});
