<script setup lang="ts">
import BusinessTable from "./BusinessTable.vue";
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  Download,
  Bookmark,
  TrendingUp,
  Wallet,
  CircleDollarSign,
  Landmark,
} from "@lucide/vue";
import { useWorkspace } from "../stores/workspace";
import { useQuery, inDateRange, type DateRange } from "../composables/query";
import {
  cents,
  decimal,
  downloadCsv,
  money,
  subtractMoney,
  sumMoney,
  today,
  uid,
  wan,
} from "../utils/money";
import PageHeading from "./PageHeading.vue";
import MetricCard from "./MetricCard.vue";
import QueryPanel from "./QueryPanel.vue";
import QueryField from "./QueryField.vue";
import DateRangeField from "./DateRangeField.vue";
import AppChart from "./AppChart.vue";
import StatusBadge from "./StatusBadge.vue";
const props = defineProps<{ mode: "company" | "project" | "reports" }>();
const store = useWorkspace();
const router = useRouter();
const { draft, applied, run, reset } = useQuery({
  dates: [today().slice(0, 7) + "-01", today()] as DateRange,
  project: "",
  department: "",
  owner: "",
  status: "",
  posting: "all",
});
const viewId = ref("");
const title = computed(() =>
  props.mode === "company"
    ? "经营总览看板"
    : props.mode === "project"
      ? "项目看板"
      : "经营报表",
);
const projects = computed(() =>
  store.projects.filter(
    (p) =>
      !["草稿", "审批中", "已驳回"].includes(p.status) &&
      (!applied.value.project || p.id === applied.value.project) &&
      (!applied.value.owner || p.owner === applied.value.owner) &&
      (!applied.value.status || p.status === applied.value.status) &&
      (!applied.value.department ||
        store.people.some(
          (u) =>
            u.name === p.owner && u.department === applied.value.department,
        )),
  ),
);
const ids = computed(() => new Set(projects.value.map((p) => p.id)));
const events = computed(() =>
  store.state.financialEvents.filter(
    (e) =>
      ids.value.has(e.projectId) &&
      inDateRange(e.date, applied.value.dates) &&
      (applied.value.posting !== "posted" || e.posted),
  ),
);
const amount = (projectId: string, kind: "收入" | "成本") =>
  sumMoney(
    events.value
      .filter((e) => e.projectId === projectId && e.kind === kind)
      .map((e) => e.amount),
  );
