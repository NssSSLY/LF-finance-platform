import { defineStore } from "pinia";
import { ref, watch } from "vue";
import type { TableLayout } from "../services/table-layout";
import {
  backendEnabled,
  request,
  send,
  ApiError,
} from "../services/backend-api";
import { useBackendSession } from "./backend-session";
const KEY = "lingfei-personal-table-layouts-v1";
export const useTablePreferences = defineStore("table-preferences", () => {
  const state = ref<Record<string, TableLayout>>({});
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || "{}");
    if (p && typeof p === "object" && !Array.isArray(p))
      for (const [k, v] of Object.entries(p)) {
        const layout = v as TableLayout;
        if (layout?.version === 1 && Array.isArray(layout.columns))
          state.value[k] = layout;
      }
  } catch {}
  const get = (user: string, table: string) => state.value[`${user}::${table}`];
  const loaded = new Set<string>(),
    revisions = new Map<string, number>();
  const fromServer = (r: any): TableLayout => ({
    version: 1,
    columns: r.columns.map((c: any) => ({
      key: c.columnKey,
      width: c.widthPx,
      visible: c.visible,
      fixed: c.fixed === "none" ? "" : c.fixed,
    })),
    sort: r.sort
      ? {
          key: r.sort.columnKey,
          order: r.sort.direction === "asc" ? "ascending" : "descending",
        }
      : null,
  });
  const payload = (layout: TableLayout, revision: number) => ({
    schemaVersion: 1,
    expectedRevision: revision,
    columns: layout.columns.map((c) => ({
      columnKey: c.key,
      widthPx: c.width,
      visible: c.visible,
      fixed: c.fixed || "none",
    })),
    sort: layout.sort
      ? {
          columnKey: layout.sort.key,
          direction: layout.sort.order === "ascending" ? "asc" : "desc",
        }
      : null,
  });
  function commit(user: string, table: string, value: TableLayout) {
    state.value = { ...state.value, [`${user}::${table}`]: value };
    try {
      localStorage.setItem(KEY, JSON.stringify(state.value));
    } catch {}
  }
  async function load(user: string, table: string) {
    if (!backendEnabled) return;
    const id = `${user}::${table}`;
    if (loaded.has(id)) return;
    await request(`/api/ui/tables/${encodeURIComponent(table)}`);
    let r = await request(
      `/api/me/table-preferences/${encodeURIComponent(table)}`,
    );
    const cached = get(user, table);
    if (
      r.revision === 0 &&
      cached &&
      cached.columns.length === r.columns.length
    ) {
      try {
        r = await send(
          `/api/me/table-preferences/${encodeURIComponent(table)}`,
          "PUT",
          payload(cached, 0),
        );
      } catch (e) {
        if (e instanceof ApiError && e.status === 409)
          r = await request(
            `/api/me/table-preferences/${encodeURIComponent(table)}`,
          );
        else if (!(e instanceof ApiError) || e.status !== 400) throw e;
      }
    }
    revisions.set(id, r.revision);
    commit(user, table, fromServer(r));
    loaded.add(id);
  }
  async function saveRemote(user: string, table: string, value: TableLayout) {
    await load(user, table);
    const id = `${user}::${table}`;
    const r = await send(
      `/api/me/table-preferences/${encodeURIComponent(table)}`,
      "PUT",
      payload(value, revisions.get(id) || 0),
    );
    revisions.set(id, r.revision);
    commit(user, table, fromServer(r));
  }
  if (backendEnabled)
    watch(
      () => useBackendSession().user,
      () => {
        loaded.clear();
        revisions.clear();
      },
    );
  function save(user: string, table: string, value: TableLayout) {
    if (backendEnabled) return saveRemote(user, table, value);
    const next = {
      ...state.value,
      [`${user}::${table}`]: { ...value, updatedAt: new Date().toISOString() },
    };
    localStorage.setItem(KEY, JSON.stringify(next));
    state.value = next;
  }
  return { get, save, load };
});
