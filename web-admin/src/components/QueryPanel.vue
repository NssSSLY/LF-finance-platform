<script setup lang="ts">
import { Search, RotateCcw } from "@lucide/vue";
import { ref, onMounted, onUpdated, onBeforeUnmount } from "vue";
defineEmits<{ search: []; reset: [] }>();
const panel = ref<HTMLElement>(),
  split = ref(true);
let observer: ResizeObserver | undefined,
  frame = 0;
function measure() {
  frame = 0;
  if (!panel.value) return;
  const node = panel.value;
  const fields = [...node.querySelectorAll<HTMLElement>(".query-field")].filter(
    (e) => e.offsetWidth,
  );
  const operations = [
    ...node.querySelectorAll<HTMLElement>(
      ".query-operation-buttons .el-button,.query-operation-buttons .el-checkbox",
    ),
  ].filter((e) => e.offsetWidth);
  const search = node.querySelector<HTMLElement>(".query-search-actions")!;
  const style = getComputedStyle(node);
  const available =
    node.clientWidth -
    parseFloat(style.paddingLeft) -
    parseFloat(style.paddingRight);
  const needed =
    fields.reduce((n, e) => n + e.offsetWidth, 0) +
    operations.reduce((n, e) => n + e.offsetWidth, 0) +
    Math.max(0, operations.length - 1) * 8 +
    search.offsetWidth +
    (fields.length + 1) * 14;
  split.value = needed > available;
}
function schedule() {
  if (!frame) frame = requestAnimationFrame(measure);
}
onMounted(() => {
  observer = new ResizeObserver(schedule);
  if (panel.value) observer.observe(panel.value);
  schedule();
});
onUpdated(schedule);
onBeforeUnmount(() => {
  observer?.disconnect();
  cancelAnimationFrame(frame);
});
</script>
<template>
  <form
    ref="panel"
    class="query-panel compact-query-panel"
    :class="{ 'operations-wrapped': split }"
    @submit.prevent="$emit('search')"
  >
    <div class="query-fields"><slot /></div>
    <div v-if="$slots.extra || $slots.actions" class="query-operations">
      <div class="query-operation-buttons">
        <slot name="extra" /><slot name="actions" />
      </div>
    </div>
    <div class="query-actions query-search-actions">
      <el-button type="primary" native-type="submit"
        ><Search :size="14" />查询</el-button
      ><el-button @click="$emit('reset')"
        ><RotateCcw :size="13" />重置</el-button
      >
    </div>
  </form>
</template>