const revenue = computed(() =>
  sumMoney(events.value.filter((e) => e.kind === "收入").map((e) => e.amount)),
);
const cost = computed(() =>
  sumMoney(events.value.filter((e) => e.kind === "成本").map((e) => e.amount)),
);
const profit = computed(() => subtractMoney(revenue.value, cost.value));
const cash = computed(() =>
  store.cash.filter(
    (c) =>
      ids.value.has(c.projectId) && inDateRange(c.date, applied.value.dates),
  ),
);
const cashIn = computed(() =>
  sumMoney(
    cash.value.filter((c) => c.direction === "收入").map((c) => c.amount),
  ),
);
const cashOut = computed(() =>
  sumMoney(
    cash.value.filter((c) => c.direction === "支出").map((c) => c.amount),
  ),
);
const rows = computed(() =>
  projects.value.map((p) => {
    const r = amount(p.id, "收入"),
      c = amount(p.id, "成本");
    return {
      ...p,
      periodRevenue: r,
      periodCost: c,
      profit: subtractMoney(r, c),
      margin: cents(r)
        ? (
            (Number(cents(subtractMoney(r, c))) / Number(cents(r))) *
            100
          ).toFixed(1)
        : "—",
      receipts: sumMoney(
        cash.value
          .filter((c) => c.projectId === p.id && c.direction === "收入")
          .map((c) => c.amount),
      ),
    };
  }),
);
const chart = computed(() => {
  const months = [
    ...new Set(events.value.map((e) => e.date.slice(0, 7))),
  ].sort();
  return {
    color: ["#3370ff", "#76c9bd"],
    tooltip: { trigger: "axis", valueFormatter: (v: number) => `${v}万元` },
    legend: {
      data: ["确认收入", "业务成本"],
      bottom: 0,
      textStyle: { color: "#7c8798", fontSize: 11 },
    },
    grid: { left: 55, right: 25, top: 30, bottom: 55 },
    xAxis: {
      type: "category",
      data: months,
      axisTick: { show: false },
      axisLine: { lineStyle: { color: "#edf0f5" } },
    },
    yAxis: {
      type: "value",
      name: "万元",
      splitLine: { lineStyle: { color: "#f0f2f5", type: "dashed" } },
    },
    series: ["收入", "成本"].map((kind, i) => ({
      name: i === 0 ? "确认收入" : "业务成本",
      type: "bar",
      barMaxWidth: 34,
      itemStyle: { borderRadius: [4, 4, 0, 0] },
      data: months.map(
        (m) =>
          Number(
            cents(
              sumMoney(
                events.value
                  .filter((e) => e.kind === kind && e.date.startsWith(m))
                  .map((e) => e.amount),
              ),
            ),
          ) / 1000000,
      ),
    })),
  };
});
const costChart = computed(() => {
  const categories = [
    ...new Set(
      events.value.filter((e) => e.kind === "成本").map((e) => e.category),
    ),
  ];
  return {
    color: ["#3370ff", "#7fa4ff", "#7dd0c3", "#b8c9e8"],
    tooltip: { trigger: "item", formatter: "{b}：{d}%" },
    legend: {
      bottom: 2,
      type: "scroll",
      textStyle: { fontSize: 11, color: "#7c8798" },
    },
    series: [
      {
        type: "pie",
        radius: ["45%", "70%"],
        label: { show: false },
        itemStyle: { borderColor: "#fff", borderWidth: 3 },
        data: categories.map((name) => ({
          name,
          value:
            Number(
              cents(
                sumMoney(
                  events.value
                    .filter((e) => e.kind === "成本" && e.category === name)
                    .map((e) => e.amount),
                ),
              ),
            ) / 100,
        })),
      },
    ],
  };
});
const savedViews = computed(() =>
  store.state.savedViews.filter(
    (v) => v.userId === store.currentUser.id && v.page === props.mode,
  ),
);
async function saveView() {
  try {
    const { value } = await ElMessageBox.prompt(
      "为当前查询条件命名",
      "保存视图",
      {
        inputValidator: (v: string) => !!v.trim() || "请输入名称",
        confirmButtonText: "保存",
        cancelButtonText: "取消",
      },
    );
    store.transact((s, u) => {
      s.savedViews.push({
        id: uid("view"),
        userId: u.id,
        page: props.mode,
        name: value.trim(),
        query: JSON.parse(JSON.stringify(applied.value)),
      });
    });
    ElMessage.success("查询视图已保存");
  } catch {}
}
function loadView() {
  const view = savedViews.value.find((v) => v.id === viewId.value);
  if (view) {
    Object.assign(draft.value, view.query);
    run();
  }
}
function exportRows() {
  downloadCsv(
    `${title.value}.csv`,
    [
      "项目编号",
      "项目名称",
      "期间确认收入",
      "期间业务成本",
      "期间经营毛利",
      "毛利率",
      "期间实际收款",
      "预算",
    ],
    rows.value.map((r) => [
      r.code,
      r.name,
      r.periodRevenue,
      r.periodCost,
      r.profit,
      r.margin,
      r.receipts,
      r.budget,
    ]),
  );
}
</script>
<template>
  <PageHeading :title="title" />
  <section class="card board-query">
    <QueryPanel @search="run" @reset="reset"
      ><template #actions
        ><el-button @click="saveView"><Bookmark :size="14" />保存视图</el-button
        ><el-button @click="exportRows"
          ><Download :size="14" />导出报告</el-button
        ></template
      ><QueryField label="业务期间" wide
        ><DateRangeField v-model="draft.dates" label="业务期间" /></QueryField
      ><QueryField label="项目"
        ><el-select
          v-model="draft.project"
          clearable
          filterable
          placeholder="全部授权项目"
          ><el-option
            v-for="p in store.projects"
            :key="p.id"
            :label="p.name"
            :value="p.id" /></el-select></QueryField
      ><QueryField label="部门"
        ><el-select v-model="draft.department" clearable placeholder="全部部门"
          ><el-option
            v-for="d in [...new Set(store.people.map((u) => u.department))]"
            :key="d"
            :label="d"
            :value="d" /></el-select></QueryField
      ><QueryField label="项目阶段"
        ><el-select v-model="draft.status" clearable placeholder="全部阶段"
          ><el-option
            v-for="s in ['进行中', '已暂停', '待结项', '已结项']"
            :key="s"
            :label="s"
            :value="s" /></el-select></QueryField
      ><QueryField label="数据口径"
        ><el-select v-model="draft.posting"
          ><el-option label="经营确认（含未过账）" value="all" /><el-option
            label="仅已过账来源"
            value="posted" /></el-select></QueryField
      ><QueryField v-if="savedViews.length" label="已保存视图"
        ><el-select
          v-model="viewId"
          placeholder="选择查询视图"
          @change="loadView"
          ><el-option
            v-for="v in savedViews"
            :key="v.id"
            :label="v.name"
            :value="v.id" /></el-select></QueryField
    ></QueryPanel>
  </section>
  <div class="metrics-grid">
    <MetricCard
      label="期间确认收入"
      :value="wan(revenue)"
      unit="万元"
      note="经营确认收入"
      ><TrendingUp /></MetricCard
    ><MetricCard
      label="期间业务成本"
      :value="wan(cost)"
      unit="万元"
      color="purple"
      :note="`${events.filter((e) => !e.posted).length}条来源尚未过账`"
      ><Wallet /></MetricCard
    ><MetricCard
      label="期间经营毛利"
      :value="wan(profit)"
      unit="万元"
      color="green"
      note="确认收入 − 业务成本"
      ><CircleDollarSign /></MetricCard
    ><MetricCard
      label="期间实际收款"
      :value="wan(cashIn)"
      unit="万元"
      color="orange"
      :note="`同期支出 ${money(cashOut)}`"
      ><Landmark
    /></MetricCard>
  </div>
  <div class="report-grid">
    <section class="card">
      <div class="card-header">
        <h3>收入与成本（月度）</h3>
        <span class="small muted">以业务发生日归集</span>
      </div>
      <AppChart :option="chart" height="285px" />
    </section>
    <section class="card">
      <div class="card-header"><h3>成本来源结构</h3></div>
      <AppChart :option="costChart" height="285px" />
    </section>
  </div>
  <section class="card">
    <div class="card-header">
      <h3>项目经营明细</h3>
      <span class="small muted"
        >人民币元 · {{ applied.dates?.join(" 至 ") || "全部期间" }}</span
      >
    </div>
    <BusinessTable
      :data="rows"
      style="margin-top: 18px"
      table-key="board.projects"
      ><el-table-column
        label="项目"
        min-width="210"
        column-key="col.01"
        :sort-value="(row: any) => row.name"
        ><template #default="{ row }"
          ><button
            class="text-link"
            @click="router.push(`/projects?detail=${row.id}`)"
          >
            {{ row.name }}</button
          ><small class="cell-subtitle">{{ row.code }}</small></template
        ></el-table-column
      ><el-table-column
        label="状态"
        width="100"
        column-key="col.02"
        :sort-value="(row: any) => row.status"
        ><template #default="{ row }"
          ><StatusBadge :status="row.status" /></template></el-table-column
      ><el-table-column
        label="确认收入"
        width="135"
        align="right"
        column-key="col.03"
        :sort-value="(row: any) => money(row.periodRevenue, false)"
        ><template #default="{ row }">{{
          money(row.periodRevenue, false)
        }}</template></el-table-column
      ><el-table-column
        label="业务成本"
        width="135"
        align="right"
        column-key="col.04"
        :sort-value="(row: any) => money(row.periodCost, false)"
        ><template #default="{ row }">{{
          money(row.periodCost, false)
        }}</template></el-table-column
      ><el-table-column
        label="经营毛利"
        width="135"
        align="right"
        column-key="col.05"
        :sort-value="(row: any) => money(row.profit, false)"
        ><template #default="{ row }">{{
          money(row.profit, false)
        }}</template></el-table-column
      ><el-table-column
        label="毛利率"
        width="90"
        align="right"
        column-key="col.06"
        :sort-value="
          (row: any) => (row.margin === '—' ? '—' : row.margin + '%')
        "
        ><template #default="{ row }">{{
          row.margin === "—" ? "—" : row.margin + "%"
        }}</template></el-table-column
      ><el-table-column
        label="实际收款"
        width="135"
        align="right"
        column-key="col.07"
        :sort-value="(row: any) => money(row.receipts, false)"
        ><template #default="{ row }">{{
          money(row.receipts, false)
        }}</template></el-table-column
      ><el-table-column
        label="操作"
        width="90"
        fixed="right"
        column-key="col.08"
        ><template #default="{ row }"
          ><el-button
            link
            type="primary"
            @click="router.push(`/projects?detail=${row.id}&tab=cost`)"
            >下钻成本</el-button
          ></template
        ></el-table-column
      ><template #summary>
        <span>共 {{ rows.length }} 个项目</span
        ><span>经营毛利不等同会计净利润或应纳税所得额</span>
      </template></BusinessTable
    >
  </section>
</template>
