<script setup lang="ts">
import BusinessTable from "../components/BusinessTable.vue";
import { onDeactivated } from "vue";
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ElMessage, ElMessageBox } from "element-plus";
import { Plus, Download, LockKeyhole, Trash2 } from "@lucide/vue";
import type { Expense } from "../types";
import { fullExpenseStatuses } from "../models/business";
import { useWorkspace } from "../stores/workspace";
import {
  useQuery,
  inDateRange,
  copy,
  type DateRange,
} from "../composables/query";
import {
  cents,
  decimal,
  money,
  sumMoney,
  downloadCsv,
  today,
  uid,
} from "../utils/money";
import {
  changeExpenseState,
  expensePayable,
} from "../services/business-domain";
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
  scope: store.can("expense.review") ? "all" : "mine",
  project: "",
  applicant: "",
  department: "",
  type: "",
  status: "",
  source: "",
  dates: null as DateRange,
});
const page = ref(1);
const selectedRows = ref<Expense[]>([]);
const rows = computed(() =>
  store.expenses.filter(
    (e) =>
      (applied.value.scope === "all" ||
        e.applicantId === store.currentUser.id) &&
      `${e.title}${e.code}${e.applicant}`.includes(applied.value.keyword) &&
      (!applied.value.project ||
        (e.lines || [{ projectId: e.projectId }]).some(
          (l) => l.projectId === applied.value.project,
        )) &&
      (!applied.value.applicant || e.applicantId === applied.value.applicant) &&
      (!applied.value.department ||
        e.department === applied.value.department) &&
      (!applied.value.type || e.expenseType === applied.value.type) &&
      (!applied.value.status || e.status === applied.value.status) &&
      (!applied.value.source || e.source === applied.value.source) &&
      (e.lines || [{ date: e.date }]).some((l) =>
        inDateRange(l.date, applied.value.dates),
      ),
  ),
);
watch(applied, () => {
  page.value = 1;
  selectedRows.value = [];
});
watch(
  () => store.entity,
  () => (page.value = 1),
);
const formOpen = ref(false);
const form = ref<Expense>();
const detail = ref(false);
const selectedId = ref("");
const selected = computed(() =>
  store.expenses.find((e) => e.id === selectedId.value),
);
const sourceOpen = ref(false);
const reviewOpen = ref(false);
const reviewAgree = ref(true);
const reviewNote = ref("");
const subject = ref("");
const editable = (e: Expense) =>
  store.can("expense.create") &&
  e.source === "LOCAL" &&
  e.applicantId === store.currentUser.id &&
  ["草稿", "已退回"].includes(e.status);
const reviewable = (e: Expense) =>
  store.can("expense.review") &&
  e.status === "待复核" &&
  e.applicantId !== store.currentUser.id &&
  (e.source === "LOCAL" || e.approvalResult === "agree");
