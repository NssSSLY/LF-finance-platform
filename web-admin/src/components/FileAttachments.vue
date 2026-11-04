<script setup lang="ts">
import { ref } from "vue";
import { ElMessage } from "element-plus";
import { Paperclip, Download, X } from "@lucide/vue";
import type { Attachment } from "../models/business";
import { saveFile, downloadStoredFile } from "../services/files";
const model = defineModel<Attachment[]>({ required: true });
defineProps<{ readonly?: boolean }>();
const input = ref<HTMLInputElement>();
const busy = ref(false);
async function select(event: Event) {
  const files = Array.from((event.target as HTMLInputElement).files || []);
  if (model.value.length + files.length > 10) {
    ElMessage.error("每张单据最多10个附件");
    return;
  }
  busy.value = true;
  try {
    for (const file of files) {
      if (file.size > 10 * 1024 * 1024) throw new Error("单个附件不能超过10MB");
      if (!/\.(pdf|ofd|png|jpe?g|xlsx|csv|xml)$/i.test(file.name))
        throw new Error("附件仅支持PDF、OFD、图片、Excel、CSV或XML");
      const id = await saveFile(file);
      model.value = [
        ...model.value,
        {
          id,
          name: file.name,
          size: file.size,
          mime: file.type,
          createdAt: new Date().toISOString(),
        },
      ];
    }
  } catch (e) {
    ElMessage.error((e as Error).message);
  } finally {
    busy.value = false;
    (event.target as HTMLInputElement).value = "";
  }
}
async function download(file: Attachment) {
  try {
    await downloadStoredFile(file.id, file.name);
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}
</script>
<template>
  <div class="attachment-field">
    <el-button v-if="!readonly" :loading="busy" @click="input?.click()"
      ><Paperclip :size="14" />添加附件</el-button
    ><input
      ref="input"
      type="file"
      class="visually-hidden"
      multiple
      accept=".pdf,.ofd,.png,.jpg,.jpeg,.xlsx,.csv,.xml"
      aria-label="选择业务附件"
      @change="select"
    />
    <p v-if="!readonly" class="small muted">
      每个文件不超过10MB，最多10个附件。
    </p>
    <div v-for="file in model" :key="file.id" class="attachment-row">
      <Paperclip :size="14" /><span
        >{{ file.name }}
        <small>{{ (file.size / 1024).toFixed(1) }}KB</small></span
      ><el-button link type="primary" @click="download(file)"
        ><Download :size="13" />下载</el-button
      ><el-button
        v-if="!readonly"
        link
        @click="model = model.filter((f) => f.id !== file.id)"
        ><X :size="14" />移除</el-button
      >
    </div>
    <span v-if="readonly && !model.length" class="muted small"
      >暂无归档附件</span
    >
  </div>
</template>
