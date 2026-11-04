<script setup lang="ts">
import { computed, ref, watch, onDeactivated } from "vue";
import { useRoute } from "vue-router";
import { ElMessage, ElMessageBox } from "element-plus";
import { Plus } from "@lucide/vue";
import { request, send } from "../../services/backend-api";
import { useBackendSession } from "../../stores/backend-session";
import { useWorkspace } from "../../stores/workspace";
import { useQuery, type DateRange, copy } from "../../composables/query";
import { money, subtractMoney, today } from "../../utils/money";
import type { Project } from "../../types";
import PageHeading from "../../components/PageHeading.vue";
import QueryPanel from "../../components/QueryPanel.vue";
import QueryField from "../../components/QueryField.vue";
import DateRangeField from "../../components/DateRangeField.vue";
import BusinessTable from "../../components/BusinessTable.vue";
import StatusBadge from "../../components/StatusBadge.vue";
interface ServerProject extends Project {
  revision: number;
  ownerId: string;
  submittedBy?: string;
  materialCost: string;
}
const session = useBackendSession(),
  store = useWorkspace(),
  route = useRoute();
const { draft, applied, run, reset } = useQuery({
  keyword: "",
  ownerId: "",
  status: "",
  category: "",
  dates: null as DateRange,
});
const rows = ref<ServerProject[]>([]),
  total = ref(0),
  loading = ref(false);
let sequence = 0;
const queryVersion = ref(0);
function search() {
  run();
  queryVersion.value++;
}
function clear() {
  reset();
  queryVersion.value++;
}
const criteria = computed(() =>
  JSON.stringify([applied.value, store.entity, queryVersion.value]),
);
const queryState = ref({
  page: 1,
  pageSize: 10,
  sortKey: undefined as string | undefined,
  sortOrder: "desc",
});
const sortFields: Record<string, string> = {
  "col.01": "name",
  "col.02": "owner",
  "col.03": "startDate",
  "col.04": "budget",
  "col.06": "estimatedProfit",
  "col.07": "status",
};
async function load(q: any = queryState.value) {
  queryState.value = q;
  const ticket = ++sequence;
  loading.value = true;
  try {
    const f = applied.value;
    const params = new URLSearchParams({
      page: String(q.page),
      pageSize: String(q.pageSize),
      sortField: sortFields[q.sortKey] || "updatedAt",
      sortOrder: q.sortKey ? q.sortOrder : "desc",
    });
    for (const key of ["keyword", "ownerId", "status", "category"] as const)
      if (f[key]) params.set(key, f[key]);
    if (store.entity !== "all") params.set("entityId", store.entity);
    if (f.dates) {
      params.set("from", f.dates[0]);
      params.set("to", f.dates[1]);
    }
    const data = await request(`/api/projects?${params}`);
    if (ticket === sequence) {
      rows.value = data.items;
      total.value = data.total;
    }
  } catch (e) {
    ElMessage.error((e as Error).message);
  } finally {
    if (ticket === sequence) loading.value = false;
  }
}
const formOpen = ref(false),
  detailOpen = ref(false),
  form = ref<any>({}),
  selected = ref<ServerProject>(),
  saving = ref(false),
  creationKey = ref("");
const people = computed(() => session.metadata.people);
const canEdit = (p: ServerProject) =>
  store.can("project.write") &&
  (session.user?.allProjects || p.creatorId === session.user?.id);
const canReview = (p: ServerProject) =>
  store.can("project.approve") &&
  p.creatorId !== session.user?.id &&
  p.submittedBy !== session.user?.id;
const canManage = (p: ServerProject) =>
  store.can("project.write") &&
  (session.user?.allProjects ||
    p.creatorId === session.user?.id ||
    p.ownerId === session.user?.id);
