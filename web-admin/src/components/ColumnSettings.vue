<script setup lang="ts">
import { ref, watch, computed } from "vue";
import { ArrowUp, ArrowDown, GripVertical, LockKeyhole } from "@lucide/vue";
import {
  normalizeLayout,
  type TableColumn,
  type ColumnLayout,
  type TableLayout,
} from "../services/table-layout";
const open = defineModel<boolean>({ required: true });
const props = defineProps<{ schema: TableColumn[]; layout: TableLayout }>();
const emit = defineEmits<{ save: [TableLayout] }>();
const draft = ref<ColumnLayout[]>([]),
  dragKey = ref("");
const resetSort = ref(false);
const definition = (key: string) => props.schema.find((c) => c.key === key)!;
watch(open, (v) => {
  if (v) {
    draft.value = structuredClone(props.layout.columns);
    resetSort.value = false;
  }
});
const shown = computed(
  () =>
    draft.value.filter((c) => c.visible && !definition(c.key).locked).length,
);
function move(key: string, index: number) {
  const from = draft.value.findIndex((c) => c.key === key);
  if (from < 0 || definition(key).locked) return;
  const target = draft.value[index];
  if (!target || definition(target.key).locked) return;
  const [item] = draft.value.splice(from, 1);
  draft.value.splice(index, 0, item!);
}
function restore() {
  draft.value = normalizeLayout(props.schema).columns;
  resetSort.value = true;
}
function save() {
  emit(
    "save",
    normalizeLayout(props.schema, {
      ...props.layout,
      columns: draft.value,
      sort: resetSort.value ? null : props.layout.sort,
    }),
  );
}
</script>
<template>
  <el-dialog
    v-model="open"
    title="表头设置"
    width="760px"
    :close-on-click-modal="false"
    class="column-settings-dialog"
    ><p class="column-settings-note">
      拖动调整列顺序，固定列会显示在表格两侧。
    </p>
    <div class="column-settings-labels">
      <span>字段名称</span><span>显示</span><span>列宽</span
      ><span>固定位置</span><span>顺序</span>
    </div>
    <div class="column-settings-list">
      <div
        v-for="(column, index) in draft"
        :key="column.key"
        class="column-setting-row"
        :class="{ 'is-locked': definition(column.key).locked }"
        :draggable="!definition(column.key).locked"
        @dragstart="dragKey = column.key"
        @dragend="dragKey = ''"
        @dragover.prevent
        @drop.prevent="move(dragKey, index)"
      >
        <span class="column-setting-name"
          ><LockKeyhole
            v-if="definition(column.key).locked"
            :size="14"
          /><GripVertical v-else :size="16" /><span>{{
            definition(column.key).label
          }}</span></span
        ><el-checkbox
          v-model="column.visible"
          :disabled="
            !!definition(column.key).locked || (column.visible && shown <= 1)
          "
          :aria-label="`显示${definition(column.key).label}`"
        /><el-input-number
          v-model="column.width"
          :min="definition(column.key).locked ? column.width : 80"
          :max="800"
          :step="10"
          controls-position="right"
          :disabled="!!definition(column.key).locked"
          :aria-label="`${definition(column.key).label}列宽`"
        /><el-select
          v-model="column.fixed"
          :empty-values="[null, undefined]"
          placeholder="不固定"
          :disabled="!!definition(column.key).locked"
          :aria-label="`${definition(column.key).label}固定位置`"
          ><el-option label="不固定" value="" /><el-option
            label="左侧固定"
            value="left" /><el-option label="右侧固定" value="right"
        /></el-select>
        <div class="column-order-buttons">
          <el-button
            :disabled="
              !!definition(column.key).locked ||
              !index ||
              !!definition(draft[index - 1]!.key).locked
            "
            :aria-label="`上移${definition(column.key).label}`"
            @click="move(column.key, index - 1)"
            ><ArrowUp :size="14" /></el-button
          ><el-button
            :disabled="
              !!definition(column.key).locked ||
              index === draft.length - 1 ||
              !!definition(draft[index + 1]!.key).locked
            "
            :aria-label="`下移${definition(column.key).label}`"
            @click="move(column.key, index + 1)"
            ><ArrowDown :size="14"
          /></el-button>
        </div>
      </div>
    </div>
    <template #footer
      ><el-button class="restore-columns" @click="restore">恢复默认</el-button
      ><el-button @click="open = false">取消</el-button
      ><el-button type="primary" @click="save">保存设置</el-button></template
    ></el-dialog
  >
</template>