function line() {
  return {
    id: uid("line"),
    projectId: "",
    date: today(),
    category: store.dictionaryOptions("费用类别")[0]?.name || "",
    amount: "",
    tax: "0.00",
    nonDeductibleTax: "0.00",
    invoiceNumber: "",
    payer: "员工垫付" as const,
    remark: "",
  };
}
function openForm(e?: Expense) {
  if (!store.can("expense.create") || (e && !editable(e))) return;
  form.value = e
    ? copy(e)
    : {
        id: uid("expense"),
        code: `BX-${today().replaceAll("-", "")}-${store.state.expenses.length + 1}`,
        title: "",
        applicant: store.currentUser.name,
        applicantId: store.currentUser.id,
        department: store.currentUser.department,
        projectId: "",
        amount: "0.00",
        date: today(),
        source: "LOCAL",
        status: "草稿",
        remark: "",
        expenseType: "差旅报销",
        payee: store.currentUser.name,
        payeeAccount: "",
        payeeBank: "",
        advanceOffset: "0.00",
        advanceId: "",
        lines: [line()],
        attachments: [],
      };
  form.value.attachments ??= [];
  formOpen.value = true;
}
function show(id: string) {
  if (!store.expenses.some((e) => e.id === id)) return;
  selectedId.value = id;
  detail.value = true;
}
watch(
  () => route.query,
  (q) => {
    if (route.path !== "/expenses") return;
    if (q.new) openForm();
    if (q.detail) show(String(q.detail));
    if (q.status) {
      draft.value.status = String(q.status);
      run();
    }
  },
  { immediate: true },
);
const formTotal = computed(() => {
  try {
    return sumMoney(form.value?.lines?.map((l) => l.amount || "0") || []);
  } catch {
    return "0.00";
  }
});
const formPayable = computed(() => {
  try {
    return expensePayable({ ...form.value!, amount: formTotal.value });
  } catch {
    return "0.00";
  }
});
function save(submit: boolean) {
  if (!form.value) return;
  try {
    store.saveExpense(copy(form.value), submit);
    formOpen.value = false;
    ElMessage.success(submit ? "报销已提交复核" : "报销草稿已保存");
    if (route.query.new) router.replace("/expenses");
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}
async function action(e: Expense, type: "submit" | "withdraw") {
  try {
    await ElMessageBox.confirm(
      type === "submit"
        ? "确认提交这笔报销进入财务复核？"
        : "确认撤回尚未复核的本地报销？",
      "操作确认",
      { confirmButtonText: "确认", cancelButtonText: "取消" },
    );
    store.expenseAction(e.id, type);
    ElMessage.success("单据状态已更新");
  } catch (e) {
    if (e instanceof Error) ElMessage.error(e.message);
  }
}
function openReview(e: Expense, agree: boolean) {
  if (!reviewable(e)) return;
  selectedId.value = e.id;
  reviewAgree.value = agree;
  reviewNote.value = "";
  subject.value = e.accountingSubject || "";
  reviewOpen.value = true;
}
function review() {
  if (!selected.value) return;
  try {
    store.transact((s, u) => {
      changeExpenseState(
        s,
        u,
        selectedId.value,
        reviewAgree.value ? "review" : "return",
        reviewNote.value,
      );
      s.expenses.find((e) => e.id === selectedId.value)!.accountingSubject =
        subject.value.trim();
    });
    reviewOpen.value = false;
    ElMessage.success(reviewAgree.value ? "财务复核完成" : "已退回补充材料");
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}
async function batchSubmit() {
  const ids = selectedRows.value.filter(editable).map((e) => e.id);
  if (!ids.length) return;
  try {
    await ElMessageBox.confirm(
      `确认提交${ids.length}笔报销，合计${money(sumMoney(selectedRows.value.filter((e) => ids.includes(e.id)).map((e) => e.amount)))}？`,
      "批量提交",
      { confirmButtonText: "提交", cancelButtonText: "取消" },
    );
    store.transact((s, u) => {
      for (const id of ids) changeExpenseState(s, u, id, "submit");
    });
    selectedRows.value = [];
    ElMessage.success("选中单据已提交");
  } catch (e) {
    if (e instanceof Error) ElMessage.error(e.message);
  }
}
function exportRows() {
  downloadCsv(
    "费用报销台账.csv",
    [
      "报销编号",
      "费用事由",
      "申请人",
      "部门",
      "费用日期",
      "项目",
      "类型",
      "来源",
      "审批实例",
      "原审批结果",
      "金额",
      "冲借款",
      "待支付",
      "状态",
    ],
    rows.value.map((e) => [
      e.code,
      e.title,
      e.applicant,
      e.department,
      e.date,
      [
        ...new Set(
          (e.lines || [{ projectId: e.projectId }]).map((l) =>
            store.projectName(l.projectId),
          ),
        ),
      ].join("、"),
      e.expenseType,
      e.source,
      e.externalId,
      e.approvalResult,
      e.amount,
      e.advanceOffset,
      expensePayable(e),
      e.status,
    ]),
  );
}
const snapshot = computed(() =>
  store.state.approvals.find((a) => a.id === selected.value?.externalId),
);
const mask = (value?: string) =>
  !value ? "—" : value.length <= 4 ? "****" : "**** " + value.slice(-4);
onDeactivated(() => {
  formOpen.value = false;
  detail.value = false;
  reviewOpen.value = false;
  sourceOpen.value = false;
});
</script>
<template>
  <PageHeading title="报销与费用" />
  <section class="card">
    <QueryPanel @search="run" @reset="reset"
      ><template #actions
        ><ImportActions kind="expenses" /><el-button @click="exportRows"
          ><Download :size="14" />导出</el-button
        ><el-button
          v-if="store.can('expense.create')"
          type="primary"
          @click="openForm()"
          ><Plus :size="15" />新建报销</el-button
        ></template
      ><QueryField label="单据 / 申请人"
        ><el-input
          v-model="draft.keyword"
          clearable
          placeholder="事由、单号、申请人"
          aria-label="搜索报销" /></QueryField
      ><QueryField v-if="store.can('expense.review')" label="查看范围"
        ><el-select v-model="draft.scope"
          ><el-option label="授权范围" value="all" /><el-option
            label="本人申请"
            value="mine" /></el-select></QueryField
      ><QueryField label="归属项目"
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
      ><QueryField v-if="store.can('expense.review')" label="申请人"
        ><el-select
          v-model="draft.applicant"
          clearable
          filterable
          placeholder="全部申请人"
          ><el-option
            v-for="u in store.people"
            :key="u.id"
            :label="u.name"
            :value="u.id" /></el-select></QueryField
      ><QueryField label="部门"
        ><el-select v-model="draft.department" clearable placeholder="全部部门"
          ><el-option
            v-for="d in [...new Set(store.expenses.map((e) => e.department))]"
            :key="d"
            :label="d"
            :value="d" /></el-select></QueryField
      ><QueryField label="报销类型"
        ><el-select v-model="draft.type" clearable placeholder="全部类型"
          ><el-option
            v-for="t in ['差旅报销', '日常报销', '项目费用']"
            :key="t"
            :label="t"
            :value="t" /></el-select></QueryField
      ><QueryField label="处理状态"
        ><el-select v-model="draft.status" clearable placeholder="全部状态"
          ><el-option
            v-for="s in fullExpenseStatuses"
            :key="s"
            :label="s"
            :value="s" /></el-select></QueryField
      ><QueryField label="单据来源"
        ><el-select v-model="draft.source" clearable placeholder="全部来源"
          ><el-option label="本地单据" value="LOCAL" /><el-option
            label="钉钉审批"
            value="DINGTALK" /></el-select></QueryField
      ><QueryField label="费用日期" wide
        ><DateRangeField v-model="draft.dates" label="费用日期" /></QueryField
      ><template #extra
        ><el-button
          :disabled="!selectedRows.some(editable)"
          @click="batchSubmit"
          >批量提交</el-button
        ></template
      ></QueryPanel
    ><BusinessTable
      :data="rows"
      @selection-change="selectedRows = $event"
      fill
      table-key="expenses.list"
      ><el-table-column
        type="selection"
        width="44"
        :selectable="editable"
        column-key="col.01"
      /><el-table-column
        label="报销单据"
        min-width="230"
        column-key="col.02"
        :sort-value="(row: any) => row.title"
        ><template #default="{ row }"
          ><button class="text-link cell-title" @click="show(row.id)">
            {{ row.title }}</button
          ><small class="cell-subtitle">{{ row.code }}</small></template
        ></el-table-column
      ><el-table-column
        prop="applicant"
        label="申请人"
        width="85"
        column-key="col.03"
      /><el-table-column
        label="项目"
        min-width="165"
        column-key="col.04"
        :sort-value="
          (row: any) =>
            [
              ...new Set(
                (row.lines || [{ projectId: row.projectId }]).map((l: any) =>
                  store.projectName(l.projectId),
                ),
              ),
            ].join('、')
        "
        ><template #default="{ row }">{{
          [
            ...new Set(
              (row.lines || [{ projectId: row.projectId }]).map((l: any) =>
                store.projectName(l.projectId),
              ),
            ),
          ].join("、")
        }}</template></el-table-column
      ><el-table-column
        label="报销金额"
        width="125"
        align="right"
        column-key="col.05"
        :sort-value="(row: any) => money(row.amount, false)"
        ><template #default="{ row }">{{
          money(row.amount, false)
        }}</template></el-table-column
      ><el-table-column
        label="冲借款"
        width="105"
        align="right"
        column-key="col.06"
        :sort-value="(row: any) => money(row.advanceOffset || '0', false)"
        ><template #default="{ row }">{{
          money(row.advanceOffset || "0", false)
        }}</template></el-table-column
      ><el-table-column
        label="待支付金额"
        width="125"
        align="right"
        column-key="col.07"
        :sort-value="(row: any) => money(expensePayable(row), false)"
        ><template #default="{ row }">{{
          money(expensePayable(row), false)
        }}</template></el-table-column
      ><el-table-column
        prop="date"
        label="费用日期"
        width="110"
        column-key="col.08"
      /><el-table-column
        label="来源"
        width="100"
        column-key="col.09"
        :sort-value="
          (row: any) => (row.source === 'DINGTALK' ? '钉钉审批' : '本地单据')
        "
        ><template #default="{ row }"
          ><span
            class="source-tag"
            :class="{ dingtalk: row.source === 'DINGTALK' }"
            >{{ row.source === "DINGTALK" ? "钉钉审批" : "本地单据" }}</span
          ><small v-if="row.source === 'DINGTALK'" class="cell-subtitle">{{
            row.approvalResult === "agree" ? "原审批同意" : "原审批拒绝"
          }}</small></template
        ></el-table-column
      ><el-table-column
        label="状态"
        width="105"
        column-key="col.10"
        :sort-value="(row: any) => row.status"
        ><template #default="{ row }"
          ><StatusBadge :status="row.status" /></template></el-table-column
      ><el-table-column
        label="操作"
        width="190"
        fixed="right"
        column-key="col.11"
        ><template #default="{ row }"
          ><div class="row-actions">
            <el-button link type="primary" @click="show(row.id)">详情</el-button
            ><el-button
              v-if="editable(row)"
              link
              type="primary"
              @click="openForm(row)"
              >编辑</el-button
            ><el-button
              v-if="editable(row)"
              link
              type="primary"
              @click="action(row, 'submit')"
              >提交</el-button
            ><el-button
              v-if="
                row.source === 'LOCAL' &&
                row.applicantId === store.currentUser.id &&
                row.status === '待复核'
              "
              link
              @click="action(row, 'withdraw')"
              >撤回</el-button
            ><el-button
              v-if="reviewable(row)"
              link
              type="primary"
              @click="openReview(row, true)"
              >复核</el-button
            >
          </div></template
        ></el-table-column
      ><template #empty><EmptyState /></template
      ><template #summary>
        <span
          >共 {{ rows.length }} 笔 · 合计
          {{ money(sumMoney(rows.map((e) => e.amount))) }}</span
        >
      </template></BusinessTable
    >
  </section>
  <el-dialog
    v-model="formOpen"
    :title="
      form && store.state.expenses.some((e) => e.id === form!.id)
        ? '编辑报销单'
        : '新建报销单'
    "
    width="1120px"
    :close-on-click-modal="false"
    ><el-form v-if="form" label-position="top"
      ><div class="form-grid">
        <el-form-item label="费用事由 *" class="full"
          ><el-input
            v-model="form.title"
            placeholder="请输入费用事由"
            maxlength="80" /></el-form-item
        ><el-form-item label="申请人"
          ><el-input :model-value="form.applicant" disabled /></el-form-item
        ><el-form-item label="部门"
          ><el-input :model-value="form.department" disabled /></el-form-item
        ><el-form-item label="报销类型"
          ><el-select v-model="form.expenseType"
            ><el-option
              v-for="t in ['差旅报销', '日常报销', '项目费用']"
              :key="t"
              :label="t"
              :value="t" /></el-select></el-form-item
        ><el-form-item label="单据编号"
          ><el-input v-model="form.code" disabled
        /></el-form-item>
      </div>
      <div class="spaced-row section-title">
        <h3>费用明细</h3>
        <el-button @click="form.lines!.push(line())"
          ><Plus :size="14" />添加明细</el-button
        >
      </div>
      <el-table :data="form.lines" class="editable-table" :max-height="360"
        ><el-table-column label="项目 *" min-width="190"
          ><template #default="{ row }"
            ><el-select
              v-model="row.projectId"
              filterable
              placeholder="选择项目"
              ><el-option
                v-for="p in store.projects.filter((p) =>
                  ['进行中', '待结项'].includes(p.status),
                )"
                :key="p.id"
                :label="p.name"
                :value="p.id" /></el-select></template></el-table-column
        ><el-table-column label="发生日期 *" width="150"
          ><template #default="{ row }"
            ><el-date-picker
              v-model="row.date"
              value-format="YYYY-MM-DD" /></template></el-table-column
        ><el-table-column label="费用类别 *" min-width="150"
          ><template #default="{ row }"
            ><el-select v-model="row.category"
              ><el-option
                v-for="d in store.dictionaryOptions('费用类别')"
                :key="d.id"
                :label="d.name"
                :value="d.name" /></el-select></template></el-table-column
        ><el-table-column label="含税金额 *" width="120"
          ><template #default="{ row }"
            ><el-input
              v-model="row.amount"
              inputmode="decimal"
              placeholder="0.00" /></template></el-table-column
        ><el-table-column label="税额" width="105"
          ><template #default="{ row }"
            ><el-input
              v-model="row.tax"
              inputmode="decimal" /></template></el-table-column
        ><el-table-column label="不可抵扣税额" width="120"
          ><template #default="{ row }"
            ><el-input
              v-model="row.nonDeductibleTax"
              inputmode="decimal" /></template></el-table-column
        ><el-table-column label="发票号码" width="170"
          ><template #default="{ row }"
            ><el-input
              v-model="row.invoiceNumber"
              maxlength="40" /></template></el-table-column
        ><el-table-column label="支付方" width="135"
          ><template #default="{ row }"
            ><el-select v-model="row.payer"
              ><el-option label="员工垫付" value="员工垫付" /><el-option
                label="公司卡"
                value="公司卡" /></el-select></template></el-table-column
        ><el-table-column label="明细说明" min-width="170"
          ><template #default="{ row }"
            ><el-input
              v-model="row.remark"
              maxlength="200" /></template></el-table-column
        ><el-table-column label="操作" width="75" fixed="right"
          ><template #default="{ row }"
            ><el-button
              link
              type="danger"
              :disabled="form.lines!.length <= 1"
              @click="form.lines = form.lines!.filter((l) => l.id !== row.id)"
              >删除</el-button
            ></template
          ></el-table-column
        ></el-table
      >
      <div class="amount-summary">
        <span
          >含税合计 <b>{{ money(formTotal) }}</b></span
        ><span
          >预计待支付 <b>{{ money(formPayable) }}</b></span
        >
      </div>
      <div class="form-grid">
        <el-form-item label="收款户名"
          ><el-input v-model="form.payee" /></el-form-item
        ><el-form-item label="收款账号"
          ><el-input
            v-model="form.payeeAccount"
            maxlength="40"
            placeholder="提交前填写" /></el-form-item
        ><el-form-item label="开户行"
          ><el-input v-model="form.payeeBank" /></el-form-item
        ><el-form-item label="关联员工借款"
          ><el-select v-model="form.advanceId" clearable placeholder="不冲借款"
            ><el-option
              v-for="a in store.state.advances.filter(
                (a) =>
                  a.userId === store.currentUser.id && cents(a.remaining) > 0n,
              )"
              :key="a.id"
              :label="`${a.code} · 可用 ${money(a.remaining)}`"
              :value="a.id" /></el-select></el-form-item
        ><el-form-item label="本次冲借款金额（元）"
          ><el-input
            v-model="form.advanceOffset"
            :disabled="!form.advanceId"
            inputmode="decimal" /></el-form-item
        ><el-form-item label="费用说明" class="full"
          ><el-input
            v-model="form.remark"
            type="textarea"
            :rows="2"
            maxlength="1000" /></el-form-item
        ><el-form-item label="发票及业务附件" class="full"
          ><FileAttachments v-model="form.attachments!"
        /></el-form-item></div></el-form
    ><template #footer
      ><el-button @click="formOpen = false">取消</el-button
      ><el-button @click="save(false)">保存草稿</el-button
      ><el-button type="primary" @click="save(true)"
        >提交复核</el-button
      ></template
    ></el-dialog
  >
  <el-drawer v-model="detail" title="费用报销详情" size="840px"
    ><template v-if="selected"
      ><div class="spaced-row">
        <h2>{{ selected.title }}</h2>
        <StatusBadge :status="selected.status" />
      </div>
      <p class="small muted" style="margin-top: 10px">{{ selected.code }}</p>
      <div class="detail-kpis">
        <div class="detail-kpi">
          <small>报销金额</small><b>{{ money(selected.amount) }}</b>
        </div>
        <div class="detail-kpi">
          <small>冲借款金额</small
          ><b>{{ money(selected.advanceOffset || "0") }}</b>
        </div>
        <div class="detail-kpi">
          <small>待支付金额</small><b>{{ money(expensePayable(selected)) }}</b>
        </div>
      </div>
      <dl class="detail-list">
        <dt>申请人 / 部门</dt>
        <dd>{{ selected.applicant }} / {{ selected.department }}</dd>
        <dt>来源</dt>
        <dd>{{ selected.source === "DINGTALK" ? "钉钉审批" : "本地单据" }}</dd>
        <dt v-if="selected.externalId">原审批实例</dt>
        <dd v-if="selected.externalId">
          {{ selected.externalId }} ·
          {{ selected.approvalResult === "agree" ? "已同意" : "已拒绝"
          }}<el-button
            link
            type="primary"
            style="margin-left: 12px"
            @click="sourceOpen = true"
            >查看原单快照</el-button
          >
        </dd>
        <dt v-if="selected.retrievedAt">获取时间</dt>
        <dd v-if="selected.retrievedAt">{{ selected.retrievedAt }}</dd>
        <dt>收款信息</dt>
        <dd>
          {{ selected.payee || selected.applicant }} ·
          {{ mask(selected.payeeAccount) }} · {{ selected.payeeBank || "—" }}
        </dd>
        <dt>复核意见</dt>
        <dd>{{ selected.reviewNote || "—" }}</dd>
        <dt>会计科目</dt>
        <dd>{{ selected.accountingSubject || "未指定" }}</dd>
      </dl>
      <h3>费用明细</h3>
      <BusinessTable
        :data="selected.lines"
        style="margin-top: 14px"
        table-key="expenses.lines"
        ><el-table-column
          label="项目"
          min-width="170"
          column-key="col.01"
          :sort-value="(row: any) => store.projectName(row.projectId)"
          ><template #default="{ row }">{{
            store.projectName(row.projectId)
          }}</template></el-table-column
        ><el-table-column
          prop="date"
          label="日期"
          width="110"
          column-key="col.02" /><el-table-column
          prop="category"
          label="类别"
          width="110"
          column-key="col.03" /><el-table-column
          label="含税金额"
          width="115"
          align="right"
          column-key="col.04"
          :sort-value="(row: any) => money(row.amount)"
          ><template #default="{ row }">{{
            money(row.amount)
          }}</template></el-table-column
        ><el-table-column
          label="税额"
          width="100"
          align="right"
          column-key="col.05"
          :sort-value="(row: any) => money(row.tax)"
          ><template #default="{ row }">{{
            money(row.tax)
          }}</template></el-table-column
        ><el-table-column
          prop="invoiceNumber"
          label="发票号码"
          min-width="170"
          column-key="col.06" /><el-table-column
          prop="payer"
          label="支付方"
          width="100"
          column-key="col.07"
      /></BusinessTable>
      <div class="drawer-section">
        <h3>业务附件</h3>
        <FileAttachments :model-value="selected.attachments || []" readonly />
      </div>
      <div class="drawer-section">
        <h3>操作记录</h3>
        <el-timeline
          ><el-timeline-item
            v-for="entry in store.state.audit
              .filter((a) => a.subjectId === selectedId)
              .slice(0, 15)"
            :key="entry.id"
            :timestamp="new Date(entry.date).toLocaleString('zh-CN')"
            >{{ store.userName(entry.userId) }} · {{ entry.type }} ·
            {{ entry.detail }}</el-timeline-item
          ></el-timeline
        >
      </div></template
    ><template #footer
      ><div v-if="selected" class="detail-actions">
        <el-button @click="detail = false">关闭</el-button>
        <div class="row-actions">
          <el-button v-if="editable(selected)" @click="openForm(selected)"
            >编辑 / 补正</el-button
          ><el-button
            v-if="editable(selected)"
            type="primary"
            @click="action(selected, 'submit')"
            >提交复核</el-button
          ><el-button
            v-if="
              selected.source === 'LOCAL' &&
              selected.applicantId === store.currentUser.id &&
              selected.status === '待复核'
            "
            @click="action(selected, 'withdraw')"
            >撤回</el-button
          ><template v-if="reviewable(selected)"
            ><el-button @click="openReview(selected, false)">退回补件</el-button
            ><el-button type="primary" @click="openReview(selected, true)"
              >通过财务复核</el-button
            ></template
          ><el-button
            v-if="selected.status === '待付款' && store.can('treasury.read')"
            @click="router.push('/treasury')"
            >查看付款任务</el-button
          >
        </div>
      </div></template
    ></el-drawer
  >
  <el-dialog
    v-model="reviewOpen"
    :title="reviewAgree ? '财务复核' : '退回补充材料'"
    width="550px"
    ><el-form label-position="top"
      ><el-form-item v-if="reviewAgree" label="会计科目"
        ><el-input
          v-model="subject"
          placeholder="填写本次核算科目代码" /></el-form-item
      ><el-form-item label="复核意见 / 退回原因 *"
        ><el-input
          v-model="reviewNote"
          type="textarea"
          :rows="4"
          placeholder="说明费用归属、票据检查或需补充的材料"
          maxlength="1000" /></el-form-item></el-form
    ><template #footer
      ><el-button @click="reviewOpen = false">取消</el-button
      ><el-button type="primary" @click="review">{{
        reviewAgree ? "确认通过" : "确认退回"
      }}</el-button></template
    ></el-dialog
  >
  <el-dialog v-model="sourceOpen" title="钉钉原审批快照" width="620px"
    ><template v-if="selected"
      ><div class="business-note">
        <LockKeyhole :size="16" />原审批金额、项目及申请人保持只读。
      </div>
      <dl class="detail-list">
        <dt>实例ID</dt>
        <dd>{{ selected.externalId }}</dd>
        <dt>原审批事由</dt>
        <dd>{{ snapshot?.title || selected.title }}</dd>
        <dt>发起人</dt>
        <dd>{{ snapshot?.applicant || selected.applicant }}</dd>
        <dt>原批准金额</dt>
        <dd>{{ money(snapshot?.amount || selected.amount) }}</dd>
        <dt>原审批结果</dt>
        <dd>{{ selected.approvalResult === "agree" ? "同意" : "拒绝" }}</dd>
        <dt>模板</dt>
        <dd>{{ snapshot?.processCode || "—" }}</dd>
      </dl></template
    ></el-dialog
  >
</template>