function create() {
  creationKey.value = crypto.randomUUID();
  form.value = {
    code: "",
    name: "",
    entityId:
      store.entity === "all" ? session.user!.entityIds[0] : store.entity,
    ownerId: session.user!.id,
    customer: "",
    category: session.metadata.projectTypes[0],
    description: "",
    startDate: today(),
    endDate: today(),
    budget: "0.00",
    estimatedRevenue: "0.00",
    estimatedCost: "0.00",
    members: [session.user!.id],
  };
  formOpen.value = true;
}
function edit(row: ServerProject) {
  form.value = copy(row);
  formOpen.value = true;
}
function command() {
  const f = form.value;
  return {
    code: f.code,
    name: f.name,
    entityId: f.entityId,
    ownerId: f.ownerId,
    customer: f.customer,
    category: f.category,
    description: f.description,
    startDate: f.startDate,
    endDate: f.endDate,
    budget: f.budget,
    estimatedRevenue: f.estimatedRevenue,
    estimatedCost: f.estimatedCost,
    members: f.members || [],
    expectedRevision: f.id ? f.revision : undefined,
  };
}
async function save(submit = false) {
  saving.value = true;
  try {
    const existing = form.value.id;
    let p: ServerProject = existing
      ? await send(`/api/projects/${existing}`, "PUT", command())
      : await send("/api/projects", "POST", command(), {
          "Idempotency-Key": creationKey.value,
        });
    form.value = copy(p);
    if (submit)
      p = await send(`/api/projects/${p.id}/actions`, "POST", {
        action: "submit",
        expectedRevision: p.revision,
      });
    formOpen.value = false;
    ElMessage.success(submit ? "立项已送审" : "项目草稿已保存");
    await load();
  } catch (e) {
    ElMessage.error((e as Error).message);
  } finally {
    saving.value = false;
  }
}
async function show(id: string) {
  try {
    selected.value = await request(`/api/projects/${id}`);
    detailOpen.value = true;
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}
async function action(row: ServerProject, type: string) {
  try {
    let note = "";
    if (["approve", "reject"].includes(type)) {
      const result = await ElMessageBox.prompt("请填写审核意见", "立项审核", {
        inputValidator: (v) => v.trim().length >= 2 || "请填写至少2个字符",
      });
      note = result.value;
    } else await ElMessageBox.confirm("确认执行当前操作？", "项目状态变更");
    const p = await send(`/api/projects/${row.id}/actions`, "POST", {
      action: type,
      expectedRevision: row.revision,
      note,
    });
    if (selected.value?.id === p.id) selected.value = p;
    await load();
    ElMessage.success("项目状态已更新");
  } catch (e) {
    if (e instanceof Error) ElMessage.error(e.message);
  }
}
watch(
  () => route.query,
  () => {
    if (route.path !== "/projects") return;
    if (route.query.new && store.can("project.write")) create();
    if (route.query.detail) show(String(route.query.detail));
  },
  { immediate: true },
);
onDeactivated(() => {
  formOpen.value = false;
  detailOpen.value = false;
});
</script>
<template>
  <PageHeading title="项目管理" />
  <section v-loading="loading" class="card">
    <QueryPanel @search="search" @reset="clear"
      ><QueryField label="项目 / 编号"
        ><el-input
          v-model="draft.keyword"
          placeholder="项目名称、编号"
          clearable /></QueryField
      ><QueryField label="负责人"
        ><el-select v-model="draft.ownerId" clearable placeholder="全部负责人"
          ><el-option
            v-for="p in people"
            :key="p.id"
            :value="p.id"
            :label="p.name" /></el-select></QueryField
      ><QueryField label="项目阶段"
        ><el-select v-model="draft.status" clearable placeholder="全部阶段"
          ><el-option
            v-for="s in ['草稿', '审批中', '已驳回', '进行中', '已暂停']"
            :key="s"
            :value="s"
            :label="s" /></el-select></QueryField
      ><QueryField label="项目类型"
        ><el-select v-model="draft.category" clearable placeholder="全部类型"
          ><el-option
            v-for="c in session.metadata.projectTypes"
            :key="c"
            :label="c"
            :value="c" /></el-select></QueryField
      ><QueryField label="项目起止日期" wide
        ><DateRangeField v-model="draft.dates" /></QueryField
      ><template #actions
        ><el-button
          v-if="store.can('project.write')"
          type="primary"
          @click="create"
          ><Plus :size="14" />新建立项</el-button
        ></template
      ></QueryPanel
    >
    <BusinessTable
      :data="rows"
      :total="total"
      remote
      :query-key="criteria"
      table-key="projects.list"
      row-key="id"
      fill
      @query="load"
    >
      <el-table-column
        column-key="col.01"
        prop="name"
        label="项目 / 客户"
        width="240"
        ><template #default="{ row }"
          ><button class="text-link cell-title" @click="show(row.id)">
            {{ row.name }}</button
          ><small class="cell-subtitle"
            >{{ row.code }} · {{ row.customer }}</small
          ></template
        ></el-table-column
      >
      <el-table-column
        column-key="col.02"
        prop="owner"
        label="负责人"
        width="90"
      /><el-table-column
        column-key="col.03"
        prop="startDate"
        label="项目周期"
        width="188"
        ><template #default="{ row }"
          >{{ row.startDate
          }}<small class="cell-subtitle">至 {{ row.endDate }}</small></template
        ></el-table-column
      >
      <el-table-column
        column-key="col.04"
        prop="budget"
        label="预算（元）"
        width="135"
        align="right"
        ><template #default="{ row }">{{
          money(row.budget, false)
        }}</template></el-table-column
      ><el-table-column
        column-key="col.05"
        label="合同额（元）"
        width="135"
        align="right"
        ><template #default>—</template></el-table-column
      >
      <el-table-column
        column-key="col.06"
        :sort-value="
          (row: any) => subtractMoney(row.estimatedRevenue, row.estimatedCost)
        "
        label="预计毛利（元）"
        width="140"
        align="right"
        ><template #default="{ row }">{{
          money(subtractMoney(row.estimatedRevenue, row.estimatedCost), false)
        }}</template></el-table-column
      ><el-table-column
        column-key="col.07"
        prop="status"
        label="阶段"
        width="110"
        ><template #default="{ row }"
          ><StatusBadge :status="row.status" /></template></el-table-column
      ><el-table-column column-key="col.08" label="风险" width="90"
        ><template #default>—</template></el-table-column
      >
      <el-table-column
        column-key="col.09"
        label="操作"
        width="190"
        fixed="right"
        ><template #default="{ row }"
          ><div class="row-actions">
            <el-button link type="primary" @click="show(row.id)">详情</el-button
            ><template
              v-if="canEdit(row) && ['草稿', '已驳回'].includes(row.status)"
              ><el-button link type="primary" @click="edit(row)">编辑</el-button
              ><el-button link type="primary" @click="action(row, 'submit')"
                >送审</el-button
              ></template
            ><el-button
              v-if="canReview(row) && row.status === '审批中'"
              link
              type="primary"
              @click="show(row.id)"
              >审核</el-button
            >
          </div></template
        ></el-table-column
      ><template #summary>共 {{ total }} 个项目</template></BusinessTable
    >
  </section>
  <el-dialog
    v-model="formOpen"
    :title="form.id ? '编辑项目' : '新建立项'"
    width="850px"
    :close-on-click-modal="false"
    ><el-form label-position="top" class="form-grid"
      ><el-form-item label="项目名称" class="full"
        ><el-input
          v-model="form.name"
          maxlength="160"
          aria-label="项目名称" /></el-form-item
      ><el-form-item label="项目编号"
        ><el-input
          v-model="form.code"
          maxlength="80"
          placeholder="保存时自动生成" /></el-form-item
      ><el-form-item label="法人主体"
        ><el-select v-model="form.entityId" :disabled="!!form.id"
          ><el-option
            v-for="e in session.metadata.entities"
            :key="e.id"
            :label="e.name"
            :value="e.id" /></el-select></el-form-item
      ><el-form-item label="客户"
        ><el-input
          v-model="form.customer"
          aria-label="客户"
          maxlength="160" /></el-form-item
      ><el-form-item label="负责人"
        ><el-select v-model="form.ownerId"
          ><el-option
            v-for="p in people"
            :key="p.id"
            :label="p.name"
            :value="p.id" /></el-select></el-form-item
      ><el-form-item label="项目类型"
        ><el-select v-model="form.category"
          ><el-option
            v-for="c in session.metadata.projectTypes"
            :key="c"
            :label="c"
            :value="c" /></el-select></el-form-item
      ><el-form-item label="立项预算（元）"
        ><el-input
          v-model="form.budget"
          inputmode="decimal"
          aria-label="立项预算" /></el-form-item
      ><el-form-item label="预计收入（元）"
        ><el-input
          v-model="form.estimatedRevenue"
          inputmode="decimal" /></el-form-item
      ><el-form-item label="预计成本（元）"
        ><el-input
          v-model="form.estimatedCost"
          inputmode="decimal" /></el-form-item
      ><el-form-item label="开始日期"
        ><el-date-picker
          v-model="form.startDate"
          value-format="YYYY-MM-DD"
          aria-label="开始日期" /></el-form-item
      ><el-form-item label="结束日期"
        ><el-date-picker
          v-model="form.endDate"
          value-format="YYYY-MM-DD"
          aria-label="结束日期" /></el-form-item
      ><el-form-item label="项目成员" class="full"
        ><el-select v-model="form.members" multiple
          ><el-option
            v-for="p in people"
            :key="p.id"
            :label="p.name"
            :value="p.id" /></el-select></el-form-item
      ><el-form-item label="项目说明" class="full"
        ><el-input
          v-model="form.description"
          type="textarea"
          :rows="3"
          maxlength="3000" /></el-form-item></el-form
    ><template #footer
      ><el-button @click="formOpen = false">取消</el-button
      ><el-button :loading="saving" @click="save(false)">保存草稿</el-button
      ><el-button type="primary" :loading="saving" @click="save(true)"
        >保存并送审</el-button
      ></template
    ></el-dialog
  >
  <el-drawer v-model="detailOpen" title="项目详情" size="720px"
    ><template v-if="selected"
      ><h2>{{ selected.name }}</h2>
      <p class="drawer-meta">
        {{ selected.code }} · <StatusBadge :status="selected.status" />
      </p>
      <el-descriptions :column="2" border
        ><el-descriptions-item label="客户">{{
          selected.customer
        }}</el-descriptions-item
        ><el-descriptions-item label="负责人">{{
          selected.owner
        }}</el-descriptions-item
        ><el-descriptions-item label="预算">{{
          money(selected.budget)
        }}</el-descriptions-item
        ><el-descriptions-item label="物料净耗用成本">{{
          money(selected.materialCost)
        }}</el-descriptions-item
        ><el-descriptions-item label="项目类型">{{
          selected.category
        }}</el-descriptions-item
        ><el-descriptions-item label="开始日期">{{
          selected.startDate
        }}</el-descriptions-item
        ><el-descriptions-item label="结束日期">{{
          selected.endDate
        }}</el-descriptions-item
        ><el-descriptions-item label="审核意见" :span="2">{{
          selected.reviewNote || "—"
        }}</el-descriptions-item
        ><el-descriptions-item label="项目说明" :span="2">{{
          selected.description || "—"
        }}</el-descriptions-item></el-descriptions
      ></template
    ><template #footer
      ><el-button @click="detailOpen = false">关闭</el-button
      ><template v-if="selected"
        ><el-button
          v-if="
            store.can('project.write') &&
            selected.status === '审批中' &&
            selected.creatorId === session.user?.id
          "
          @click="action(selected, 'withdraw')"
          >撤回</el-button
        ><template v-if="canReview(selected) && selected.status === '审批中'"
          ><el-button @click="action(selected, 'reject')">退回</el-button
          ><el-button type="primary" @click="action(selected, 'approve')"
            >通过立项</el-button
          ></template
        ><el-button
          v-if="canManage(selected) && selected.status === '进行中'"
          @click="action(selected, 'pause')"
          >暂停项目</el-button
        ><el-button
          v-if="canManage(selected) && selected.status === '已暂停'"
          @click="action(selected, 'resume')"
          >恢复项目</el-button
        ></template
      ></template
    ></el-drawer
  >
</template>
