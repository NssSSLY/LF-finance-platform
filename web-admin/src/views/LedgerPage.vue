<script setup lang="ts">
import BusinessTable from "../components/BusinessTable.vue";
import { onDeactivated } from "vue";
import { computed, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { Download, Plus } from "@lucide/vue";
import type { LedgerItem } from "../types";
import { useWorkspace } from "../stores/workspace";
import {
  useQuery,
  inDateRange,
  validDay,
  copy,
  type DateRange,
} from "../composables/query";
import {
  cents,
  decimal,
  money,
  subtractMoney,
  sumMoney,
  today,
  uid,
  downloadCsv,
} from "../utils/money";
import { logAction } from "../services/business-domain";
import { requirePermission, projectAllowed } from "../services/access";
import PageHeading from "../components/PageHeading.vue";
import QueryPanel from "../components/QueryPanel.vue";
import QueryField from "../components/QueryField.vue";
import DateRangeField from "../components/DateRangeField.vue";
import ImportActions from "../components/ImportActions.vue";
import BankMatchDialog from "../components/BankMatchDialog.vue";
import EmptyState from "../components/EmptyState.vue";
const store = useWorkspace();
const kind = ref<"应收" | "应付">("应收");
const page = ref(1);
const { draft, applied, run, reset } = useQuery({
  keyword: "",
  party: "",
  project: "",
  contract: "",
  status: "",
  overdue: false,
  dates: null as DateRange,
  dueDates: null as DateRange,
});
watch([kind, applied], () => (page.value = 1));
const remaining = (r: LedgerItem) => subtractMoney(r.amount, r.settled);
const status = (r: LedgerItem) =>
  cents(remaining(r)) === 0n
    ? "已结清"
    : cents(r.settled) > 0n
      ? "部分核销"
      : "未核销";
const overdue = (r: LedgerItem) =>
  r.dueDate < today() && cents(remaining(r)) > 0n;
const rows = computed(() =>
  store.ledger.filter(
    (r) =>
      r.kind === kind.value &&
      `${r.code}${r.sourceRef}`.includes(applied.value.keyword) &&
      (!applied.value.party || r.party === applied.value.party) &&
      (!applied.value.project || r.projectId === applied.value.project) &&
      r.contractNo?.includes(applied.value.contract) &&
      (!applied.value.status || status(r) === applied.value.status) &&
      (!applied.value.overdue || overdue(r)) &&
      inDateRange(r.date, applied.value.dates) &&
      inDateRange(r.dueDate, applied.value.dueDates),
  ),
);
const formOpen = ref(false);
const form = ref<LedgerItem>();
function create() {
  form.value = {
    id: uid("ledger"),
    code: `${kind.value === "应收" ? "YS" : "YF"}-${today().replaceAll("-", "")}-${store.state.ledger.length + 1}`,
    kind: kind.value,
    party: "",
    projectId: "",
    amount: "",
    settled: "0.00",
    date: today(),
    dueDate: today(),
    source: "",
    sourceRef: "",
    contractNo: "",
    dispute: "",
  };
  formOpen.value = true;
}
function save() {
  if (!form.value) return;
  try {
    const r = copy(form.value);
    store.transact((s, u) => {
      requirePermission(s, u, "ledger.write");
      const p = s.projects.find((p) => p.id === r.projectId);
      if (!p || !projectAllowed(s, u, p)) throw new Error("项目不在授权范围");
      if (!r.party.trim() || !r.source.trim() || !r.sourceRef?.trim())
        throw new Error("请补齐往来单位、确认依据及来源单号");
      if (!validDay(r.date) || !validDay(r.dueDate) || r.dueDate < r.date)
        throw new Error("账单及到期日期不正确");
      if (cents(r.amount) <= 0n) throw new Error("业务金额须大于0");
      if (
        s.ledger.some(
          (l) =>
            l.code === r.code ||
            (l.kind === r.kind &&
              l.sourceRef === r.sourceRef &&
              s.projects.find((p) => p.id === l.projectId)?.entityId ===
                p.entityId),
        )
      )
        throw new Error("编号或来源业务已存在，不能重复确认");
      r.amount = decimal(cents(r.amount));
      r.creatorId = u.id;
      r.accountingDate = r.date;
      s.ledger.unshift(r);
      logAction(s, u, "登记往来", r.id, `${r.source} ${r.sourceRef}`);
    });
    formOpen.value = false;
    ElMessage.success("业务往来已登记");
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}
const selectedId = ref("");
const detail = ref(false);
const selected = computed(() =>
  store.ledger.find((l) => l.id === selectedId.value),
);
const matchOpen = ref(false);
function show(id: string) {
  selectedId.value = id;
  detail.value = true;
}
function match(id: string) {
  selectedId.value = id;
  matchOpen.value = true;
}
function exportRows() {
  downloadCsv(
    `${kind.value}台账.csv`,
    [
      "单据编号",
      "往来单位",
      "项目",
      "合同编号",
      "账单日期",
      "到期日期",
      "业务金额",
      "已核销",
      "未核销",
      "状态",
      "逾期",
      "确认依据",
      "来源单号",
    ],
    rows.value.map((r) => [
      r.code,
      r.party,
      store.projectName(r.projectId),
      r.contractNo,
      r.date,
      r.dueDate,
      r.amount,
      r.settled,
      remaining(r),
      status(r),
      overdue(r) ? "是" : "否",
      r.source,
      r.sourceRef,
    ]),
  );
}
onDeactivated(() => {
  formOpen.value = false;
  detail.value = false;
  matchOpen.value = false;
});
</script>
<template>
  <PageHeading title="应收与应付" />
  <section class="card">
    <div class="card-tabs">
      <el-tabs v-model="kind"
        ><el-tab-pane label="应收账款" name="应收" /><el-tab-pane
          label="应付账款"
          name="应付"
      /></el-tabs>
    </div>
    <QueryPanel @search="run" @reset="reset"
      ><template #actions
        ><ImportActions
          :kind="kind === '应收' ? 'ledger-receivable' : 'ledger-payable'"
        /><el-button @click="exportRows"><Download :size="14" />导出</el-button
        ><el-button
          v-if="store.can('ledger.write')"
          type="primary"
          @click="create"
          ><Plus :size="14" />登记{{ kind }}</el-button
        ></template
      ><QueryField label="单据 / 来源编号"
        ><el-input
          v-model="draft.keyword"
          clearable
          placeholder="输入编号" /></QueryField
      ><QueryField label="往来单位"
        ><el-select
          v-model="draft.party"
          filterable
          clearable
          placeholder="全部单位"
          ><el-option
            v-for="v in [...new Set(store.ledger.map((l) => l.party))]"
            :key="v"
            :label="v"
            :value="v" /></el-select></QueryField
      ><QueryField label="项目"
        ><el-select
          v-model="draft.project"
          filterable
          clearable
          placeholder="全部项目"
          ><el-option
            v-for="p in store.projects"
            :key="p.id"
            :label="p.name"
            :value="p.id" /></el-select></QueryField
      ><QueryField label="合同编号"
        ><el-input v-model="draft.contract" clearable /></QueryField
      ><QueryField label="核销状态"
        ><el-select v-model="draft.status" clearable placeholder="全部状态"
          ><el-option
            v-for="v in ['未核销', '部分核销', '已结清']"
            :key="v"
            :label="v"
            :value="v" /></el-select></QueryField
      ><QueryField label="账单日期" wide
        ><DateRangeField v-model="draft.dates" label="账单日期" /></QueryField
      ><QueryField label="到期日期" wide
        ><DateRangeField
          v-model="draft.dueDates"
          label="到期日期" /></QueryField
      ><template #extra
        ><el-checkbox v-model="draft.overdue"
          >仅看逾期未结</el-checkbox
        ></template
      ></QueryPanel
    ><BusinessTable
      :data="rows"
      fill
      :table-key="kind === '应收' ? 'ledger.receivable' : 'ledger.payable'"
      ><el-table-column
        label="往来单位 / 单号"
        min-width="220"
        column-key="col.01"
        :sort-value="(row: any) => row.party"
        ><template #default="{ row }"
          ><button class="text-link cell-title" @click="show(row.id)">
            {{ row.party }}</button
          ><small class="cell-subtitle">{{ row.code }}</small></template
        ></el-table-column
      ><el-table-column
        label="项目 / 合同"
        min-width="200"
        column-key="col.02"
        :sort-value="(row: any) => store.projectName(row.projectId)"
        ><template #default="{ row }"
          >{{ store.projectName(row.projectId)
          }}<small class="cell-subtitle">{{
            row.contractNo || "—"
          }}</small></template
        ></el-table-column
      ><el-table-column
        prop="date"
        label="账单日期"
        width="110"
        column-key="col.03"
      /><el-table-column
        label="到期日期"
        width="118"
        column-key="col.04"
        :sort-value="(row: any) => row.dueDate"
        ><template #default="{ row }"
          ><span :class="{ 'text-danger': overdue(row) }">{{
            row.dueDate
          }}</span
          ><small v-if="overdue(row)" class="cell-subtitle text-danger"
            >逾期未结</small
          ></template
        ></el-table-column
      ><el-table-column
        label="业务金额"
        width="135"
        align="right"
        column-key="col.05"
        :sort-value="(row: any) => money(row.amount)"
        ><template #default="{ row }">{{
          money(row.amount)
        }}</template></el-table-column
      ><el-table-column
        label="未核销金额"
        width="135"
        align="right"
        column-key="col.06"
        :sort-value="(row: any) => money(remaining(row))"
        ><template #default="{ row }">{{
          money(remaining(row))
        }}</template></el-table-column
      ><el-table-column
        label="核销状态"
        width="100"
        column-key="col.07"
        :sort-value="(row: any) => status(row)"
        ><template #default="{ row }">{{
          status(row)
        }}</template></el-table-column
      ><el-table-column
        label="操作"
        width="155"
        fixed="right"
        column-key="col.08"
        ><template #default="{ row }"
          ><el-button link type="primary" @click="show(row.id)">详情</el-button
          ><el-button
            v-if="store.can('bank.match') && cents(remaining(row)) > 0n"
            link
            type="primary"
            @click="match(row.id)"
            >关联流水</el-button
          ></template
        ></el-table-column
      ><template #empty><EmptyState /></template
      ><template #summary>
        <span
          >共 {{ rows.length }} 笔 · 未核销
          {{ money(sumMoney(rows.map(remaining))) }}</span
        >
      </template></BusinessTable
    >
  </section>
  <el-dialog v-model="formOpen" :title="`登记${kind}业务单`" width="720px"
    ><el-form v-if="form" label-position="top"
      ><div class="form-grid">
        <el-form-item label="单据编号 *"
          ><el-input v-model="form.code" /></el-form-item
        ><el-form-item label="往来单位 *"
          ><el-input v-model="form.party" /></el-form-item
        ><el-form-item label="项目 *" class="full"
          ><el-select v-model="form.projectId" filterable
            ><el-option
              v-for="p in store.projects"
              :key="p.id"
              :label="p.name"
              :value="p.id" /></el-select></el-form-item
        ><el-form-item label="合同编号"
          ><el-input v-model="form.contractNo" /></el-form-item
        ><el-form-item label="业务金额（元）*"
          ><el-input v-model="form.amount" inputmode="decimal" /></el-form-item
        ><el-form-item label="账单日期 *"
          ><el-date-picker
            v-model="form.date"
            value-format="YYYY-MM-DD" /></el-form-item
        ><el-form-item label="到期日期 *"
          ><el-date-picker
            v-model="form.dueDate"
            value-format="YYYY-MM-DD" /></el-form-item
        ><el-form-item label="确认依据 *"
          ><el-input
            v-model="form.source"
            placeholder="合同结算 / 阶段验收 / 期初依据" /></el-form-item
        ><el-form-item label="来源单号 *"
          ><el-input v-model="form.sourceRef" /></el-form-item
        ><el-form-item label="争议说明" class="full"
          ><el-input v-model="form.dispute" type="textarea" :rows="2"
        /></el-form-item></div></el-form
    ><template #footer
      ><el-button @click="formOpen = false">取消</el-button
      ><el-button type="primary" @click="save">登记业务单</el-button></template
    ></el-dialog
  >
  <el-drawer v-model="detail" title="往来单据详情" size="700px"
    ><template v-if="selected"
      ><h2>{{ selected.party }}</h2>
      <p class="muted">{{ selected.code }} · {{ selected.kind }}</p>
      <div class="detail-kpis">
        <div class="detail-kpi">
          <small>业务金额</small><b>{{ money(selected.amount) }}</b>
        </div>
        <div class="detail-kpi">
          <small>已核销</small><b>{{ money(selected.settled) }}</b>
        </div>
        <div class="detail-kpi">
          <small>未核销</small><b>{{ money(remaining(selected)) }}</b>
        </div>
      </div>
      <dl class="detail-list">
        <dt>项目</dt>
        <dd>{{ store.projectName(selected.projectId) }}</dd>
        <dt>合同</dt>
        <dd>{{ selected.contractNo || "—" }}</dd>
        <dt>账单 / 到期日</dt>
        <dd>{{ selected.date }} / {{ selected.dueDate }}</dd>
        <dt>确认依据</dt>
        <dd>{{ selected.source }}</dd>
        <dt>来源单号</dt>
        <dd>{{ selected.sourceRef }}</dd>
        <dt>争议说明</dt>
        <dd>{{ selected.dispute || "—" }}</dd>
      </dl>
      <h3>核销与收付记录</h3>
      <BusinessTable
        :data="store.cash.filter((c) => c.source === selectedId)"
        table-key="ledger.allocations"
        ><el-table-column
          prop="date"
          label="交易日期"
          width="110"
          column-key="col.01"
        /><el-table-column
          label="金额"
          width="125"
          column-key="col.02"
          :sort-value="(row: any) => money(row.amount)"
          ><template #default="{ row }">{{
            money(row.amount)
          }}</template></el-table-column
        ><el-table-column
          label="银行交易号 / 依据"
          min-width="220"
          column-key="col.03"
          :sort-value="(row: any) => row.transactionNo || row.proof"
          ><template #default="{ row }">{{
            row.transactionNo || row.proof
          }}</template></el-table-column
        ></BusinessTable
      ></template
    ><template #footer
      ><el-button @click="detail = false">关闭</el-button
      ><el-button
        v-if="
          selected && store.can('bank.match') && cents(remaining(selected)) > 0n
        "
        type="primary"
        @click="match(selected.id)"
        >关联银行流水核销</el-button
      ></template
    ></el-drawer
  ><BankMatchDialog
    v-model="matchOpen"
    target-type="ledger"
    :target-id="selectedId"
  />
</template>
