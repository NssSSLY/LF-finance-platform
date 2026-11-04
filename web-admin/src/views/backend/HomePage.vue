<script setup lang="ts">
import { ref, onMounted, onActivated } from "vue";
import { useRouter } from "vue-router";
import {
  FolderKanban,
  Clock3,
  ClipboardList,
  Wallet,
  ChevronRight,
} from "@lucide/vue";
import { request } from "../../services/backend-api";
import MetricCard from "../../components/MetricCard.vue";
import PageHeading from "../../components/PageHeading.vue";
import StatusBadge from "../../components/StatusBadge.vue";
import EmptyState from "../../components/EmptyState.vue";
import { money } from "../../utils/money";
const router = useRouter(),
  summary = ref<any>({
    createdCount: 0,
    draftCount: 0,
    reviewCount: 0,
    budgetAmount: "0.00",
  }),
  tasks = ref<any[]>([]),
  total = ref(0),
  page = ref(1),
  size = ref(10),
  error = ref("");
async function load() {
  try {
    error.value = "";
    const [s, t] = await Promise.all([
      request("/api/projects/summary"),
      request(`/api/projects/tasks?page=${page.value}&pageSize=${size.value}`),
    ]);
    summary.value = s;
    tasks.value = t.items;
    total.value = t.total;
  } catch (e) {
    error.value = (e as Error).message;
  }
}
onMounted(load);
onActivated(load);
</script>
<template>
  <PageHeading title="我的工作台" /><el-alert
    v-if="error"
    :title="error"
    type="error"
    class="page-alert"
  />
  <div class="metrics-grid personal-metrics">
    <MetricCard label="我发起的项目" :value="summary.createdCount" unit="项"
      ><FolderKanban /></MetricCard
    ><MetricCard label="本人立项草稿" :value="summary.draftCount" unit="项"
      ><ClipboardList /></MetricCard
    ><MetricCard
      label="待我审核"
      :value="summary.reviewCount"
      unit="项"
      color="orange"
      ><Clock3 /></MetricCard
    ><MetricCard
      label="本人项目预算"
      :value="money(summary.budgetAmount, false)"
      unit="元"
      color="green"
      ><Wallet
    /></MetricCard>
  </div>
  <div class="workbench-grid">
    <section class="card workbench-module reminder-module">
      <div class="module-heading">
        <h2>
          <Clock3 :size="18" />待办提醒
          <span class="count-pill">{{ total }}</span>
        </h2>
      </div>
      <button
        v-for="t in tasks"
        :key="t.id"
        class="reminder-item"
        @click="router.push(`/projects?detail=${t.id}`)"
      >
        <span class="soft-icon blue"><ClipboardList :size="18" /></span
        ><span class="reminder-content"
          ><b>{{ t.name }}</b
          ><small>项目立项 · {{ t.code }}</small></span
        ><StatusBadge :status="t.status" /><ChevronRight :size="16" /></button
      ><EmptyState
        v-if="!tasks.length"
        title="当前没有待办"
        description="新的立项事项会显示在这里。"
      />
      <div class="module-pagination">
        <span>共 {{ total }} 项</span
        ><el-pagination
          v-model:current-page="page"
          v-model:page-size="size"
          :page-sizes="[10, 20, 50, 100]"
          :total="total"
          layout="sizes,prev,next"
          @current-change="load"
          @size-change="
            page = 1;
            load();
          "
        />
      </div>
    </section>
    <section class="card workbench-module shortcuts-module">
      <div class="module-heading"><h2>快捷入口</h2></div>
      <div class="shortcut-grid">
        <button class="shortcut-item" @click="router.push('/projects')">
          <span class="shortcut-icon"><FolderKanban :size="23" /></span
          ><strong>项目台账</strong><small>项目管理</small>
        </button>
      </div>
    </section>
  </div>
</template>
