<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { Upload, Download, FileSpreadsheet, CircleCheck } from "@lucide/vue";
import type { ImportKind, ImportBatch, User } from "../models/business";
import type { SourceRow, ImportError } from "../services/imports";
import { importSchemas } from "../services/import-schema";
import { readSpreadsheet, downloadTemplate } from "../services/spreadsheets";
import { prepareImport, commitPreparedImport } from "../services/imports";
import { saveFile, removeFile, downloadStoredFile } from "../services/files";
import { useWorkspace } from "../stores/workspace";
import { downloadCsv, uid } from "../utils/money";
const open = defineModel<boolean>({ required: true });
const props = defineProps<{ kind: ImportKind }>();
const emit = defineEmits<{ imported: [number] }>();
const store = useWorkspace();
const input = ref<HTMLInputElement>();
const file = ref<File>();
const sourceRows = ref<SourceRow[]>([]);
const fileErrors = ref<ImportError[]>([]);
const checksum = ref("");
const busy = ref(false);
const done = ref(0);
const tab = ref("upload");
const previewPage = ref(1);
const schema = computed(() => importSchemas[props.kind]);
const actor = computed<User>(() => ({
  ...store.currentUser,
  entityIds: store.currentUser.entityIds.filter(
    (id) => store.entity === "all" || id === store.entity,
  ),
}));
const validation = computed(() => {
  try {
    return prepareImport(props.kind, sourceRows.value, store.state, actor.value)
      .preview;
  } catch (e) {
    return {
      errors: [
        { row: 0, column: "权限", message: (e as Error).message, value: "" },
      ],
      records: 0,
      rows: sourceRows.value,
    };
  }
});
const errors = computed(() => [
  ...fileErrors.value,
  ...(file.value ? validation.value.errors : []),
  ...(file.value &&
  store.state.importBatches.some(
    (b) => b.kind === props.kind && b.checksum === checksum.value,
  )
    ? [
        {
          row: 0,
          column: "文件",
          message: "该文件已成功导入，不能重复提交",
          value: "",
        },
      ]
    : []),
]);
const history = computed(() =>
  store.state.importBatches.filter(
    (b) =>
      b.kind === props.kind &&
      (b.userId === store.currentUser.id ||
        (store.can(schema.value.permission) &&
          schema.value.permission !== "expense.import")) &&
      b.entityIds.every((id) => store.currentUser.entityIds.includes(id)),
  ),
);
watch(open, (value) => {
  if (value) {
    file.value = undefined;
    sourceRows.value = [];
    fileErrors.value = [];
    checksum.value = "";
    done.value = 0;
    tab.value = "upload";
    previewPage.value = 1;
  }
});
async function readFile(event: Event) {
  const selected = (event.target as HTMLInputElement).files?.[0];
  if (!selected) return;
  file.value = selected;
  sourceRows.value = [];
  fileErrors.value = [];
  checksum.value = "";
  done.value = 0;
  busy.value = true;
  try {
    const result = await readSpreadsheet(selected, props.kind);
    sourceRows.value = result.rows;
    fileErrors.value = result.errors;
    checksum.value = result.checksum;
    previewPage.value = 1;
  } catch (e) {
    fileErrors.value = [
      { row: 0, column: "文件", message: (e as Error).message, value: "" },
    ];
  } finally {
    busy.value = false;
    (event.target as HTMLInputElement).value = "";
  }
}
async function template() {
  busy.value = true;
  try {
    await downloadTemplate(props.kind);
  } catch (e) {
    ElMessage.error((e as Error).message);
  } finally {
    busy.value = false;
  }
}
async function confirm() {
  if (
    !file.value ||
    busy.value ||
    errors.value.length ||
    !sourceRows.value.length
  )
    return;
  busy.value = true;
  const archiveId = uid("import-file");
  try {
    await saveFile(file.value, archiveId);
    const batch: ImportBatch = {
      id: uid("import"),
      kind: props.kind,
      fileName: file.value.name,
      checksum: checksum.value,
      count: validation.value.records,
      createdAt: new Date().toISOString(),
      userId: store.currentUser.id,
      entityIds: [...actor.value.entityIds],
      archiveId,
    };
    store.transact((s, u) => {
      const currentActor = { ...u, entityIds: actor.value.entityIds };
      const next = commitPreparedImport(
        props.kind,
        sourceRows.value,
        s,
        currentActor,
        batch,
      );
      Object.assign(s, next);
    });
    done.value = batch.count;
    emit("imported", done.value);
    ElMessage.success(`已导入 ${done.value} 条业务记录`);
  } catch (e) {
    try {
      await removeFile(archiveId);
    } catch {}
    ElMessage.error((e as Error).message);
  } finally {
    busy.value = false;
  }
}
function exportErrors() {
  downloadCsv(
    `${schema.value.name}导入错误.csv`,
    ["文件行号", "字段", "错误说明", "原值"],
    errors.value.map((e) => [e.row || "", e.column, e.message, e.value]),
  );
}
async function original(batch: ImportBatch) {
  try {
    await downloadStoredFile(batch.archiveId, batch.fileName);
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}
</script>
<template>
  <el-dialog
    v-model="open"
    :title="`${schema.name}导入`"
    width="1000px"
    :close-on-click-modal="false"
    ><el-tabs v-model="tab"
      ><el-tab-pane label="文件导入" name="upload" /><el-tab-pane
        label="导入记录"
        name="history" /></el-tabs
    ><template v-if="tab === 'upload'"
      ><div v-if="done" class="import-success">
        <CircleCheck :size="42" />
        <h3>导入完成</h3>
        <p>
          已保存 {{ done }} 条业务记录，原文件和导入批次可在导入记录中查看。
        </p>
      </div>
      <template v-else
        ><div class="import-steps">
          <span>1. 下载并填写模板</span><span>2. 选择文件与校验</span
          ><span>3. 确认导入</span>
        </div>
        <el-alert
          :title="schema.note"
          type="info"
          :closable="false"
          show-icon />
        <div class="import-file-row">
          <el-button :loading="busy" @click="template"
            ><Download :size="14" />下载导入模板</el-button
          ><el-button type="primary" :disabled="busy" @click="input?.click()"
            ><Upload :size="14" />{{
              file ? "重新选择文件" : "选择文件"
            }}</el-button
          ><input
            ref="input"
            type="file"
            accept=".xlsx,.csv"
            class="visually-hidden"
            aria-label="选择导入文件"
            @change="readFile"
          /><span v-if="file" class="selected-file"
            ><FileSpreadsheet :size="16" />{{ file.name }}</span
          >
        </div>
        <p class="small muted">
          支持 .xlsx /
          .csv，最大10MB、5000行。请保留模板列名；公式须转换为数值后导入。
        </p>
        <section v-if="file" v-loading="busy" class="import-preview">
          <div class="spaced-row">
            <h3>校验结果</h3>
            <span :class="errors.length ? 'text-red' : 'text-green'"
              >文件 {{ sourceRows.length }} 行 · 业务记录
              {{ validation.records }} 条 · {{ errors.length }} 项错误</span
            >
          </div>
          <div v-if="errors.length" class="import-errors">
            <div class="spaced-row">
              <p>存在错误时不会写入任何业务数据，请修正后重新选择文件。</p>
              <el-button @click="exportErrors">下载错误明细</el-button>
            </div>
            <el-table :data="errors.slice(0, 100)" max-height="220"
              ><el-table-column
                prop="row"
                label="文件行号"
                width="90" /><el-table-column
                prop="column"
                label="字段"
                width="110" /><el-table-column
                prop="message"
                label="错误说明"
                min-width="360"
            /></el-table>
          </div>
          <h4>数据预览</h4>
          <el-table
            :data="sourceRows.slice((previewPage - 1) * 10, previewPage * 10)"
            max-height="310"
            ><el-table-column
              prop="row"
              label="行号"
              width="60"
              fixed
            /><el-table-column
              v-for="column in schema.columns"
              :key="column.key"
              :label="column.label"
              min-width="140"
              ><template #default="{ row }">{{
                row.values[column.key]
              }}</template></el-table-column
            ></el-table
          ><el-pagination
            v-model:current-page="previewPage"
            layout="prev,pager,next,total"
            :total="sourceRows.length"
            :page-size="10"
          /></section></template></template
    ><el-table v-else :data="history"
      ><el-table-column
        prop="fileName"
        label="文件名称"
        min-width="220"
      /><el-table-column label="导入时间" width="170"
        ><template #default="{ row }">{{
          new Date(row.createdAt).toLocaleString("zh-CN", { hour12: false })
        }}</template></el-table-column
      ><el-table-column label="导入人" width="100"
        ><template #default="{ row }">{{
          store.userName(row.userId)
        }}</template></el-table-column
      ><el-table-column
        prop="count"
        label="记录数"
        width="90"
      /><el-table-column label="操作" width="130"
        ><template #default="{ row }"
          ><el-button link type="primary" @click="original(row)"
            >下载原文件</el-button
          ></template
        ></el-table-column
      ></el-table
    ><template #footer
      ><el-button :disabled="busy" @click="open = false">{{
        done ? "完成" : "关闭"
      }}</el-button
      ><el-button
        v-if="tab === 'upload' && !done"
        type="primary"
        :loading="busy"
        :disabled="
          !file ||
          !sourceRows.length ||
          !!errors.length ||
          !store.can(schema.permission)
        "
        @click="confirm"
        >确认导入
        {{
          file && sourceRows.length ? validation.records + " 条" : ""
        }}</el-button
      ></template
    ></el-dialog
  >
</template>
