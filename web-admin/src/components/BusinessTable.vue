<script setup lang="ts">
import {
  computed,
  ref,
  watch,
  useAttrs,
  onMounted,
  onBeforeUnmount,
  onActivated,
  nextTick,
  useSlots,
  shallowRef,
  defineComponent,
  onDeactivated,
} from "vue";
import { Rows3, Settings2 } from "@lucide/vue";
import { useRoute } from "vue-router";
import { ElMessage } from "element-plus";
import { useWorkspace } from "../stores/workspace";
import { useTablePreferences } from "../stores/table-preferences";
import {
  columnNodes,
  columnSchema,
  configuredColumns,
} from "../services/table-columns";
import {
  normalizeLayout,
  sortTableRows,
  type TableColumn,
  type TableLayout,
} from "../services/table-layout";
import ColumnSettings from "./ColumnSettings.vue";
import { useDisplayPreferences } from "../stores/display-preferences";
import { backendEnabled } from "../services/backend-api";
import { useBackendSession } from "../stores/backend-session";
defineOptions({ inheritAttrs: false });
const props = withDefaults(
  defineProps<{
    data?: any[];
    fill?: boolean;
    pagination?: boolean;
    tableKey: string;
    remote?: boolean;
    total?: number;
    queryKey?: string;
  }>(),
  { data: () => [], fill: false, pagination: true },
);
const emit = defineEmits<{
  query: [
    {
      page: number;
      pageSize: number;
      sortKey?: string;
      sortOrder?: "asc" | "desc";
    },
  ];
}>();
const remoteReady = ref(!backendEnabled);
const attrs = useAttrs();
const slots = useSlots(),
  workspace = useWorkspace(),
  preferences = useTablePreferences();
const backendSession = useBackendSession();
const route = useRoute(),
  pageId = String(route.meta.pageId || route.path);
const preferenceKey = computed(() => `${pageId}.${props.tableKey}`);
const schema = shallowRef<TableColumn[]>([]),
  settingsOpen = ref(false);
const layout = computed(() =>
  normalizeLayout(
    schema.value,
    preferences.get(workspace.currentUser.id, preferenceKey.value),
  ),
);
let schemaSignature = "",
  disposed = false;
function renderColumns() {
  const nodes = columnNodes(slots.default?.() || []),
    definitions = columnSchema(nodes),
    signature = JSON.stringify(definitions);
  if (signature !== schemaSignature) {
    schemaSignature = signature;
    queueMicrotask(() => {
      if (!disposed) schema.value = definitions;
    });
  }
  return configuredColumns(
    nodes,
    preferences.get(workspace.currentUser.id, preferenceKey.value),
  );
}
const ColumnRenderer = defineComponent({
  props: ["nodes"],
  setup: (p) => () => p.nodes,
});
async function saveLayout(value: TableLayout) {
  try {
    await preferences.save(
      workspace.currentUser.id,
      preferenceKey.value,
      normalizeLayout(schema.value, value),
    );
    return true;
  } catch (e) {
    ElMessage.error(
      backendEnabled
        ? (e as Error).message
        : "表头设置未能保存，请检查浏览器存储空间",
    );
    return false;
  }
}
async function saveSettings(value: TableLayout) {
  if (await saveLayout(value)) settingsOpen.value = false;
}
let restoring = false;
function sortChanged(event: any) {
  if (restoring) return;
  const key = event.column?.columnKey || event.prop;
  saveLayout({
    ...layout.value,
    sort: event.order ? { key, order: event.order } : null,
  });
  current.value = 1;
  table.value?.setScrollTop(0);
}
function dragged(width: number, _old: number, column: any) {
  const key = column.columnKey;
  saveLayout({
    ...layout.value,
    columns: layout.value.columns.map((c) =>
      c.key === key ? { ...c, width } : c,
    ),
  });
}
watch(
  () => JSON.stringify([preferenceKey.value, layout.value]),
  async () => {
    await nextTick();
    if (!table.value) return;
    restoring = true;
    try {
      const sort = layout.value.sort;
      if (sort) {
        const columns = table.value.store?.states.columns.value || [];
        const column = columns.find((c: any) => c.columnKey === sort.key);
        if (column) table.value.sort(column.property, sort.order);
      } else table.value.clearSort();
    } finally {
      restoring = false;
    }
  },
  { flush: "post" },
);
onDeactivated(() => (settingsOpen.value = false));
onBeforeUnmount(() => (disposed = true));
const display = useDisplayPreferences();
const root = ref<HTMLElement>();
const footer = ref<HTMLElement>();
const table = ref<any>();
const current = ref(1),
  size = ref(10),
  height = ref<number>();
