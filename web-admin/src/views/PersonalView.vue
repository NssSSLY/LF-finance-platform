<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";
import {
  Clock3,
  ReceiptText,
  CircleCheck,
  Wallet,
  ArrowUpRight,
  ChevronRight,
  FolderKanban,
  FileText,
  Package,
  Landmark,
  Settings2,
  History,
  Star,
  ClipboardList,
} from "@lucide/vue";
import { useWorkspace } from "../stores/workspace";
import { useMenuUsage } from "../stores/menu-usage";
import { systemPages } from "../navigation/catalogue";
import { expensePayable } from "../services/business-domain";
import { money, sumMoney } from "../utils/money";
import MetricCard from "../components/MetricCard.vue";
import StatusBadge from "../components/StatusBadge.vue";
import EmptyState from "../components/EmptyState.vue";
import PageHeading from "../components/PageHeading.vue";
const store = useWorkspace(),
  usage = useMenuUsage(),
  router = useRouter();
const paid = computed(() =>
  store.personalExpenses.filter((e) => e.status === "已完成"),
);
const todoType = ref("全部");
const reminderPage = ref(1),
  reminderSize = ref(10);
const reminders = computed(() =>
  store.myTasks.filter(
    (t) => todoType.value === "全部" || t.type === todoType.value,
  ),
);
const reminderTypes = computed(() => [
  ...new Set(store.myTasks.map((t) => t.type)),
]);
watch(todoType, () => (reminderPage.value = 1));
watch(reminderSize, () => (reminderPage.value = 1));
const allowed = computed(() =>
  systemPages.filter(
    (p) => p.path !== "/" && (!p.permission || store.can(p.permission)),
  ),
);
const visits = computed(() => usage.visits[store.currentUser.id] || {});
const preferred = ["UI-031", "UI-015", "UI-073", "UI-034", "UI-059", "UI-009"];
const common = computed(() =>
  [...allowed.value]
    .sort(
      (a, b) =>
        (visits.value[b.path]?.count || 0) -
          (visits.value[a.path]?.count || 0) ||
        (preferred.indexOf(a.id) < 0 ? 99 : preferred.indexOf(a.id)) -
          (preferred.indexOf(b.id) < 0 ? 99 : preferred.indexOf(b.id)),
    )
    .slice(0, 6),
);
const recent = computed(() =>
  allowed.value
    .filter((p) => visits.value[p.path])
    .sort(
      (a, b) =>
        visits.value[b.path]!.lastVisited - visits.value[a.path]!.lastVisited,
    )
    .slice(0, 5),
);
const icons: Record<string, any> = {
  project: FolderKanban,
  expense: ReceiptText,
  inventory: Package,
  treasury: Wallet,
  accounting: Landmark,
  settings: Settings2,
};
function go(path: string) {
  usage.record(store.currentUser.id, path);
  router.push(path);
}
const activities = computed(() =>
  [
    ...store.personalExpenses.map((e) => ({
      id: e.id,
      title: e.title,
      type: "费用报销",
      code: e.code,
      status: e.status,
      date: e.submittedAt || e.createdAt || e.date,
      path: `/expenses?detail=${e.id}`,
    })),
    ...store.projects
      .filter((p) => p.creatorId === store.currentUser.id)
      .map((p) => ({
        id: p.id,
        title: p.name,
        type: "项目立项",
        code: p.code,
        status: p.status,
        date: p.updatedAt || p.createdAt || p.startDate,
        path: `/projects?detail=${p.id}`,
      })),
    ...store.stockOrders
      .filter((o) => o.creatorId === store.currentUser.id)
      .map((o) => ({
        id: o.id,
        title: `物料${o.type}申请`,
        type: "仓储申请",
        code: o.code,
        status: o.status,
        date: o.date,
        path: `/inventory?tab=orders&detail=${o.id}`,
      })),
  ].sort((a, b) => b.date.localeCompare(a.date)),
);
const activityPage = ref(1),
  activitySize = ref(10);
