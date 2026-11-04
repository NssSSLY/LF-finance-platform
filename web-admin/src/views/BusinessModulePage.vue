<script setup lang="ts">
import BusinessTable from "../components/BusinessTable.vue";
import { computed, ref, watch, onDeactivated } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { Plus, Download, Upload, Printer, FileText } from "@lucide/vue";
import { businessDefinition, pageById } from "../navigation/catalogue";
import { useWorkspace } from "../stores/workspace";
import { useModuleRecords } from "../stores/module-records";
import { fieldKind } from "../services/requirements";
import {
  actionKind,
  rowValue,
  displayValue,
  fieldKey,
  validateModuleValues,
  pageCapabilities,
  type ModuleRecord,
  type ModuleAction,
} from "../services/module-pages";
import { parseCsv, checkZipLimits } from "../services/spreadsheets";
import { downloadCsv, today } from "../utils/money";
import { copy } from "../composables/query";
import PageHeading from "../components/PageHeading.vue";
import QueryPanel from "../components/QueryPanel.vue";
import QueryField from "../components/QueryField.vue";
import BusinessField from "../components/BusinessField.vue";
import EmptyState from "../components/EmptyState.vue";
import StatusBadge from "../components/StatusBadge.vue";
const props = defineProps<{ pageId: string }>();
const store = useWorkspace();
const records = useModuleRecords();
const definition = computed(() => businessDefinition(props.pageId)!);
const current = computed(() => pageById(props.pageId)!);
const page = ref(1);
const pageSize = ref(10);
const draft = ref<Record<string, any>>({});
const applied = ref<Record<string, any>>({});
const selectedIds = ref<string[]>([]);
const allRows = computed(() =>
  records
    .rows(props.pageId)
    .filter((r) => store.entity === "all" || r.entityId === store.entity),
);
const rows = computed(() =>
  allRows.value.filter((r) =>
    Object.entries(applied.value).every(([key, value]) => {
      if (value === null || value === undefined || value === "") return true;
      const label = definition.value.filters[Number(key)] || "";
      if (Array.isArray(value)) {
        const date = String(rowValue(r, label, definition.value)).slice(0, 10);
        return date >= value[0] && date <= value[1];
      }
      return displayValue(rowValue(r, label, definition.value))
        .toLowerCase()
        .includes(String(value).toLowerCase());
    }),
  ),
);
function query() {
  applied.value = copy(draft.value);
  page.value = 1;
}
function reset() {
  draft.value = {};
  applied.value = {};
  page.value = 1;
}
const actions = computed(() =>
  definition.value.actions.filter(
    (a) => !["查询", "刷新", "草稿", "保存草稿", "保存"].includes(a.label),
  ),
);
const writable = computed(() => {
  const root = current.value.parents[0]?.id;
  return root === "warehouse" || root === "assets"
    ? store.can("inventory.write")
    : root === "master-data" || root === "system"
      ? store.can("dictionary.write")
      : root === "expenses"
        ? store.can("expense.create")
        : ["ledger", "accounting", "tax", "invoices", "treasury"].includes(
              root || "",
            )
          ? store.can("ledger.write")
          : store.can("project.write");
});
const capabilities = computed(() => pageCapabilities(definition.value));
const formOpen = ref(false);
const formTitle = ref("");
const editingId = ref<string>();
const form = ref<Record<string, any>>({});
const detailOpen = ref(false);
const detailId = ref("");
const selected = computed(() =>
  records.rows(props.pageId).find((r) => r.id === detailId.value),
);
const detailTab = ref("base");
const reviewOpen = ref(false);
const reviewAgree = ref(true);
const reviewNote = ref("");
const actionLabel = ref("");
const sections = computed(() =>
  [...new Set(definition.value.form.map((f) => f.group || "基本信息"))].map(
    (name) => ({
      name,
      fields: definition.value.form
        .map((f, i) => ({ ...f, key: fieldKey(i) }))
        .filter((f) => (f.group || "基本信息") === name),
    }),
  ),
);
const readOnly = (label: string) =>
  /日志|操作记录|审批轨迹|快照|已核销|已分配/.test(label);