const ordered = computed(() =>
  props.remote
    ? props.data
    : sortTableRows(props.data, layout.value.sort, schema.value),
);
const visible = computed(() =>
  props.pagination && !props.remote
    ? ordered.value.slice(
        (current.value - 1) * size.value,
        current.value * size.value,
      )
    : ordered.value,
);
watch(
  () => props.data,
  () => {
    if (!props.remote) current.value = 1;
  },
);
watch(size, () => {
  current.value = 1;
  table.value?.setScrollTop(0);
});
watch(current, () => table.value?.setScrollTop(0));
watch(
  () => (props.remote ? props.total || 0 : props.data.length),
  () => {
    current.value = Math.min(
      current.value,
      Math.max(
        1,
        Math.ceil(
          (props.remote ? props.total || 0 : props.data.length) / size.value,
        ),
      ),
    );
  },
);
watch(
  () => props.queryKey,
  () => (current.value = 1),
);
watch(
  [preferenceKey, () => workspace.currentUser.id, () => schema.value.length],
  async () => {
    if (!schema.value.length) return;
    remoteReady.value = !backendEnabled;
    if (backendEnabled && !backendSession.user) return;
    try {
      await preferences.load(workspace.currentUser.id, preferenceKey.value);
      remoteReady.value = true;
    } catch (e) {
      ElMessage.error((e as Error).message);
    }
  },
  { immediate: true },
);
watch(
  [
    remoteReady,
    current,
    size,
    () => layout.value.sort?.key,
    () => layout.value.sort?.order,
    () => props.queryKey,
  ],
  () => {
    if (props.remote && remoteReady.value)
      emit("query", {
        page: current.value,
        pageSize: size.value,
        sortKey: layout.value.sort?.key,
        sortOrder: layout.value.sort?.order === "ascending" ? "asc" : "desc",
      });
  },
  { immediate: true },
);
function resize() {
  if (!root.value) return;
  if (props.fill) {
    height.value = Math.max(
      140,
      root.value.clientHeight - (footer.value?.offsetHeight || 57),
    );
  } else height.value = undefined;
  table.value?.doLayout();
}
let observer: ResizeObserver | undefined;
onMounted(() => {
  observer = new ResizeObserver(resize);
  if (root.value) observer.observe(root.value);
  if (footer.value) observer.observe(footer.value);
  nextTick(resize);
});
onActivated(() => nextTick(resize));
onBeforeUnmount(() => observer?.disconnect());
</script>
<template>
  <div
    ref="root"
    class="business-data-table"
    :class="[{ 'fill-table': fill }, `density-${display.density}`]"
  >
    <el-table
      ref="table"
      v-bind="attrs"
      :data="visible"
      :height="height"
      border
      :fit="false"
      @sort-change="sortChanged"
      @header-dragend="dragged"
    >
      <ColumnRenderer :nodes="renderColumns()" />
      <template #empty
        ><slot name="empty"><span>暂无数据</span></slot></template
      >
    </el-table>
    <div ref="footer" class="table-footer data-table-footer">
      <div class="record-total">
        <slot name="summary">共 {{ data.length }} 条记录</slot>
      </div>
      <div class="table-page-controls">
        <button
          type="button"
          class="icon-button density-control"
          aria-label="表头设置"
          title="表头设置"
          @click="settingsOpen = true"
        >
          <Settings2 :size="16" />
        </button>
        <el-dropdown trigger="click" @command="display.setDensity($event)">
          <button
            type="button"
            class="icon-button density-control"
            aria-label="表格行间距"
            title="表格行间距"
          >
            <Rows3 :size="16" />
          </button>
          <template #dropdown
            ><el-dropdown-menu
              ><el-dropdown-item
                v-for="d in display.options"
                :key="d.value"
                :command="d.value"
                :class="{ 'is-selected': display.density === d.value }"
                >{{ d.label }}</el-dropdown-item
              ></el-dropdown-menu
            ></template
          >
        </el-dropdown>
        <el-pagination
          v-if="pagination"
          v-model:current-page="current"
          v-model:page-size="size"
          :page-sizes="[10, 20, 50, 100]"
          :total="remote ? total || 0 : data.length"
          :pager-count="5"
          background
          layout="sizes,prev,pager,next"
        />
      </div>
    </div>
    <ColumnSettings
      v-model="settingsOpen"
      :schema="schema"
      :layout="layout"
      @save="saveSettings"
    />
  </div>
</template>
