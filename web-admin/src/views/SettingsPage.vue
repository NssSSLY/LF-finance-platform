<script setup lang="ts">
import BusinessTable from "../components/BusinessTable.vue";
import { onDeactivated } from "vue";
import { computed, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { Download, Plus } from "@lucide/vue";
import type { DictionaryItem } from "../types";
import { useWorkspace } from "../stores/workspace";
import { copy, validDay, useQuery } from "../composables/query";
import { entities } from "../models/business";
import { requirePermission, entityAllowed } from "../services/access";
import { logAction } from "../services/business-domain";
import { today, uid, downloadCsv } from "../utils/money";
import PageHeading from "../components/PageHeading.vue";
import QueryPanel from "../components/QueryPanel.vue";
import QueryField from "../components/QueryField.vue";
import ImportActions from "../components/ImportActions.vue";
import EmptyState from "../components/EmptyState.vue";
const store = useWorkspace();
const { draft, applied, run, reset } = useQuery({
  keyword: "",
  type: "",
  entity: "",
  enabled: "",
  effective: "",
});
const page = ref(1);
watch(applied, () => (page.value = 1));
const rows = computed(() =>
  store.dictionaries
    .filter(
      (d) =>
        `${d.code}${d.name}`.includes(applied.value.keyword) &&
        (!applied.value.type || d.type === applied.value.type) &&
        (!applied.value.entity ||
          (d.entityId || "all") === applied.value.entity) &&
        (applied.value.enabled === "" ||
          d.enabled === (applied.value.enabled === "true")) &&
        (!applied.value.effective ||
          ((!d.effectiveFrom || d.effectiveFrom <= applied.value.effective) &&
            (!d.effectiveTo || d.effectiveTo >= applied.value.effective))),
    )
    .sort((a, b) => (a.sort || 0) - (b.sort || 0)),
);
const formOpen = ref(false);
const form = ref<DictionaryItem>();
const existing = computed(() =>
  store.state.dictionaries.find((d) => d.id === form.value?.id),
);
function edit(d?: DictionaryItem) {
  form.value = d
    ? copy(d)
    : {
        id: uid("dictionary"),
        type: "费用类别",
        code: "",
        name: "",
        enabled: false,
        used: false,
        entityId: "all",
        sort: 0,
        effectiveFrom: today(),
        effectiveTo: "",
        version: 0,
      };
  formOpen.value = true;
}
function validate(d: DictionaryItem) {
  if (!["费用类别", "物料分类", "项目类型"].includes(d.type))
    throw new Error("请选择业务字典类型");
  if (!/^[A-Z0-9_]+$/.test(d.code) || !d.name.trim())
    throw new Error("编码须为大写字母、数字或下划线，名称必填");
  if (
    !validDay(d.effectiveFrom || "") ||
    (d.effectiveTo &&
      (!validDay(d.effectiveTo) || d.effectiveTo < (d.effectiveFrom || "")))
  )
    throw new Error("生效及失效日期不正确");
  if (!Number.isSafeInteger(d.sort) || d.sort! < 0)
    throw new Error("排序须为非负整数");
}
function save() {
  if (!form.value) return;
  try {
    const input = copy(form.value);
    validate(input);
    store.transact((s, u) => {
      requirePermission(s, u, "dictionary.write");
      if (
        input.entityId &&
        input.entityId !== "all" &&
        !entityAllowed(u, input.entityId)
      )
        throw new Error("法人范围无权限");
      const old = s.dictionaries.find((d) => d.id === input.id);
      if (
        old &&
        (old.code !== input.code ||
          old.type !== input.type ||
          old.entityId !== input.entityId)
      )
        throw new Error("已保存字典的类型、编码和法人范围不可变更");
      if (
        s.dictionaries.some(
          (d) =>
            d.id !== input.id &&
            d.type === input.type &&
            d.code === input.code &&
            (d.entityId || "all") === (input.entityId || "all"),
        )
      )
        throw new Error("同类型和法人范围下编码重复");
      input.enabled = false;
      input.used = old?.used || false;
      input.updatedAt = new Date().toISOString();
      input.updatedBy = u.name;
      if (old) Object.assign(old, input);
      else s.dictionaries.unshift(input);
      logAction(s, u, "保存字典", input.id, "待发布");
    });
    formOpen.value = false;
    ElMessage.success("字典已保存，发布后生效");
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}
async function toggle(d: DictionaryItem) {
  try {
    await ElMessageBox.confirm(
      d.enabled
        ? "停用后不再用于新业务选择，历史引用保留。确认停用？"
        : "确认发布当前字典项？",
      "字典发布",
      { confirmButtonText: "确认", cancelButtonText: "取消" },
    );
    store.transact((s, u) => {
      requirePermission(s, u, "dictionary.publish");
      const current = s.dictionaries.find((x) => x.id === d.id)!;
      validate(current);
      current.enabled = !current.enabled;
      if (current.enabled) current.version = (current.version || 0) + 1;
      current.updatedBy = u.name;
      current.updatedAt = new Date().toISOString();
      logAction(
        s,
        u,
        current.enabled ? "发布字典" : "停用字典",
        current.id,
        `版本 ${current.version}`,
      );
    });
    ElMessage.success("字典状态已更新");
  } catch (e) {
    if (e instanceof Error) ElMessage.error(e.message);
  }
}
const historyOpen = ref(false);
const historyId = ref("");
const entityName = (id?: string) =>
  !id || id === "all" ? "共用" : entities.find((e) => e.id === id)?.name || id;
function exportRows() {
  downloadCsv(
    "业务字典.csv",
    [
      "字典类型",
      "编码",
      "名称",
      "法人范围",
      "排序",
      "启用",
      "生效日期",
      "失效日期",
      "版本",
      "最后更新人",
      "最后更新时间",
    ],
    rows.value.map((d) => [
      d.type,
      d.code,
      d.name,
      entityName(d.entityId),
      d.sort,
      d.enabled ? "是" : "否",
      d.effectiveFrom,
      d.effectiveTo,
      d.version,
      d.updatedBy,
      d.updatedAt,
    ]),
  );
}
onDeactivated(() => {
  formOpen.value = false;
  historyOpen.value = false;
});
</script>
<template>
  <PageHeading title="业务字典" />
  <section class="card">
    <QueryPanel @search="run" @reset="reset"
      ><template #actions
        ><ImportActions kind="dictionary" /><el-button @click="exportRows"
          ><Download :size="14" />导出</el-button
        ><el-button
          v-if="store.can('dictionary.write')"
          type="primary"
          @click="edit()"
          ><Plus :size="14" />新增字典项</el-button
        ></template
      ><QueryField label="编码 / 名称"
        ><el-input v-model="draft.keyword" clearable /></QueryField
      ><QueryField label="字典类型"
        ><el-select v-model="draft.type" clearable placeholder="全部类型"
          ><el-option
            v-for="v in ['费用类别', '物料分类', '项目类型']"
            :key="v"
            :label="v"
            :value="v" /></el-select></QueryField
      ><QueryField label="法人范围"
        ><el-select v-model="draft.entity" clearable placeholder="全部范围"
          ><el-option label="共用" value="all" /><el-option
            v-for="e in store.allowedEntities"
            :key="e.id"
            :label="e.name"
            :value="e.id" /></el-select></QueryField
      ><QueryField label="发布状态"
        ><el-select v-model="draft.enabled" clearable placeholder="全部状态"
          ><el-option label="已发布启用" value="true" /><el-option
            label="停用 / 待发布"
            value="false" /></el-select></QueryField
      ><QueryField label="有效日期"
        ><el-date-picker
          v-model="draft.effective"
          value-format="YYYY-MM-DD"
          aria-label="字典有效日期" /></QueryField></QueryPanel
    ><BusinessTable :data="rows" fill table-key="dictionary.list"
      ><el-table-column
        prop="type"
        label="字典类型"
        width="115"
        column-key="col.01"
      /><el-table-column
        label="名称 / 编码"
        min-width="170"
        column-key="col.02"
        :sort-value="(row: any) => row.name"
        ><template #default="{ row }"
          ><b class="cell-title">{{ row.name }}</b
          ><small class="cell-subtitle">{{ row.code }}</small></template
        ></el-table-column
      ><el-table-column
        label="法人范围"
        min-width="175"
        column-key="col.03"
        :sort-value="(row: any) => entityName(row.entityId)"
        ><template #default="{ row }">{{
          entityName(row.entityId)
        }}</template></el-table-column
      ><el-table-column
        label="有效期"
        width="185"
        column-key="col.04"
        :sort-value="(row: any) => row.effectiveFrom"
        ><template #default="{ row }"
          >{{ row.effectiveFrom
          }}<small class="cell-subtitle"
            >至 {{ row.effectiveTo || "长期有效" }}</small
          ></template
        ></el-table-column
      ><el-table-column
        prop="sort"
        label="排序"
        width="70"
        column-key="col.05"
      /><el-table-column
        label="发布状态"
        width="115"
        column-key="col.06"
        :sort-value="
          (row: any) => (row.enabled ? '已发布启用' : '停用 / 待发布')
        "
        ><template #default="{ row }"
          ><el-tag :type="row.enabled ? 'success' : 'info'" effect="light">{{
            row.enabled ? "已发布启用" : "停用 / 待发布"
          }}</el-tag></template
        ></el-table-column
      ><el-table-column
        prop="version"
        label="版本"
        width="70"
        column-key="col.07"
      /><el-table-column
        label="引用"
        width="80"
        column-key="col.08"
        :sort-value="(row: any) => (row.used ? '已引用' : '未引用')"
        ><template #default="{ row }">{{
          row.used ? "已引用" : "未引用"
        }}</template></el-table-column
      ><el-table-column
        label="操作"
        width="200"
        fixed="right"
        column-key="col.09"
        ><template #default="{ row }"
          ><div class="row-actions">
            <el-button
              v-if="store.can('dictionary.write')"
              link
              type="primary"
              @click="edit(row)"
              >编辑</el-button
            ><el-button
              v-if="store.can('dictionary.publish')"
              link
              type="primary"
              @click="toggle(row)"
              >{{ row.enabled ? "停用" : "发布" }}</el-button
            ><el-button
              link
              @click="
                historyId = row.id;
                historyOpen = true;
              "
              >变更记录</el-button
            >
          </div></template
        ></el-table-column
      ><template #empty><EmptyState /></template
      ><template #summary>
        <span>共 {{ rows.length }} 项</span>
      </template></BusinessTable
    >
  </section>
  <el-dialog
    v-model="formOpen"
    :title="existing ? '编辑字典项' : '新增字典项'"
    width="640px"
    ><el-form v-if="form" label-position="top"
      ><div class="form-grid">
        <el-form-item label="字典类型 *"
          ><el-select v-model="form.type" :disabled="!!existing"
            ><el-option
              v-for="v in ['费用类别', '物料分类', '项目类型']"
              :key="v"
              :label="v"
              :value="v" /></el-select></el-form-item
        ><el-form-item label="编码 *"
          ><el-input v-model="form.code" :disabled="!!existing" /></el-form-item
        ><el-form-item label="显示名称 *"
          ><el-input v-model="form.name" maxlength="60" /></el-form-item
        ><el-form-item label="适用法人"
          ><el-select v-model="form.entityId" :disabled="!!existing"
            ><el-option label="共用" value="all" /><el-option
              v-for="e in store.allowedEntities"
              :key="e.id"
              :label="e.name"
              :value="e.id" /></el-select></el-form-item
        ><el-form-item label="生效日期 *"
          ><el-date-picker
            v-model="form.effectiveFrom"
            value-format="YYYY-MM-DD" /></el-form-item
        ><el-form-item label="失效日期"
          ><el-date-picker
            v-model="form.effectiveTo"
            value-format="YYYY-MM-DD" /></el-form-item
        ><el-form-item label="排序"
          ><el-input-number v-model="form.sort" :min="0" :precision="0"
        /></el-form-item></div></el-form
    ><template #footer
      ><el-button @click="formOpen = false">取消</el-button
      ><el-button type="primary" @click="save">保存待发布</el-button></template
    ></el-dialog
  ><el-dialog v-model="historyOpen" title="字典变更记录" width="700px"
    ><BusinessTable
      :data="store.state.audit.filter((a) => a.subjectId === historyId)"
      table-key="dictionary.history"
      ><el-table-column
        label="时间"
        min-width="180"
        column-key="col.01"
        :sort-value="(row: any) => new Date(row.date).toLocaleString('zh-CN')"
        ><template #default="{ row }">{{
          new Date(row.date).toLocaleString("zh-CN")
        }}</template></el-table-column
      ><el-table-column
        prop="type"
        label="操作"
        width="110"
        column-key="col.02" /><el-table-column
        label="人员"
        width="110"
        column-key="col.03"
        :sort-value="(row: any) => store.userName(row.userId)"
        ><template #default="{ row }">{{
          store.userName(row.userId)
        }}</template></el-table-column
      ><el-table-column
        prop="detail"
        label="变更说明"
        min-width="180"
        column-key="col.04" /></BusinessTable
  ></el-dialog>
</template>
