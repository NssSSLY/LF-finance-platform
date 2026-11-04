<script setup lang="ts">
import { ref, onMounted } from "vue";
import { useRoute } from "vue-router";
import { ElMessage } from "element-plus";
import BusinessTable from "./BusinessTable.vue";
import StatusBadge from "./StatusBadge.vue";
import { request } from "../services/backend-api";
import { cell, inventoryStatuses } from "../services/inventory-api";
const props = defineProps<{
  view: string;
  query: Record<string, unknown>;
  queryKey: string;
}>();
const pageId = String(useRoute().meta.pageId),
  columns = ref<any[]>([]),
  rows = ref<any[]>([]),
  total = ref(0),
  loading = ref(false);
let sequence = 0;
onMounted(async () => {
  try {
    const meta = await request(
      `/api/ui/tables/${pageId}.inventory.${props.view}`,
    );
    columns.value = meta.columns;
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
});
async function load(q: any) {
  const ticket = ++sequence;
  loading.value = true;
  try {
    const params = new URLSearchParams({
      page: String(q.page),
      pageSize: String(q.pageSize),
    });
    for (const [k, v] of Object.entries(props.query))
      if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
    if (q.sortKey) {
      const col = columns.value.find((c) => c.columnKey === q.sortKey);
      if (col?.sortField) {
        params.set("sortField", col.sortField);
        params.set("sortOrder", q.sortOrder);
      }
    }
    const result = await request(`/api/inventory/${props.view}?${params}`);
    if (ticket === sequence) {
      rows.value = result.items;
      total.value = result.total;
    }
  } catch (e) {
    ElMessage.error((e as Error).message);
  } finally {
    if (ticket === sequence) loading.value = false;
  }
}
</script>
<template>
  <BusinessTable
    v-loading="loading"
    :data="rows"
    :total="total"
    remote
    :query-key="queryKey"
    :table-key="`inventory.${view}`"
    row-key="id"
    fill
    @query="load"
    ><el-table-column
      v-for="c in columns"
      :key="c.columnKey"
      :column-key="c.columnKey"
      :prop="c.columnKey"
      :label="c.title"
      :width="c.widthPx"
      :fixed="c.fixed === 'none' ? false : c.fixed"
      :sortable="c.sortable"
      show-overflow-tooltip
      :align="
        [
          'amount',
          'totalAmount',
          'amountAfter',
          'quantity',
          'available',
          'reserved',
          'frozen',
          'unitCost',
        ].includes(c.columnKey)
          ? 'right'
          : 'left'
      "
      ><template #default="{ row }"
        ><slot
          v-if="c.columnKey === 'operation'"
          name="actions"
          :row="row"
        /><StatusBadge
          v-else-if="c.columnKey === 'status'"
          :status="inventoryStatuses[row.status] || row.status"
        /><span v-else>{{ cell(row, c.columnKey) }}</span></template
      ></el-table-column
    ><template #summary>共 {{ total }} 条记录</template></BusinessTable
  >
</template>
