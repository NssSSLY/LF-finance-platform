<script setup lang="ts">
import { ref } from "vue";
import { ElMessage } from "element-plus";
import { Download, Upload } from "@lucide/vue";
import type { ImportKind } from "../models/business";
import { importSchemas } from "../services/import-schema";
import { downloadTemplate } from "../services/spreadsheets";
import { useWorkspace } from "../stores/workspace";
import ImportDialog from "./ImportDialog.vue";
const props = defineProps<{ kind: ImportKind }>();
const emit = defineEmits<{ imported: [number] }>();
const open = ref(false);
const busy = ref(false);
const store = useWorkspace();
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
</script>
<template>
  <template v-if="store.can(importSchemas[kind].permission)"
    ><el-button :loading="busy" @click="template"
      ><Download :size="14" />下载模板</el-button
    ><el-button @click="open = true"><Upload :size="14" />导入</el-button
    ><ImportDialog
      v-model="open"
      :kind="kind"
      @imported="emit('imported', $event)"
  /></template>
</template>
