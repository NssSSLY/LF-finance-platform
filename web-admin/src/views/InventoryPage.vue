<script setup lang="ts">
import BusinessTable from "../components/BusinessTable.vue";
import { onDeactivated } from "vue";
import { computed, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { ElMessage, ElMessageBox } from "element-plus";
import { Download, Plus, ClipboardCheck } from "@lucide/vue";
import type { CountPlan } from "../models/business";
import { useWorkspace } from "../stores/workspace";
import {
  useQuery,
  inDateRange,
  copy,
  type DateRange,
} from "../composables/query";
import {
  receiveStock,
  startCount,
  saveCount,
  countAction,
} from "../services/inventory-domain";
import {
  money,
  multiplyMoney,
  sumMoney,
  today,
  downloadCsv,
} from "../utils/money";
import PageHeading from "../components/PageHeading.vue";
import QueryPanel from "../components/QueryPanel.vue";
import QueryField from "../components/QueryField.vue";
import DateRangeField from "../components/DateRangeField.vue";
import ImportActions from "../components/ImportActions.vue";
import EmptyState from "../components/EmptyState.vue";
import StatusBadge from "../components/StatusBadge.vue";
const store = useWorkspace();
const route = useRoute();
const tab = ref(String(route.query.tab || "stock"));
const page = ref(1);
const { draft, applied, run, reset } = useQuery({
  keyword: "",
  warehouse: "",
  warehouseType: "",
  project: "",
  category: "",
  batch: "",
  status: "",
  movement: "",
  asOf: today(),
  dates: null as DateRange,
});
watch([applied, tab], () => (page.value = 1));
const stockBase = computed(() =>
  store.stock.filter(
    (s) =>
      `${s.sku}${s.name}`.includes(applied.value.keyword) &&
      (!applied.value.warehouse || s.warehouse === applied.value.warehouse) &&
      (!applied.value.warehouseType ||
        s.warehouseType === applied.value.warehouseType) &&
      (tab.value !== "stock" ||
        !applied.value.project ||
        s.projectId === applied.value.project) &&
      (!applied.value.category || s.category === applied.value.category) &&
      (s.batch || "").includes(applied.value.batch),
  ),
);
const stockRows = computed(() =>
  stockBase.value
    .filter((s) => (s.createdAt || "0000-01-01") <= applied.value.asOf)
    .map((s) => ({
      ...s,
      book: store.state.movements
        .filter((m) => m.stockId === s.id && m.date <= applied.value.asOf)
        .reduce((a, m) => a + m.quantity, 0),
    })),
);
const historical = computed(() => applied.value.asOf !== today());
const available = (s: {
  quantity: number;
  reserved: number;
  frozen?: number;
}) => Math.max(0, s.quantity - s.reserved - (s.frozen || 0));
const stockIds = computed(() => new Set(stockBase.value.map((s) => s.id)));
const movements = computed(() =>
  store.state.movements.filter(
    (m) =>
      stockIds.value.has(m.stockId) &&
      (!applied.value.movement || m.type === applied.value.movement) &&
      (!applied.value.project || m.projectId === applied.value.project) &&
      inDateRange(m.date, applied.value.dates),
  ),
);
const orders = computed(() =>
  store.stockOrders.filter(
    (o) =>
      stockIds.value.has(o.stockId) &&
      (!applied.value.status || o.status === applied.value.status) &&
      (!applied.value.project || o.projectId === applied.value.project) &&
      inDateRange(o.date, applied.value.dates),
  ),
);
const counts = computed(() =>
  store.countPlans.filter(
    (c) =>
      (!applied.value.warehouse || c.warehouse === applied.value.warehouse) &&
      (!applied.value.status || c.status === applied.value.status) &&
      inDateRange(c.date, applied.value.dates),
  ),
);
const stockName = (id: string) =>
  store.stock.find((s) => s.id === id)?.name || "—";
const stockUnit = (id: string) =>
  store.stock.find((s) => s.id === id)?.unit || "";
const orderOpen = ref(false);
const editingOrderId = ref<string>();
const order = ref({
  stockId: "",
  type: "耗用" as "耗用" | "调拨",
  projectId: "",
  quantity: 1,
  date: today(),
  remark: "",
});
const receiptOpen = ref(false);
const receipt = ref({
  stockId: "",
  quantity: 1,
  date: today(),
  reference: "",
  remark: "",
});
function newOrder(id = "") {
  editingOrderId.value = undefined;
  order.value = {
    stockId: id,
    type: "耗用",
    projectId: store.stock.find((s) => s.id === id)?.projectId || "",
    quantity: 1,
    date: today(),
    remark: "",
  };
  orderOpen.value = true;
}
function createOrder(submit: boolean) {
  try {
    store.createStockOrder(copy(order.value), submit, editingOrderId.value);
    orderOpen.value = false;
    ElMessage.success(submit ? "仓储申请已提交" : "仓储申请草稿已保存");
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}
function editOrder(id: string) {
  const o = store.stockOrders.find((o) => o.id === id);
  if (!o) return;
  editingOrderId.value = id;
  order.value = {
    stockId: o.stockId,
    type: o.type,
    projectId: o.projectId,
    quantity: o.quantity,
    date: o.date,
    remark: o.remark,
  };
  orderOpen.value = true;
}
function newReceipt(id = "") {
  receipt.value = {
    stockId: id,
    quantity: 1,
    date: today(),
    reference: "",
    remark: "",
  };
  receiptOpen.value = true;
}
function receive() {
  try {
    store.transact((s, u) => receiveStock(s, u, copy(receipt.value)));
    receiptOpen.value = false;
    ElMessage.success("采购入库已登记");
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}
async function action(
  id: string,
  type: "submit" | "withdraw" | "approve" | "return" | "dispatch" | "receive",
) {
  try {
    let qty = 0,
      note = "";
    if (type === "receive") {
      const { value } = await ElMessageBox.prompt(
        "填写本次实际签收数量",
        "调拨签收",
        {
          inputPattern: /^[1-9]\d*$/,
          inputErrorMessage: "请输入正整数",
          confirmButtonText: "签收",
          cancelButtonText: "取消",
        },
      );
      qty = Number(value);
    } else if (["approve", "return"].includes(type)) {
      const { value } = await ElMessageBox.prompt(
        "填写复核意见",
        "仓储申请复核",
        {
          inputValidator: (v: string) =>
            v.trim().length >= 2 || "请至少填写2个字符",
          confirmButtonText: "确认",
          cancelButtonText: "取消",
        },
      );
      note = value;
    } else
      await ElMessageBox.confirm("确认执行当前操作？", "仓储操作", {
        confirmButtonText: "确认",
        cancelButtonText: "取消",
      });
    store.stockOrderAction(id, type, qty, note);
    ElMessage.success("仓储单据已更新");
  } catch (e) {
    if (e instanceof Error) ElMessage.error(e.message);
  }
}
const countNew = ref(false);
const warehouse = ref("");
const countOpen = ref(false);
const countId = ref("");
const countLines = ref<CountPlan["lines"]>([]);
const selectedCount = computed(() =>
  store.countPlans.find((c) => c.id === countId.value),
);
const countEditable = computed(
  () =>
    selectedCount.value?.creatorId === store.currentUser.id &&
    selectedCount.value?.status === "盘点中" &&
    store.can("inventory.write"),
);
function showCount(id: string) {
  const p = store.countPlans.find((c) => c.id === id);
  if (!p) return;
  countId.value = id;
  countLines.value = copy(p.lines);
  countOpen.value = true;
}
function createCount() {
  try {
    const id = store.transact((s, u) => startCount(s, u, warehouse.value));
    countNew.value = false;
    showCount(id);
    ElMessage.success("盘点快照已生成，仓库已冻结");
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}
function saveActual(submit: boolean) {
  try {
    store.transact((s, u) =>
      saveCount(s, u, countId.value, copy(countLines.value), submit),
    );
    if (submit) countOpen.value = false;
    ElMessage.success(submit ? "盘点已提交复核" : "实盘结果已保存");
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}
async function reviewCount(type: "approve" | "return" | "cancel") {
  try {
    let note = "";
    if (type === "cancel")
      await ElMessageBox.confirm(
        "取消后将解除本次盘点冻结，确认取消？",
        "取消盘点",
        { confirmButtonText: "确认", cancelButtonText: "返回" },
      );
    else {
      const { value } = await ElMessageBox.prompt(
        "填写盘点复核意见",
        "盘点复核",
        {
          inputValidator: (v: string) => v.trim().length >= 2 || "请填写意见",
          confirmButtonText: "确认",
          cancelButtonText: "取消",
        },
      );
      note = value;
    }
    store.transact((s, u) => countAction(s, u, countId.value, type, note));
    countOpen.value = false;
    ElMessage.success("盘点状态已更新");
  } catch (e) {
    if (e instanceof Error) ElMessage.error(e.message);
  }
}
function history(id: string) {
  const s = store.stock.find((s) => s.id === id);
  reset();
  draft.value.keyword = s?.sku || "";
  run();
  tab.value = "movements";
}
function exportRows() {
  if (tab.value === "stock")
    downloadCsv(
      `库存-${applied.value.asOf}.csv`,
      [
        "物料编码",
        "名称",
        "规格",
        "仓库",
        "仓库类型",
        "项目",
        "批次",
        "单位",
        "账面数量",
        "单位成本",
        "库存金额",
        "截止日期",
      ],
      stockRows.value.map((s) => [
        s.sku,
        s.name,
        s.specification,
        s.warehouse,
        s.warehouseType,
        store.projectName(s.projectId),
        s.batch,
        s.unit,
        s.book,
        s.unitCost,
        multiplyMoney(s.unitCost, s.book),
        applied.value.asOf,
      ]),
    );
  else if (tab.value === "movements")
    downloadCsv(
      "物料出入库记录.csv",
      [
        "日期",
        "物料",
        "类型",
        "数量",
        "单位",
        "项目",
        "项目成本",
        "关联单据",
        "经办人",
        "说明",
      ],
      movements.value.map((m) => [
        m.date,
        stockName(m.stockId),
        m.type,
        m.quantity,
        stockUnit(m.stockId),
        store.projectName(m.projectId),
        m.cost,
        m.groupId,
        m.operator,
        m.remark,
      ]),
    );
  else if (tab.value === "orders")
    downloadCsv(
      "仓储申请.csv",
      [
        "申请编号",
        "类型",
        "日期",
        "物料",
        "项目",
        "申请数量",
        "已签收",
        "状态",
        "用途",
      ],
      orders.value.map((o) => [
        o.code,
        o.type,
        o.date,
        stockName(o.stockId),
        store.projectName(o.projectId),
        o.quantity,
        o.received,
        o.status,
        o.remark,
      ]),
    );
  else
    downloadCsv(
      "库存盘点.csv",
      ["盘点编号", "仓库", "盘点日期", "快照时间", "盘点人", "状态"],
      counts.value.map((c) => [
        c.code,
        c.warehouse,
        c.date,
        c.snapshotAt,
        store.userName(c.creatorId),
        c.status,
      ]),
    );
}
watch(
  () => route.query,
  (q) => {
    if (route.path !== "/inventory") return;
    if (q.tab) tab.value = String(q.tab);
  },
);
onDeactivated(() => {
  orderOpen.value = false;
  receiptOpen.value = false;
  countNew.value = false;
  countOpen.value = false;
});
</script>
<template>
  <PageHeading title="仓储与物料" />
  <section class="card">
    <div class="card-tabs">
      <el-tabs v-model="tab" @tab-change="reset"
        ><el-tab-pane label="库存台账" name="stock" /><el-tab-pane
          label="出入库记录"
          name="movements" /><el-tab-pane
          label="调拨与耗用申请"
          name="orders" /><el-tab-pane label="库存盘点" name="counts"
      /></el-tabs>
    </div>
    <QueryPanel @search="run" @reset="reset"
      ><template #actions
        ><ImportActions v-if="tab === 'stock'" kind="stock" /><el-button
          @click="exportRows"
          ><Download :size="14" />导出</el-button
        ><template v-if="store.can('inventory.write')"
          ><el-button v-if="tab === 'stock'" @click="newReceipt()"
            >采购入库</el-button
          ><el-button
            v-if="tab === 'counts'"
            type="primary"
            @click="
              warehouse = '';
              countNew = true;
            "
            ><ClipboardCheck :size="14" />新建盘点</el-button
          ><el-button v-else type="primary" @click="newOrder()"
            ><Plus :size="14" />出库申请</el-button
          ></template
        ></template
      ><QueryField v-if="tab !== 'counts'" label="物料名称 / 编码"
        ><el-input v-model="draft.keyword" clearable /></QueryField
      ><QueryField label="仓库"
        ><el-select v-model="draft.warehouse" clearable placeholder="全部仓库"
          ><el-option
            v-for="v in [...new Set(store.stock.map((s) => s.warehouse))]"
            :key="v"
            :label="v"
            :value="v" /></el-select></QueryField
      ><QueryField v-if="tab === 'stock'" label="仓库类型"
        ><el-select
          v-model="draft.warehouseType"
          clearable
          placeholder="全部类型"
          ><el-option label="公司仓" value="公司仓" /><el-option
            label="项目仓"
            value="项目仓" /></el-select></QueryField
      ><QueryField v-if="tab !== 'counts'" label="项目"
        ><el-select
          v-model="draft.project"
          clearable
          filterable
          placeholder="全部项目"
          ><el-option
            v-for="p in store.projects"
            :key="p.id"
            :label="p.name"
            :value="p.id" /></el-select></QueryField
      ><QueryField v-if="tab === 'stock'" label="物料分类"
        ><el-select v-model="draft.category" clearable placeholder="全部分类"
          ><el-option
            v-for="v in [...new Set(store.stock.map((s) => s.category))]"
            :key="v"
            :label="v"
            :value="v" /></el-select></QueryField
      ><QueryField v-if="tab === 'stock'" label="批次"
        ><el-input v-model="draft.batch" clearable /></QueryField
      ><QueryField v-if="tab === 'stock'" label="库存截止日期"
        ><el-date-picker
          v-model="draft.asOf"
          value-format="YYYY-MM-DD"
          :clearable="false"
          :disabled-date="(d: Date) => d.toLocaleDateString('sv-SE') > today()"
          aria-label="库存截止日期" /></QueryField
      ><QueryField v-else label="业务日期" wide
        ><DateRangeField v-model="draft.dates" label="业务日期" /></QueryField
      ><QueryField v-if="tab === 'movements'" label="出入库类型"
        ><el-select v-model="draft.movement" clearable placeholder="全部类型"
          ><el-option
            v-for="v in [
              '期初入库',
              '采购入库',
              '调拨出库',
              '调拨入库',
              '实际耗用',
              '盘盈入库',
              '盘亏出库',
            ]"
            :key="v"
            :label="v"
            :value="v" /></el-select></QueryField
      ><QueryField v-if="['orders', 'counts'].includes(tab)" label="单据状态"
        ><el-select v-model="draft.status" clearable placeholder="全部状态"
          ><el-option
            v-for="v in tab === 'orders'
              ? ['草稿', '待审核', '已批准', '在途', '已完成', '已退回']
              : ['盘点中', '待复核', '已调整', '已取消']"
            :key="v"
            :label="v"
            :value="v" /></el-select></QueryField
    ></QueryPanel>
    <template v-if="tab === 'stock'"
      ><BusinessTable :data="stockRows" fill table-key="inventory.stock"
        ><el-table-column
          label="物料 / 规格"
          min-width="205"
          column-key="col.01"
          :sort-value="(row: any) => row.name"
          ><template #default="{ row }"
            ><b class="cell-title">{{ row.name }}</b
            ><small class="cell-subtitle"
              >{{ row.sku }} · {{ row.specification }}</small
            ></template
          ></el-table-column
        ><el-table-column
          label="仓库 / 项目"
          min-width="200"
          column-key="col.02"
          :sort-value="(row: any) => row.warehouse"
          ><template #default="{ row }"
            >{{ row.warehouse
            }}<small class="cell-subtitle"
              >{{ row.warehouseType }} ·
              {{ store.projectName(row.projectId) }}</small
            ></template
          ></el-table-column
        ><el-table-column
          label="库位 / 批次"
          width="125"
          column-key="col.03"
          :sort-value="(row: any) => row.location || '—'"
          ><template #default="{ row }"
            >{{ row.location || "—"
            }}<small class="cell-subtitle">{{
              row.batch || "—"
            }}</small></template
          ></el-table-column
        ><el-table-column
          label="账面数量"
          width="100"
          align="right"
          column-key="col.04"
          :sort-value="(row: any) => row.book"
          ><template #default="{ row }"
            >{{ row.book }} {{ row.unit }}</template
          ></el-table-column
        ><el-table-column
          label="预留 / 冻结"
          width="115"
          align="right"
          column-key="col.05"
          :sort-value="
            (row: any) =>
              historical ? '—' : `${row.reserved} / ${row.frozen || 0}`
          "
          ><template #default="{ row }">{{
            historical ? "—" : `${row.reserved} / ${row.frozen || 0}`
          }}</template></el-table-column
        ><el-table-column
          label="可用 / 在途"
          width="115"
          align="right"
          column-key="col.06"
          :sort-value="
            (row: any) =>
              historical ? '—' : `${available(row)} / ${row.inTransit || 0}`
          "
          ><template #default="{ row }">{{
            historical ? "—" : `${available(row)} / ${row.inTransit || 0}`
          }}</template></el-table-column
        ><el-table-column
          label="库存金额"
          width="135"
          align="right"
          column-key="col.07"
          :sort-value="
            (row: any) => money(multiplyMoney(row.unitCost, row.book))
          "
          ><template #default="{ row }">{{
            money(multiplyMoney(row.unitCost, row.book))
          }}</template></el-table-column
        ><el-table-column label="库存预警" width="100" column-key="col.08"
          ><template #default="{ row }"
            ><span v-if="row.book < row.minimum" class="text-danger"
              >低于安全库存</span
            ><span v-else>正常</span></template
          ></el-table-column
        ><el-table-column
          label="操作"
          width="185"
          fixed="right"
          column-key="col.09"
          ><template #default="{ row }"
            ><el-button link type="primary" @click="history(row.id)"
              >出入库记录</el-button
            ><el-button
              v-if="store.can('inventory.write')"
              link
              type="primary"
              @click="newOrder(row.id)"
              >申请出库</el-button
            ></template
          ></el-table-column
        ><template #empty><EmptyState /></template
        ><template #summary>
          <span
            >共 {{ stockRows.length }} 项 · 库存金额
            {{
              money(
                sumMoney(
                  stockRows.map((s) => multiplyMoney(s.unitCost, s.book)),
                ),
              )
            }}</span
          >
        </template></BusinessTable
      >

      <p v-if="historical" class="table-note">
        历史截止日按出入库记录还原账面数量，预留、冻结和在途仅在当前库存中展示。
      </p></template
    >
    <template v-else-if="tab === 'movements'"
      ><BusinessTable :data="movements" fill table-key="inventory.movements"
        ><el-table-column
          prop="date"
          label="业务日期"
          width="110"
          column-key="col.01"
        /><el-table-column
          label="物料"
          min-width="180"
          column-key="col.02"
          :sort-value="(row: any) => stockName(row.stockId)"
          ><template #default="{ row }">{{
            stockName(row.stockId)
          }}</template></el-table-column
        ><el-table-column
          prop="type"
          label="流转类型"
          width="115"
          column-key="col.03"
        /><el-table-column
          label="数量"
          width="100"
          align="right"
          column-key="col.04"
          :sort-value="(row: any) => (row.quantity > 0 ? '+' : '')"
          ><template #default="{ row }"
            >{{ row.quantity > 0 ? "+" : "" }}{{ row.quantity }}
            {{ stockUnit(row.stockId) }}</template
          ></el-table-column
        ><el-table-column
          label="项目"
          min-width="195"
          column-key="col.05"
          :sort-value="(row: any) => store.projectName(row.projectId)"
          ><template #default="{ row }">{{
            store.projectName(row.projectId)
          }}</template></el-table-column
        ><el-table-column
          label="项目耗用成本"
          width="135"
          align="right"
          column-key="col.06"
          :sort-value="(row: any) => money(row.cost)"
          ><template #default="{ row }">{{
            money(row.cost)
          }}</template></el-table-column
        ><el-table-column
          prop="operator"
          label="经办人"
          width="95"
          column-key="col.07"
        /><el-table-column
          prop="groupId"
          label="关联单号"
          min-width="190"
          show-overflow-tooltip
          column-key="col.08"
        /><el-table-column
          prop="remark"
          label="业务说明"
          min-width="220"
          show-overflow-tooltip
          column-key="col.09"
        /><template #empty><EmptyState /></template
        ><template #summary>
          <span>共 {{ movements.length }} 条记录</span></template
        ></BusinessTable
      >
    </template>
    <template v-else-if="tab === 'orders'"
      ><BusinessTable :data="orders" fill table-key="inventory.orders"
        ><el-table-column
          label="申请单 / 用途"
          min-width="230"
          column-key="col.01"
          :sort-value="(row: any) => row.code"
          ><template #default="{ row }"
            ><b>{{ row.code }}</b
            ><small class="cell-subtitle">{{ row.remark }}</small></template
          ></el-table-column
        ><el-table-column
          prop="date"
          label="申请日期"
          width="110"
          column-key="col.02"
        /><el-table-column
          prop="type"
          label="类型"
          width="80"
          column-key="col.03"
        /><el-table-column
          label="物料 / 项目"
          min-width="210"
          column-key="col.04"
          :sort-value="(row: any) => stockName(row.stockId)"
          ><template #default="{ row }"
            >{{ stockName(row.stockId)
            }}<small class="cell-subtitle">{{
              store.projectName(row.projectId)
            }}</small></template
          ></el-table-column
        ><el-table-column
          prop="quantity"
          label="申请数量"
          width="100"
          align="right"
          column-key="col.05"
        /><el-table-column
          prop="received"
          label="已签收"
          width="90"
          align="right"
          column-key="col.06"
        /><el-table-column
          label="申请人"
          width="100"
          column-key="col.07"
          :sort-value="(row: any) => store.userName(row.creatorId)"
          ><template #default="{ row }">{{
            store.userName(row.creatorId)
          }}</template></el-table-column
        ><el-table-column
          label="状态"
          width="100"
          column-key="col.08"
          :sort-value="(row: any) => row.status"
          ><template #default="{ row }"
            ><StatusBadge :status="row.status" /></template></el-table-column
        ><el-table-column
          label="操作"
          min-width="190"
          fixed="right"
          column-key="col.09"
          ><template #default="{ row }"
            ><div class="row-actions">
              <template v-if="store.can('inventory.write')"
                ><el-button
                  v-if="
                    ['草稿', '已退回'].includes(row.status) &&
                    row.creatorId === store.currentUser.id
                  "
                  link
                  type="primary"
                  @click="editOrder(row.id)"
                  >编辑 / 补正</el-button
                ><el-button
                  v-if="
                    row.status === '草稿' &&
                    row.creatorId === store.currentUser.id
                  "
                  link
                  type="primary"
                  @click="action(row.id, 'submit')"
                  >提交</el-button
                ><el-button
                  v-if="
                    row.status === '待审核' &&
                    row.creatorId === store.currentUser.id
                  "
                  link
                  @click="action(row.id, 'withdraw')"
                  >撤回</el-button
                ><el-button
                  v-if="row.status === '已批准'"
                  link
                  type="primary"
                  @click="action(row.id, 'dispatch')"
                  >{{
                    row.type === "调拨" ? "确认发出" : "确认耗用"
                  }}</el-button
                ><el-button
                  v-if="row.status === '在途'"
                  link
                  type="primary"
                  @click="action(row.id, 'receive')"
                  >签收</el-button
                ></template
              ><template
                v-if="
                  store.can('inventory.approve') &&
                  row.status === '待审核' &&
                  row.creatorId !== store.currentUser.id
                "
                ><el-button
                  link
                  type="primary"
                  @click="action(row.id, 'approve')"
                  >通过</el-button
                ><el-button link type="danger" @click="action(row.id, 'return')"
                  >退回</el-button
                ></template
              >
            </div></template
          ></el-table-column
        ><template #empty><EmptyState /></template
        ><template #summary>
          <span>共 {{ orders.length }} 笔申请</span></template
        ></BusinessTable
      >
    </template>
    <template v-else
      ><BusinessTable :data="counts" fill table-key="inventory.counts"
        ><el-table-column
          prop="code"
          label="盘点单号"
          min-width="210"
          column-key="col.01"
        /><el-table-column
          prop="warehouse"
          label="仓库"
          min-width="180"
          column-key="col.02"
        /><el-table-column
          prop="date"
          label="盘点日期"
          width="110"
          column-key="col.03"
        /><el-table-column
          label="盘点人"
          width="100"
          column-key="col.04"
          :sort-value="(row: any) => store.userName(row.creatorId)"
          ><template #default="{ row }">{{
            store.userName(row.creatorId)
          }}</template></el-table-column
        ><el-table-column
          label="物料项数"
          width="100"
          column-key="col.05"
          :sort-value="(row: any) => row.lines.length"
          ><template #default="{ row }">{{
            row.lines.length
          }}</template></el-table-column
        ><el-table-column
          prop="status"
          label="状态"
          width="110"
          column-key="col.06"
        /><el-table-column label="操作" width="120" column-key="col.07"
          ><template #default="{ row }"
            ><el-button link type="primary" @click="showCount(row.id)">{{
              row.status === "盘点中" && row.creatorId === store.currentUser.id
                ? "录入实盘"
                : "查看 / 复核"
            }}</el-button></template
          ></el-table-column
        ><template #empty><EmptyState /></template
        ><template #summary>
          <span>共 {{ counts.length }} 个盘点任务</span></template
        ></BusinessTable
      >
    </template>
  </section>
  <el-dialog v-model="orderOpen" title="出库申请" width="680px"
    ><el-form label-position="top"
      ><div class="form-grid">
        <el-form-item label="申请类型 *"
          ><el-radio-group v-model="order.type"
            ><el-radio-button value="耗用">项目耗用</el-radio-button
            ><el-radio-button value="调拨"
              >公司仓调拨</el-radio-button
            ></el-radio-group
          ></el-form-item
        ><el-form-item label="申请日期"
          ><el-date-picker
            v-model="order.date"
            value-format="YYYY-MM-DD" /></el-form-item
        ><el-form-item label="物料 / 源仓库 *" class="full"
          ><el-select v-model="order.stockId" filterable
            ><el-option
              v-for="s in store.stock.filter(
                (s) => order.type !== '调拨' || s.warehouseType === '公司仓',
              )"
              :key="s.id"
              :label="`${s.name} · ${s.warehouse} · 可用 ${available(s)} ${s.unit}`"
              :value="s.id" /></el-select></el-form-item
        ><el-form-item label="目标 / 成本项目 *" class="full"
          ><el-select v-model="order.projectId" filterable
            ><el-option
              v-for="p in store.projects.filter(
                (p) =>
                  ['进行中', '待结项'].includes(p.status) &&
                  p.entityId ===
                    store.stock.find((s) => s.id === order.stockId)?.entityId,
              )"
              :key="p.id"
              :label="p.name"
              :value="p.id" /></el-select></el-form-item
        ><el-form-item label="申请数量 *"
          ><el-input-number
            v-model="order.quantity"
            :min="1"
            :precision="0" /></el-form-item
        ><el-form-item label="用途说明 *" class="full"
          ><el-input v-model="order.remark" type="textarea" :rows="3"
        /></el-form-item></div></el-form
    ><template #footer
      ><el-button @click="orderOpen = false">取消</el-button
      ><el-button @click="createOrder(false)">保存草稿</el-button
      ><el-button type="primary" @click="createOrder(true)"
        >提交复核</el-button
      ></template
    ></el-dialog
  >
  <el-dialog v-model="receiptOpen" title="采购入库" width="640px"
    ><el-form label-position="top"
      ><el-form-item label="物料 / 入库仓库 *"
        ><el-select v-model="receipt.stockId" filterable
          ><el-option
            v-for="s in store.stock"
            :key="s.id"
            :label="`${s.name} · ${s.warehouse} · ${money(s.unitCost)}/${s.unit}`"
            :value="s.id" /></el-select
      ></el-form-item>
      <div class="form-grid">
        <el-form-item label="入库数量 *"
          ><el-input-number
            v-model="receipt.quantity"
            :min="1"
            :precision="0" /></el-form-item
        ><el-form-item label="入库日期 *"
          ><el-date-picker
            v-model="receipt.date"
            value-format="YYYY-MM-DD" /></el-form-item
        ><el-form-item label="验收 / 采购来源单号 *" class="full"
          ><el-input v-model="receipt.reference" /></el-form-item
        ><el-form-item label="备注" class="full"
          ><el-input v-model="receipt.remark" type="textarea"
        /></el-form-item>
      </div>
      <p class="field-help">
        按所选库存批次的单位成本入账；不同成本批次请先建立对应物料批次。
      </p></el-form
    ><template #footer
      ><el-button @click="receiptOpen = false">取消</el-button
      ><el-button type="primary" @click="receive">确认入库</el-button></template
    ></el-dialog
  >
  <el-dialog v-model="countNew" title="新建库存盘点" width="520px"
    ><el-form label-position="top"
      ><el-form-item label="盘点仓库 *"
        ><el-select v-model="warehouse"
          ><el-option
            v-for="w in [...new Set(store.stock.map((s) => s.warehouse))]"
            :key="w"
            :label="w"
            :value="w" /></el-select
      ></el-form-item>
      <p class="field-help">
        创建时生成账面快照并冻结该仓库出入库；盘点复核或取消后解除冻结。
      </p></el-form
    ><template #footer
      ><el-button @click="countNew = false">取消</el-button
      ><el-button type="primary" @click="createCount"
        >生成盘点任务</el-button
      ></template
    ></el-dialog
  >
  <el-dialog
    v-model="countOpen"
    title="库存盘点详情"
    width="1000px"
    :close-on-click-modal="false"
    ><template v-if="selectedCount"
      ><p class="muted">
        {{ selectedCount.code }} · {{ selectedCount.warehouse }} ·
        {{ selectedCount.status }}
      </p>
      <p class="small muted">
        快照时间：{{
          new Date(selectedCount.snapshotAt).toLocaleString("zh-CN")
        }}
      </p>
      <el-table :data="countLines" class="editable-table" :max-height="360"
        ><el-table-column label="物料" min-width="180"
          ><template #default="{ row }">{{
            stockName(row.stockId)
          }}</template></el-table-column
        ><el-table-column
          prop="book"
          label="账面数量"
          width="100"
          align="right"
        /><el-table-column label="实盘数量" width="160"
          ><template #default="{ row }"
            ><el-input-number
              v-if="countEditable"
              v-model="row.actual"
              :min="0"
              :precision="0"
            /><span v-else>{{ row.actual }}</span></template
          ></el-table-column
        ><el-table-column label="差异数量" width="100" align="right"
          ><template #default="{ row }"
            ><span :class="{ 'text-danger': row.actual !== row.book }">{{
              row.actual - row.book
            }}</span></template
          ></el-table-column
        ><el-table-column label="差异原因" min-width="230"
          ><template #default="{ row }"
            ><el-input
              v-if="countEditable"
              v-model="row.reason"
              placeholder="有差异时必填"
            /><span v-else>{{ row.reason || "—" }}</span></template
          ></el-table-column
        ></el-table
      >
      <p class="field-help">
        盘点调整保留盘盈盘亏记录，后续财务处理以盘点差异单为依据。
      </p></template
    ><template #footer
      ><el-button @click="countOpen = false">关闭</el-button
      ><template v-if="countEditable"
        ><el-button @click="reviewCount('cancel')">取消盘点</el-button
        ><el-button @click="saveActual(false)">保存实盘</el-button
        ><el-button type="primary" @click="saveActual(true)"
          >提交复核</el-button
        ></template
      ><template
        v-if="
          selectedCount?.status === '待复核' &&
          selectedCount.creatorId !== store.currentUser.id &&
          store.can('inventory.approve')
        "
        ><el-button @click="reviewCount('return')">退回重盘</el-button
        ><el-button type="primary" @click="reviewCount('approve')"
          >复核并调整库存</el-button
        ></template
      ></template
    ></el-dialog
  >
</template>