function create(label = "新建") {
  editingId.value = undefined;
  formTitle.value = `${label}${definition.value.title}`;
  form.value = {};
  for (const [fIndex, f] of definition.value.form.entries()) {
    if (/日期|发生日/.test(f.label) && fieldKind(f.label) === "date")
      form.value[fieldKey(fIndex)] = today();
    if (/法人|法律主体/.test(f.label))
      form.value[fieldKey(fIndex)] =
        store.entity === "lf-engineering"
          ? "领飞工程有限公司"
          : "领飞科技有限公司";
  }
  formOpen.value = true;
}
function edit(row: ModuleRecord) {
  if (!["草稿", "已退回"].includes(row.status)) {
    ElMessage.warning("当前状态不可编辑");
    return;
  }
  editingId.value = row.id;
  formTitle.value = `编辑${definition.value.title}`;
  form.value = copy(row.values);
  formOpen.value = true;
}
function save(submit: boolean) {
  try {
    const entityId = store.entity === "all" ? "lf-tech" : store.entity;
    records.save(
      props.pageId,
      copy(form.value),
      store.currentUser.name,
      entityId,
      editingId.value,
      submit,
    );
    formOpen.value = false;
    ElMessage.success(submit ? "单据已提交" : "单据已保存");
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}
function show(row: ModuleRecord, tab = "base") {
  detailId.value = row.id;
  detailTab.value = tab;
  detailOpen.value = true;
}
function requiredRow() {
  const r = records
    .rows(props.pageId)
    .find((r) => r.id === selectedIds.value[0]);
  if (!r) {
    ElMessage.warning("请先选择一条记录");
    return;
  }
  return r;
}
async function change(row: ModuleRecord, type: ModuleAction, label: string) {
  try {
    if (["review", "reject"].includes(type)) {
      detailId.value = row.id;
      reviewAgree.value = type === "review";
      reviewNote.value = "";
      actionLabel.value = label;
      reviewOpen.value = true;
      return;
    }
    await ElMessageBox.confirm(`确认${label}当前记录？`, label, {
      confirmButtonText: "确认",
      cancelButtonText: "取消",
    });
    records.action(props.pageId, row.id, type, store.currentUser.name, "");
    ElMessage.success("单据状态已更新");
  } catch (e) {
    if (e instanceof Error) ElMessage.error(e.message);
  }
}
function review() {
  try {
    records.action(
      props.pageId,
      detailId.value,
      reviewAgree.value ? "review" : "reject",
      store.currentUser.name,
      reviewNote.value,
    );
    reviewOpen.value = false;
    ElMessage.success(reviewAgree.value ? "单据已通过审核" : "单据已退回");
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}
function exportRows() {
  downloadCsv(
    `${definition.value.title}.csv`,
    ["单据编号", ...definition.value.columns],
    rows.value.map((r) => [
      r.code,
      ...definition.value.columns.map((c) =>
        displayValue(rowValue(r, c, definition.value)),
      ),
    ]),
  );
}
function printRow(row?: ModuleRecord) {
  if (row) show(row);
  window.print();
}
function blocked(label: string) {
  const type = actionKind(label);
  if (type === "backend")
    return /支付|网银/.test(label)
      ? "尚未接入支付通道"
      : /验真/.test(label)
        ? "尚未配置发票查验服务"
        : /申报|纳税/.test(label)
          ? "尚未配置申报服务"
          : "需完成服务端接入";
  if (
    !writable.value &&
    [
      "create",
      "copy",
      "edit",
      "submit",
      "withdraw",
      "cancel",
      "enable",
      "disable",
      "import",
    ].includes(type)
  )
    return "当前角色没有维护权限";
  return "";
}
function run(label: string) {
  const type = actionKind(label);
  if (type === "readAll") {
    records.markAllRead(props.pageId, store.currentUser.name);
    ElMessage.success("已全部标记为已读");
    return;
  }
  if (type === "create") return create();
  if (type === "export") return exportRows();
  if (type === "import") {
    importOpen.value = true;
    return;
  }
  const row = requiredRow();
  if (!row) return;
  if (type === "copy") {
    create("新建");
    form.value = copy(row.values);
    definition.value.form.forEach((f, i) => {
      if (/^(编号|合同号|合同编号|单据编号|编码|代码)$/.test(f.label))
        delete form.value[fieldKey(i)];
    });
    return;
  }
  if (type === "edit") return edit(row);
  if (type === "detail" || type === "linked")
    return show(row, /历史|轨迹|日志/.test(label) ? "audit" : "base");
  if (type === "print") return printRow(row);
  change(row, type, label);
}
const importOpen = ref(false);
const importFile = ref<HTMLInputElement>();
const importName = ref("");
const importValues = ref<Record<string, any>[]>([]);
const importErrors = ref<string[]>([]);
const importBusy = ref(false);
function template() {
  downloadCsv(
    `${definition.value.title}导入模板.csv`,
    definition.value.form
      .filter((f) => !readOnly(f.label) && fieldKind(f.label) !== "attachment")
      .map((f) => f.label),
    [],
  );
}
async function readImport(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  importName.value = file.name;
  importErrors.value = [];
  importValues.value = [];
  importBusy.value = true;
  try {
    if (file.size > 10 * 1024 * 1024) throw new Error("文件不能超过10MB");
    let matrix: string[][] = [];
    if (/\.csv$/i.test(file.name)) {
      const bytes = await file.arrayBuffer();
      let text;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        text = new TextDecoder("gb18030").decode(bytes);
      }
      matrix = parseCsv(text);
    } else if (/\.xlsx$/i.test(file.name)) {
      const bytes = await file.arrayBuffer();
      checkZipLimits(bytes);
      const ExcelJS = (await import("exceljs")).default;
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(bytes);
      const sheet = book.worksheets[0];
      if (!sheet || sheet.rowCount > 5001 || sheet.columnCount > 100)
        throw new Error("最多5000行、100列");
      sheet.eachRow({ includeEmpty: true }, (r) => {
        const cells: string[] = [];
        r.eachCell({ includeEmpty: true }, (c) => {
          if (c.type === ExcelJS.ValueType.Formula)
            throw new Error("请将公式转换为值后导入");
          cells.push(
            c.value instanceof Date
              ? c.value.toISOString().slice(0, 10)
              : c.text,
          );
        });
        matrix.push(cells);
      });
    } else throw new Error("请选择CSV或XLSX文件");
    if (matrix.length > 5001) throw new Error("单次最多5000行");
    const headers = (matrix[0] || []).map((c) => c.trim());
    const mapped = definition.value.form
      .map((f, i) => ({
        f,
        key: fieldKey(i),
        column: headers.indexOf(f.label),
      }))
      .filter((x) => x.column >= 0);
    if (!mapped.length) throw new Error("没有匹配的模板列名");
    for (let i = 1; i < matrix.length; i++) {
      if (matrix[i]!.every((v) => !v.trim())) continue;
      const values = Object.fromEntries(
        mapped.map((m) => [m.key, matrix[i]![m.column] || ""]),
      );
      importValues.value.push(values);
    }
    if (!importValues.value.length) throw new Error("文件没有数据");
    importValues.value.forEach((v, i) => {
      try {
        validateModuleValues(definition.value, v);
      } catch (e) {
        importErrors.value.push(`第${i + 2}行：${(e as Error).message}`);
      }
    });
  } catch (e) {
    importErrors.value.push((e as Error).message);
  } finally {
    importBusy.value = false;
    input.value = "";
  }
}
function confirmImport() {
  try {
    if (importErrors.value.length || !importValues.value.length) return;
    records.importRows(
      props.pageId,
      importValues.value,
      store.currentUser.name,
      store.entity === "all" ? "lf-tech" : store.entity,
    );
    importOpen.value = false;
    ElMessage.success(`已导入${importValues.value.length}条记录`);
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}
watch(
  () => props.pageId,
  () => {
    reset();
    selectedIds.value = [];
  },
  { immediate: true },
);
onDeactivated(() => {
  formOpen.value = false;
  detailOpen.value = false;
  reviewOpen.value = false;
  importOpen.value = false;
});
</script>
<template>
  <PageHeading :title="definition.title" />
  <section class="card business-module-card">
    <QueryPanel @search="query" @reset="reset"
      ><template #actions
        ><template v-for="(a, i) in actions" :key="i"
          ><el-tooltip :content="blocked(a.label)" :disabled="!blocked(a.label)"
            ><span
              ><el-button
                :type="
                  i === 0 && actionKind(a.label) === 'create'
                    ? 'primary'
                    : undefined
                "
                :disabled="!!blocked(a.label)"
                @click="run(a.label)"
                ><Plus
                  v-if="actionKind(a.label) === 'create'"
                  :size="14"
                /><Download
                  v-if="actionKind(a.label) === 'export'"
                  :size="14"
                /><Upload
                  v-if="actionKind(a.label) === 'import'"
                  :size="14"
                />{{ a.label }}</el-button
              ></span
            ></el-tooltip
          ></template
        ></template
      ><QueryField
        v-for="(label, i) in definition.filters"
        :key="i"
        :label="label"
        :wide="fieldKind(label, true) === 'daterange'"
        ><BusinessField
          v-model="draft[String(i)]"
          :label="label"
          :page="definition"
          filter /></QueryField></QueryPanel
    ><BusinessTable
      :data="rows"
      row-key="id"
      @selection-change="selectedIds = $event.map((r: ModuleRecord) => r.id)"
      fill
      table-key="records.list"
      ><el-table-column
        type="selection"
        width="48"
        column-key="col.01"
      /><el-table-column
        v-for="(label, i) in definition.columns"
        :key="i"
        :label="label"
        :min-width="
          i === 0 ? 190 : /金额|收入|成本|余额|含税/.test(label) ? 145 : 145
        "
        :align="/金额|成本|收入|余额|含税/.test(label) ? 'right' : undefined"
        show-overflow-tooltip
        :column-key="`field-${i}`"
        :sort-value="(row: any) => rowValue(row, label, definition)"
        ><template #default="{ row }"
          ><button
            v-if="i === 0"
            class="text-link cell-title"
            @click="show(row)"
          >
            {{ displayValue(rowValue(row, label, definition)) }}</button
          ><StatusBadge
            v-else-if="/状态/.test(label)"
            :status="row.status"
          /><span v-else>{{
            displayValue(rowValue(row, label, definition))
          }}</span></template
        ></el-table-column
      ><el-table-column
        label="操作"
        width="180"
        fixed="right"
        column-key="col.03"
        ><template #default="{ row }"
          ><div class="row-actions">
            <el-button
              v-if="definition.id === 'UI-003' && row.status === '未读'"
              link
              type="primary"
              @click="change(row, 'read', '标记已读')"
              >标记已读</el-button
            >
            <el-button link type="primary" @click="show(row)">详情</el-button
            ><el-button
              v-if="
                writable &&
                capabilities.edit &&
                ['草稿', '已退回'].includes(row.status)
              "
              link
              type="primary"
              @click="edit(row)"
              >编辑</el-button
            ><el-button
              v-if="
                writable &&
                capabilities.submit &&
                ['草稿', '已退回'].includes(row.status)
              "
              link
              type="primary"
              @click="change(row, 'submit', '提交')"
              >提交</el-button
            ><el-button
              v-if="writable && capabilities.review && row.status === '待审核'"
              link
              type="primary"
              @click="change(row, 'review', '审核')"
              >审核</el-button
            >
          </div></template
        ></el-table-column
      ><template #empty><EmptyState /></template
      ><template #summary>
        <span>共 {{ rows.length }} 条记录</span>
      </template></BusinessTable
    >
  </section>
  <el-dialog
    v-model="formOpen"
    :title="formTitle"
    width="920px"
    :close-on-click-modal="false"
    ><el-form label-position="top" class="business-document-form"
      ><section v-for="section in sections" :key="section.name">
        <h3>{{ section.name }}</h3>
        <div class="form-grid">
          <el-form-item
            v-for="f in section.fields"
            :key="f.key"
            :label="f.label"
            :class="{
              full:
                fieldKind(f.label) === 'textarea' ||
                /附件|照片|图片/.test(f.label),
            }"
            ><BusinessField
              v-model="form[f.key]"
              :label="f.label"
              :page="definition"
              :disabled="readOnly(f.label)"
          /></el-form-item>
        </div></section></el-form
    ><template #footer
      ><el-button @click="formOpen = false">取消</el-button
      ><el-button @click="save(false)">{{
        capabilities.submit ? "保存草稿" : "保存"
      }}</el-button
      ><el-button v-if="capabilities.submit" type="primary" @click="save(true)"
        >保存并提交</el-button
      ></template
    ></el-dialog
  >
  <el-drawer
    v-model="detailOpen"
    :title="`${definition.title}详情`"
    size="820px"
    ><template v-if="selected"
      ><div class="spaced-row">
        <h2>{{ selected.code }}</h2>
        <StatusBadge :status="selected.status" />
      </div>
      <p class="drawer-meta">
        创建人：{{ selected.creator
        }}<span>创建日期：{{ selected.createdAt.slice(0, 10) }}</span>
      </p>
      <el-tabs v-model="detailTab"
        ><el-tab-pane label="基本信息" name="base"
          ><el-descriptions :column="2" border
            ><el-descriptions-item
              v-for="(f, i) in definition.form"
              :key="i"
              :label="f.label"
              >{{
                displayValue(selected.values[fieldKey(i)])
              }}</el-descriptions-item
            ></el-descriptions
          ></el-tab-pane
        ><el-tab-pane label="操作记录" name="audit"
          ><el-timeline
            ><el-timeline-item
              v-for="(entry, i) in selected.audit"
              :key="i"
              :timestamp="new Date(entry.time).toLocaleString('zh-CN')"
              >{{ entry.actor }} · {{ entry.action }}
              <p v-if="entry.note">{{ entry.note }}</p></el-timeline-item
            ></el-timeline
          ><EmptyState
            v-if="!selected.audit.length"
            title="暂无操作记录" /></el-tab-pane></el-tabs></template
    ><template #footer
      ><el-button @click="detailOpen = false">关闭</el-button
      ><el-button
        v-if="
          selected &&
          writable &&
          capabilities.edit &&
          ['草稿', '已退回'].includes(selected.status)
        "
        type="primary"
        @click="edit(selected)"
        >编辑</el-button
      ></template
    ></el-drawer
  >
  <el-dialog
    v-model="reviewOpen"
    :title="`${actionLabel}${definition.title}`"
    width="560px"
    ><el-form label-position="top"
      ><el-form-item label="处理结果"
        ><el-radio-group v-model="reviewAgree"
          ><el-radio :value="true">通过</el-radio
          ><el-radio :value="false">退回</el-radio></el-radio-group
        ></el-form-item
      ><el-form-item label="处理意见 *"
        ><el-input
          v-model="reviewNote"
          type="textarea"
          :rows="4"
          maxlength="1000"
          show-word-limit /></el-form-item></el-form
    ><template #footer
      ><el-button @click="reviewOpen = false">取消</el-button
      ><el-button type="primary" @click="review">确认</el-button></template
    ></el-dialog
  >
  <el-dialog
    v-model="importOpen"
    :title="`导入${definition.title}`"
    width="760px"
    ><div class="spaced-row module-import-actions">
      <el-button @click="template"
        ><Download :size="14" />下载导入模板</el-button
      ><el-button
        type="primary"
        :loading="importBusy"
        @click="importFile?.click()"
        ><Upload :size="14" />选择文件</el-button
      ><input
        ref="importFile"
        type="file"
        accept=".csv,.xlsx"
        class="visually-hidden"
        aria-label="选择导入文件"
        @change="readImport"
      />
    </div>
    <p v-if="importName" class="small muted">{{ importName }}</p>
    <el-alert
      v-for="error in importErrors"
      :key="error"
      :title="error"
      type="error"
      :closable="false"
      class="page-alert"
    /><BusinessTable
      v-if="importValues.length"
      :data="importValues.slice(0, 10)"
      table-key="records.import-preview"
      ><el-table-column
        v-for="(f, i) in definition.form"
        :key="i"
        :label="f.label"
        min-width="150"
        :column-key="`field-${i}`"
        :sort-value="(row: any) => row[fieldKey(i)]"
        ><template #default="{ row }">{{
          row[fieldKey(i)]
        }}</template></el-table-column
      ></BusinessTable
    >
    <p class="small muted">支持XLSX、CSV，单次最多10MB、5000行。</p>
    <template #footer
      ><el-button @click="importOpen = false">取消</el-button
      ><el-button
        type="primary"
        :disabled="!importValues.length || !!importErrors.length || importBusy"
        @click="confirmImport"
        >确认导入 {{ importValues.length || "" }}</el-button
      ></template
    ></el-dialog
  >
</template>
