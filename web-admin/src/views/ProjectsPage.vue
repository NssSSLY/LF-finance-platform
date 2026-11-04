<script setup lang="ts">
import BusinessTable from "../components/BusinessTable.vue";
import { onDeactivated } from "vue";
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ElMessage, ElMessageBox } from "element-plus";
import { Plus, Copy, Download, FolderKanban } from "@lucide/vue";
import type { Project } from "../types";
import { entities, fullProjectStatuses } from "../models/business";
import { useWorkspace } from "../stores/workspace";
import {
  useQuery,
  overlapsPeriod,
  inDateRange,
  type DateRange,
  copy,
} from "../composables/query";
import { money, subtractMoney, downloadCsv, uid, today } from "../utils/money";
import PageHeading from "../components/PageHeading.vue";
import QueryPanel from "../components/QueryPanel.vue";
import QueryField from "../components/QueryField.vue";
import DateRangeField from "../components/DateRangeField.vue";
import ImportActions from "../components/ImportActions.vue";
import StatusBadge from "../components/StatusBadge.vue";
import FileAttachments from "../components/FileAttachments.vue";
import EmptyState from "../components/EmptyState.vue";
const store = useWorkspace();
const route = useRoute();
const router = useRouter();
const { draft, applied, run, reset } = useQuery({
  keyword: "",
  customer: "",
  owner: "",
  category: "",
  status: "",
  dates: null as DateRange,
});
const page = ref(1);
const rows = computed(() =>
  store.projects.filter(
    (p) =>
      `${p.name}${p.code}`.includes(applied.value.keyword) &&
      (!applied.value.customer || p.customer === applied.value.customer) &&
      (!applied.value.owner || p.owner === applied.value.owner) &&
      (!applied.value.category || p.category === applied.value.category) &&
      (!applied.value.status || p.status === applied.value.status) &&
      overlapsPeriod(p.startDate, p.endDate, applied.value.dates),
  ),
);
watch(applied, () => (page.value = 1));
watch(
  () => store.entity,
  () => {
    page.value = 1;
  },
);
const detail = ref(false);
const selectedId = ref("");
const selected = computed(() =>
  store.projects.find((p) => p.id === selectedId.value),
);
const detailTab = ref("overview");
const detailDates = ref<DateRange>(null);
const detailAppliedDates = ref<DateRange>(null);
const formOpen = ref(false);
const editing = ref(false);
const form = ref<Project>();
const types = computed(() =>
  store.dictionaryOptions("项目类型").map((d) => d.name),
);
function openForm(p?: Project, duplicate = false) {
  if (!store.can("project.write")) return;
  editing.value = !!p && !duplicate;
  form.value = p
    ? copy(p)
    : {
        id: uid("project"),
        code: `PRJ-${today().replaceAll("-", "")}-${store.state.projects.length + 1}`,
        name: "",
        customer: "",
        owner: store.currentUser.name,
        entityId:
          store.entity === "all"
            ? store.currentUser.entityIds[0]!
            : store.entity,
        status: "草稿",
        budget: "",
        estimatedRevenue: "0.00",
        estimatedCost: "0.00",
        revenue: "0.00",
        cost: "0.00",
        progress: 0,
        startDate: today(),
        endDate: today(),
        category: types.value[0] || "",
        description: "",
        color: "blue",
        members: [store.currentUser.id],
        attachments: [],
      };
  if (duplicate && form.value) {
    Object.assign(form.value, {
      id: uid("project"),
      code: `PRJ-${today().replaceAll("-", "")}-${store.state.projects.length + 1}`,
      name: form.value.name + "（副本）",
      status: "草稿",
      revenue: "0.00",
      cost: "0.00",
      progress: 0,
      creatorId: store.currentUser.id,
      attachments: [],
      approvedAt: undefined,
    });
  }
  form.value.attachments ??= [];
  formOpen.value = true;
}
function show(id: string) {
  if (!store.projects.some((p) => p.id === id)) return;
  selectedId.value = id;
  detailTab.value = String(route.query.tab || "overview");
  detail.value = true;
}
watch(
  () => route.query,
  (q) => {
    if (route.path !== "/projects") return;
    if (q.new) openForm();
    if (q.detail) show(String(q.detail));
  },
  { immediate: true },
);
function save(submit = false) {
  if (!form.value) return;
  try {
    store.saveProject(copy(form.value), submit);
    formOpen.value = false;
    ElMessage.success(submit ? "立项已送审" : "项目资料已保存");
    if (route.query.new) router.replace("/projects");
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}
async function action(
  p: Project,
  type: "submit" | "withdraw" | "approve" | "reject" | "pause" | "resume",
) {
  try {
    let note = "";
    if (["approve", "reject"].includes(type)) {
      const r = await ElMessageBox.prompt("填写审核意见", "立项审核", {
        inputValidator: (v: string) =>
          v.trim().length >= 2 || "请至少填写2个字符",
        confirmButtonText: "确认",
        cancelButtonText: "取消",
      });
      note = r.value;
    } else
      await ElMessageBox.confirm("确认变更当前项目状态？", "操作确认", {
        confirmButtonText: "确认",
        cancelButtonText: "取消",
      });
    store.projectAction(p.id, type, note);
    ElMessage.success("项目状态已更新");
  } catch (e) {
    if (e instanceof Error) ElMessage.error(e.message);
  }
}
function exportRows() {
  downloadCsv(
    "项目台账.csv",
    [
      "项目编号",
      "项目名称",
      "客户",
      "负责人",
      "阶段",
      "开始日期",
      "结束日期",
      "预算",
      "收入估计",
      "成本估计",
      "预计毛利",
      "风险",
    ],
    rows.value.map((p) => [
      p.code,
      p.name,
      p.customer,
      p.owner,
      p.status,
      p.startDate,
      p.endDate,
      p.budget,
      p.estimatedRevenue,
      p.estimatedCost,
      subtractMoney(p.estimatedRevenue || "0", p.estimatedCost || "0"),
      p.risk || "正常",
    ]),
  );
}
const events = computed(() =>
  store.state.financialEvents.filter(
    (e) =>
      e.projectId === selectedId.value &&
      inDateRange(e.date, detailAppliedDates.value),
  ),
);
onDeactivated(() => {
  formOpen.value = false;
  detail.value = false;
});
</script>
<template>
  <PageHeading title="项目管理" />
  <section class="card">
    <QueryPanel @search="run" @reset="reset"
      ><template #actions
        ><ImportActions kind="projects" /><el-button @click="exportRows"
          ><Download :size="14" />导出</el-button
        ><el-button
          v-if="store.can('project.write')"
          type="primary"
          @click="openForm()"
          ><Plus :size="15" />新建立项</el-button
        ></template
      ><QueryField label="项目 / 编号"
        ><el-input
          v-model="draft.keyword"
          clearable
          placeholder="项目名称、编号"
          aria-label="搜索项目" /></QueryField
      ><QueryField label="客户"
        ><el-select
          v-model="draft.customer"
          clearable
          filterable
          placeholder="全部客户"
          ><el-option
            v-for="v in [...new Set(store.projects.map((p) => p.customer))]"
            :key="v"
            :label="v"
            :value="v" /></el-select></QueryField
      ><QueryField label="负责人"
        ><el-select v-model="draft.owner" clearable placeholder="全部负责人"
          ><el-option
            v-for="v in [...new Set(store.projects.map((p) => p.owner))]"
            :key="v"
            :value="v"
            :label="v" /></el-select></QueryField
      ><QueryField label="项目类型"
        ><el-select v-model="draft.category" clearable placeholder="全部类型"
          ><el-option
            v-for="v in [...new Set(store.projects.map((p) => p.category))]"
            :key="v"
            :value="v"
            :label="v" /></el-select></QueryField
      ><QueryField label="项目阶段"
        ><el-select v-model="draft.status" clearable placeholder="全部阶段"
          ><el-option
            v-for="v in fullProjectStatuses"
            :key="v"
            :value="v"
            :label="v" /></el-select></QueryField
      ><QueryField label="项目起止日期" wide
        ><DateRangeField
          v-model="draft.dates"
          label="项目起止日期" /></QueryField></QueryPanel
    ><BusinessTable :data="rows" fill table-key="projects.list"
      ><el-table-column
        label="项目 / 客户"
        min-width="240"
        column-key="col.01"
        :sort-value="(row: any) => row.name"
        ><template #default="{ row }"
          ><div class="cell-main">
            <span class="soft-icon" :class="row.color"
              ><FolderKanban :size="17"
            /></span>
            <div>
              <button class="text-link cell-title" @click="show(row.id)">
                {{ row.name }}</button
              ><small class="cell-subtitle"
                >{{ row.code }} · {{ row.customer }}</small
              >
            </div>
          </div></template
        ></el-table-column
      ><el-table-column
        prop="owner"
        label="负责人"
        width="90"
        column-key="col.02"
      /><el-table-column
        label="项目周期"
        width="188"
        column-key="col.03"
        :sort-value="(row: any) => row.startDate"
        ><template #default="{ row }"
          >{{ row.startDate
          }}<small class="cell-subtitle">至 {{ row.endDate }}</small></template
        ></el-table-column
      ><el-table-column
        label="预算（元）"
        width="135"
        align="right"
        column-key="col.04"
        :sort-value="(row: any) => money(row.budget, false)"
        ><template #default="{ row }"
          >{{ money(row.budget, false)
          }}<small
            v-if="['草稿', '审批中', '已驳回'].includes(row.status)"
            class="cell-subtitle"
            >未生效</small
          ></template
        ></el-table-column
      ><el-table-column
        label="合同额（元）"
        width="135"
        align="right"
        column-key="col.05"
        :sort-value="(row: any) => money(row.contractAmount || '0', false)"
        ><template #default="{ row }">{{
          money(row.contractAmount || "0", false)
        }}</template></el-table-column
      ><el-table-column
        label="预计毛利（元）"
        width="140"
        align="right"
        column-key="col.06"
        :sort-value="
          (row: any) =>
            money(
              subtractMoney(
                row.estimatedRevenue || '0',
                row.estimatedCost || '0',
              ),
              false,
            )
        "
        ><template #default="{ row }">{{
          money(
            subtractMoney(
              row.estimatedRevenue || "0",
              row.estimatedCost || "0",
            ),
            false,
          )
        }}</template></el-table-column
      ><el-table-column
        label="阶段"
        width="110"
        column-key="col.07"
        :sort-value="(row: any) => row.status"
        ><template #default="{ row }"
          ><StatusBadge :status="row.status" /></template></el-table-column
      ><el-table-column
        label="风险"
        width="90"
        column-key="col.08"
        :sort-value="(row: any) => row.risk || '正常'"
        ><template #default="{ row }">{{
          row.risk || "正常"
        }}</template></el-table-column
      ><el-table-column
        label="操作"
        width="190"
        fixed="right"
        column-key="col.09"
        ><template #default="{ row }"
          ><div class="row-actions">
            <el-button link type="primary" @click="show(row.id)">详情</el-button
            ><el-button
              v-if="store.can('project.write')"
              link
              type="primary"
              @click="openForm(row)"
              >编辑</el-button
            ><el-button
              v-if="
                store.can('project.write') &&
                ['草稿', '已驳回'].includes(row.status)
              "
              link
              type="primary"
              @click="action(row, 'submit')"
              >送审</el-button
            ><el-button
              v-if="
                store.can('project.write') &&
                row.status === '审批中' &&
                row.creatorId === store.currentUser.id
              "
              link
              @click="action(row, 'withdraw')"
              >撤回</el-button
            ><el-button
              v-if="
                store.can('project.approve') &&
                row.status === '审批中' &&
                row.creatorId !== store.currentUser.id
              "
              link
              type="primary"
              @click="show(row.id)"
              >审核</el-button
            >
          </div></template
        ></el-table-column
      ><template #empty><EmptyState /></template
      ><template #summary>
        <span>共 {{ rows.length }} 个项目</span>
      </template></BusinessTable
    >
  </section>
  <el-dialog
    v-model="formOpen"
    :title="editing ? '编辑项目资料' : '新建立项'"
    width="760px"
    ><el-form v-if="form" label-position="top"
      ><div class="form-grid">
        <el-form-item label="项目编号 *"
          ><el-input v-model="form.code" :disabled="editing" /></el-form-item
        ><el-form-item label="法人主体 *"
          ><el-select v-model="form.entityId" :disabled="editing"
            ><el-option
              v-for="e in store.allowedEntities"
              :key="e.id"
              :label="e.name"
              :value="e.id" /></el-select></el-form-item
        ><el-form-item label="项目名称 *" class="full"
          ><el-input
            v-model="form.name"
            placeholder="请输入项目名称"
            maxlength="60" /></el-form-item
        ><el-form-item label="客户名称 *" class="full"
          ><el-input
            v-model="form.customer"
            placeholder="请输入客户企业名称"
            maxlength="80" /></el-form-item
        ><el-form-item label="项目负责人 *"
          ><el-select v-model="form.owner" filterable
            ><el-option
              v-for="u in store.people.filter((u) =>
                u.entityIds.includes(form!.entityId),
              )"
              :key="u.id"
              :label="u.name"
              :value="u.name" /></el-select></el-form-item
        ><el-form-item label="项目类型 *"
          ><el-select
            v-model="form.category"
            :disabled="editing && !['草稿', '已驳回'].includes(form.status)"
            ><el-option
              v-for="v in [...new Set([...types, form.category])].filter(
                Boolean,
              )"
              :key="v"
              :label="v"
              :value="v" /></el-select></el-form-item
        ><el-form-item label="预计开始日期 *"
          ><el-date-picker
            v-model="form.startDate"
            value-format="YYYY-MM-DD"
            :disabled="
              editing && !['草稿', '已驳回'].includes(form.status)
            " /></el-form-item
        ><el-form-item label="预计结束日期 *"
          ><el-date-picker
            v-model="form.endDate"
            value-format="YYYY-MM-DD" /></el-form-item
        ><el-form-item label="预算申请（元）*"
          ><el-input
            v-model="form.budget"
            inputmode="decimal"
            placeholder="0.00"
            :disabled="
              editing && !['草稿', '已驳回'].includes(form.status)
            " /></el-form-item
        ><el-form-item label="收入估计（元）"
          ><el-input
            v-model="form.estimatedRevenue"
            inputmode="decimal"
            :disabled="
              editing && !['草稿', '已驳回'].includes(form.status)
            " /></el-form-item
        ><el-form-item label="成本估计（元）"
          ><el-input
            v-model="form.estimatedCost"
            inputmode="decimal"
            :disabled="
              editing && !['草稿', '已驳回'].includes(form.status)
            " /></el-form-item
        ><el-form-item label="协作成员"
          ><el-select v-model="form.members" multiple filterable
            ><el-option
              v-for="u in store.people"
              :key="u.id"
              :value="u.id"
              :label="u.name" /></el-select></el-form-item
        ><el-form-item label="项目说明" class="full"
          ><el-input
            v-model="form.description"
            type="textarea"
            :rows="3"
            maxlength="1000" /></el-form-item
        ><el-form-item label="立项附件" class="full"
          ><FileAttachments v-model="form.attachments!"
        /></el-form-item></div></el-form
    ><template #footer
      ><el-button @click="formOpen = false">取消</el-button
      ><el-button @click="save(false)">{{
        editing ? "保存资料" : "保存草稿"
      }}</el-button
      ><el-button
        v-if="!editing || (form && ['草稿', '已驳回'].includes(form.status))"
        type="primary"
        @click="save(true)"
        >保存并送审</el-button
      ></template
    ></el-dialog
  >
  <el-drawer v-model="detail" title="项目详情" size="760px"
    ><template v-if="selected"
      ><div class="drawer-heading">
        <span class="soft-icon large" :class="selected.color"
          ><FolderKanban :size="25"
        /></span>
        <div>
          <h2>{{ selected.name }}</h2>
          <div class="drawer-meta">
            {{ selected.code }}<StatusBadge :status="selected.status" />
          </div>
        </div>
      </div>
      <el-tabs v-model="detailTab"
        ><el-tab-pane label="项目概况" name="overview"
          ><dl class="detail-list">
            <dt>客户</dt>
            <dd>{{ selected.customer }}</dd>
            <dt>法人主体</dt>
            <dd>
              {{ entities.find((e) => e.id === selected!.entityId)?.name }}
            </dd>
            <dt>负责人</dt>
            <dd>{{ selected.owner }}</dd>
            <dt>协作成员</dt>
            <dd>
              {{ selected.members?.map(store.userName).join("、") || "—" }}
            </dd>
            <dt>项目类型</dt>
            <dd>{{ selected.category }}</dd>
            <dt>计划周期</dt>
            <dd>{{ selected.startDate }} 至 {{ selected.endDate }}</dd>
            <dt>申请预算</dt>
            <dd>
              {{ money(selected.budget) }}
              {{ selected.approvedAt ? "" : "（未生效）" }}
            </dd>
            <dt>立项说明</dt>
            <dd>{{ selected.description || "—" }}</dd>
            <dt>审核意见</dt>
            <dd>{{ selected.reviewNote || "—" }}</dd>
          </dl>
          <FileAttachments
            :model-value="selected.attachments || []"
            readonly /></el-tab-pane
        ><el-tab-pane label="收入与成本来源" name="cost"
          ><QueryPanel
            @search="detailAppliedDates = copy(detailDates)"
            @reset="
              detailDates = null;
              detailAppliedDates = null;
            "
            ><QueryField label="业务日期" wide
              ><DateRangeField v-model="detailDates" /></QueryField></QueryPanel
          ><BusinessTable :data="events" table-key="projects.financial-events"
            ><el-table-column
              prop="date"
              label="业务日期"
              width="110"
              column-key="col.01"
            /><el-table-column
              prop="kind"
              label="方向"
              width="80"
              column-key="col.02"
            /><el-table-column
              prop="category"
              label="成本 / 收入类别"
              min-width="135"
              column-key="col.03"
            /><el-table-column
              label="金额"
              width="120"
              align="right"
              column-key="col.04"
              :sort-value="(row: any) => money(row.amount)"
              ><template #default="{ row }">{{
                money(row.amount)
              }}</template></el-table-column
            ><el-table-column
              prop="source"
              label="来源单号"
              min-width="160"
              column-key="col.05"
            /><el-table-column
              label="过账状态"
              width="100"
              column-key="col.06"
              :sort-value="(row: any) => (row.posted ? '已过账' : '未过账')"
              ><template #default="{ row }">{{
                row.posted ? "已过账" : "未过账"
              }}</template></el-table-column
            ></BusinessTable
          ></el-tab-pane
        ><el-tab-pane label="关联报销" name="documents"
          ><BusinessTable
            :data="
              store.expenses.filter(
                (e) =>
                  e.projectId === selectedId ||
                  e.lines?.some((l) => l.projectId === selectedId),
              )
            "
            table-key="projects.expenses"
            ><el-table-column
              label="单据"
              min-width="220"
              column-key="col.01"
              :sort-value="(row: any) => row.title"
              ><template #default="{ row }"
                ><button
                  class="text-link"
                  @click="router.push(`/expenses?detail=${row.id}`)"
                >
                  {{ row.title }}</button
                ><small class="cell-subtitle">{{ row.code }}</small></template
              ></el-table-column
            ><el-table-column
              label="金额"
              width="130"
              column-key="col.02"
              :sort-value="(row: any) => money(row.amount)"
              ><template #default="{ row }">{{
                money(row.amount)
              }}</template></el-table-column
            ><el-table-column
              label="状态"
              width="100"
              column-key="col.03"
              :sort-value="(row: any) => row.status"
              ><template #default="{ row }"
                ><StatusBadge
                  :status="
                    row.status
                  " /></template></el-table-column></BusinessTable></el-tab-pane></el-tabs></template
    ><template #footer
      ><div v-if="selected" class="detail-actions">
        <el-button @click="detail = false">关闭</el-button>
        <div class="row-actions">
          <el-button
            v-if="store.can('project.write')"
            @click="openForm(selected, true)"
            ><Copy :size="14" />复制立项</el-button
          ><el-button
            v-if="store.can('project.write') && selected.status === '进行中'"
            @click="action(selected, 'pause')"
            >暂停项目</el-button
          ><el-button
            v-if="store.can('project.write') && selected.status === '已暂停'"
            @click="action(selected, 'resume')"
            >恢复项目</el-button
          ><template
            v-if="
              store.can('project.approve') &&
              selected.status === '审批中' &&
              selected.creatorId !== store.currentUser.id
            "
            ><el-button @click="action(selected, 'reject')">驳回</el-button
            ><el-button type="primary" @click="action(selected, 'approve')"
              >通过立项</el-button
            ></template
          >
        </div>
      </div></template
    ></el-drawer
  >
</template>