watch(activitySize, () => (activityPage.value = 1));
</script>
<template>
  <PageHeading title="我的工作台" />
  <div class="metrics-grid personal-metrics">
    <MetricCard
      label="待我处理"
      :value="store.myTasks.length"
      unit="项"
      note="本人待办与待提交单据"
      ><Clock3
    /></MetricCard>
    <MetricCard
      label="我发起的报销"
      :value="store.personalExpenses.length"
      unit="笔"
      note="仅统计本人申请"
      ><ReceiptText
    /></MetricCard>
    <MetricCard
      label="本人待支付"
      :value="
        money(
          sumMoney(
            store.personalExpenses
              .filter((e) => e.status === '待付款')
              .map(expensePayable),
          ),
          false,
        )
      "
      unit="元"
      color="orange"
      ><Wallet
    /></MetricCard>
    <MetricCard label="本人已完成" :value="paid.length" unit="笔" color="green"
      ><CircleCheck
    /></MetricCard>
  </div>
  <div class="workbench-grid">
    <section
      class="card workbench-module reminder-module"
      aria-label="待办提醒"
    >
      <div class="module-heading">
        <h2>
          <Clock3 :size="18" />待办提醒
          <span class="count-pill">{{ store.myTasks.length }}</span>
        </h2>
        <span class="muted small">需要我处理</span>
      </div>
      <div class="reminder-types">
        <button
          v-for="type in ['全部', ...reminderTypes]"
          :key="type"
          :class="{ active: todoType === type }"
          @click="todoType = type"
        >
          {{ type }}
        </button>
      </div>
      <div class="reminder-list">
        <button
          v-for="task in reminders.slice(
            (reminderPage - 1) * reminderSize,
            reminderPage * reminderSize,
          )"
          :key="task.id"
          class="reminder-item"
          @click="go(task.path)"
        >
          <span
            class="soft-icon"
            :class="task.status === '已退回' ? 'orange' : 'blue'"
            ><ClipboardList :size="19" /></span
          ><span class="reminder-content"
            ><b>{{ task.title }}</b
            ><small
              >{{ task.type }} · {{ task.node }} · {{ task.applicant
              }}<span>{{ task.date.slice(0, 10) }}</span></small
            ></span
          ><StatusBadge :status="task.status" /><ChevronRight :size="16" />
        </button>
        <EmptyState
          v-if="!reminders.length"
          title="当前没有待办"
          description="新的待处理事项会显示在这里。"
        />
      </div>
      <div class="module-pagination">
        <span>共 {{ reminders.length }} 项</span
        ><el-pagination
          v-model:current-page="reminderPage"
          v-model:page-size="reminderSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="reminders.length"
          :pager-count="5"
          layout="sizes,prev,next"
          small
        />
      </div>
    </section>
    <section
      class="card workbench-module shortcuts-module"
      aria-label="常用功能"
    >
      <div class="module-heading">
        <h2><Star :size="18" />常用功能</h2>
        <span class="muted small">按使用频率排序</span>
      </div>
      <div class="shortcut-grid">
        <button
          v-for="item in common"
          :key="item.path"
          class="shortcut-item"
          @click="go(item.path)"
        >
          <span class="shortcut-icon"
            ><component :is="icons[item.icon] || FileText" :size="22" /></span
          ><strong>{{ item.title }}</strong
          ><small>{{ item.parents[0]?.title }}</small>
        </button>
      </div>
    </section>
    <section
      class="card workbench-module activity-module"
      aria-label="我发起的"
    >
      <div class="module-heading">
        <h2><ReceiptText :size="18" />我发起的</h2>
        <span class="muted small">最近的业务进展</span>
      </div>
      <div class="activity-list">
        <button
          v-for="item in activities.slice(
            (activityPage - 1) * activitySize,
            activityPage * activitySize,
          )"
          :key="item.id"
          @click="go(item.path)"
        >
          <span class="activity-dot"></span
          ><span class="reminder-content"
            ><b>{{ item.title }}</b
            ><small
              >{{ item.type }} · {{ item.code
              }}<span>{{ item.date.slice(0, 10) }}</span></small
            ></span
          ><StatusBadge :status="item.status" /><ArrowUpRight
            :size="15"
          /></button
        ><EmptyState
          v-if="!activities.length"
          title="暂无发起记录"
          description="从常用功能进入业务页面后可新建单据。"
        />
      </div>
      <div class="module-pagination">
        <span>共 {{ activities.length }} 项</span
        ><el-pagination
          v-model:current-page="activityPage"
          v-model:page-size="activitySize"
          :page-sizes="[10, 20, 50, 100]"
          :total="activities.length"
          :pager-count="5"
          layout="sizes,prev,next"
          small
        />
      </div>
    </section>
    <section class="card workbench-module recent-module" aria-label="最近访问">
      <div class="module-heading">
        <h2><History :size="18" />最近访问</h2>
      </div>
      <div class="recent-menu-list">
        <button v-for="item in recent" :key="item.path" @click="go(item.path)">
          <span class="soft-icon blue"
            ><component :is="icons[item.icon] || FileText" :size="17" /></span
          ><span
            ><b>{{ item.title }}</b
            ><small>{{
              item.parents.map((p) => p.title).join(" / ")
            }}</small></span
          ><ChevronRight :size="15" /></button
        ><EmptyState
          v-if="!recent.length"
          title="暂无访问记录"
          description="打开业务菜单后会记录在这里。"
        />
      </div>
    </section>
  </div>
</template>
