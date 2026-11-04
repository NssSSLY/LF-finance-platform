import { ref } from "vue";
import { defineStore } from "pinia";
import { businessDefinition } from "../navigation/catalogue";
import {
  seedModuleRecords,
  validateModuleValues,
  newModuleRecord,
  transitionRecord,
  type ModuleRecord,
  type ModuleAction,
} from "../services/module-pages";
const KEY = "lingfei-module-business-records-v1";
export const useModuleRecords = defineStore("module-records", () => {
  let initial: Record<string, ModuleRecord[]> = {};
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || "{}");
    for (const [id, rows] of Object.entries(parsed))
      if (businessDefinition(id) && Array.isArray(rows))
        initial[id] = rows as ModuleRecord[];
  } catch {}
  const state = ref(initial);
  function rows(id: string) {
    if (!state.value[id]) state.value[id] = seedModuleRecords(id);
    return state.value[id]!;
  }
  function mutate(id: string, run: (records: ModuleRecord[]) => void) {
    const next = JSON.parse(JSON.stringify(state.value)) as Record<
      string,
      ModuleRecord[]
    >;
    next[id] ??= seedModuleRecords(id);
    run(next[id]!);
    localStorage.setItem(KEY, JSON.stringify(next));
    state.value = next;
  }
  function save(
    id: string,
    values: Record<string, any>,
    actor: string,
    entityId: string,
    recordId?: string,
    submit = false,
  ) {
    const p = businessDefinition(id);
    if (!p) throw new Error("业务页面不存在");
    validateModuleValues(p, values);
    let saved = "";
    mutate(id, (list) => {
      let row = recordId ? list.find((r) => r.id === recordId) : undefined;
      if (recordId && (!row || !["草稿", "已退回"].includes(row.status)))
        throw new Error("仅可编辑草稿或退回单据");
      if (row) {
        const next = newModuleRecord(p, values, actor, entityId);
        const codeIndex = p.form.findIndex((f) =>
          /^(编号|合同号|合同编号|单据编号|编码|代码)$/.test(f.label),
        );
        const code =
          codeIndex >= 0 && values[`field-${codeIndex}`] ? next.code : row.code;
        if (list.some((r) => r.id !== row!.id && r.code === code))
          throw new Error("单据编号已存在");
        row.values = next.values;
        row.code = code;
        row.entityId = next.entityId;
      } else {
        row = newModuleRecord(p, values, actor, entityId);
        if (list.some((r) => r.code === row!.code))
          throw new Error("单据编号已存在");
        list.unshift(row);
      }
      row.updatedAt = new Date().toISOString();
      row.audit.unshift({
        time: row.updatedAt,
        actor,
        action: "保存草稿",
        note: "",
      });
      if (submit) transitionRecord(row, "submit", actor);
      saved = row.id;
    });
    return saved;
  }
  function action(
    id: string,
    recordId: string,
    type: ModuleAction,
    actor: string,
    note: string,
  ) {
    mutate(id, (list) => {
      const row = list.find((r) => r.id === recordId);
      if (!row) throw new Error("单据不存在");
      transitionRecord(row, type, actor, note);
    });
  }
  function importRows(
    id: string,
    values: Record<string, any>[],
    actor: string,
    entityId: string,
  ) {
    const p = businessDefinition(id)!;
    values.forEach((v) => validateModuleValues(p, v));
    mutate(id, (list) => {
      const existing = new Set(list.map((r) => JSON.stringify(r.values)));
      for (const v of values) {
        const serial = JSON.stringify(v);
        if (existing.has(serial))
          throw new Error("文件中包含重复或已导入的记录");
        existing.add(serial);
        const record = newModuleRecord(p, v, actor, entityId);
        if (list.some((r) => r.code === record.code))
          throw new Error("单据编号已存在");
        list.unshift(record);
      }
    });
  }
  function markAllRead(id: string, actor: string) {
    mutate(id, (list) => {
      for (const r of list)
        if (r.status !== "已读") transitionRecord(r, "read", actor);
    });
  }
  return { state, rows, save, action, importRows, markAllRead };
});
