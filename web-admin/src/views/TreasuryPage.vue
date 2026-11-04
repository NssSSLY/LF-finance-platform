<script setup lang="ts">
import BusinessTable from "../components/BusinessTable.vue";
import { onDeactivated } from "vue";
import { computed, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { Download, Landmark } from "@lucide/vue";
import { useWorkspace } from "../stores/workspace";
import { inDateRange, useQuery, type DateRange } from "../composables/query";
import {
  cents,
  money,
  subtractMoney,
  sumMoney,
  downloadCsv,
} from "../utils/money";
import PageHeading from "../components/PageHeading.vue";
import QueryPanel from "../components/QueryPanel.vue";
import QueryField from "../components/QueryField.vue";
import DateRangeField from "../components/DateRangeField.vue";
import ImportActions from "../components/ImportActions.vue";
import BankMatchDialog from "../components/BankMatchDialog.vue";
import EmptyState from "../components/EmptyState.vue";
import StatusBadge from "../components/StatusBadge.vue";
const store = useWorkspace();
const route = useRoute();
const tab = ref(String(route.query.tab || "payments"));
const page = ref(1);
const accountsOpen = ref(false);
const { draft, applied, run, reset } = useQuery({
  keyword: "",
  project: "",
  party: "",
  account: "",
  status: "",
  direction: "",
  dates: null as DateRange,
});
watch(tab, () => {
  reset();
  page.value = 1;
});
watch(applied, () => (page.value = 1));
const payments = computed(() =>
  store.payments.filter(
    (p) =>
      `${p.code}${p.purpose}`.includes(applied.value.keyword) &&
      (!applied.value.project || p.projectId === applied.value.project) &&
      p.payee.includes(applied.value.party) &&
      (!applied.value.account || p.accountId === applied.value.account) &&
      (!applied.value.status || p.status === applied.value.status) &&
      inDateRange(p.date, applied.value.dates),
  ),
);
const banks = computed(() =>
  store.bankTransactions.filter(
    (t) =>
      `${t.transactionNo}${t.summary}`.includes(applied.value.keyword) &&
      t.party.includes(applied.value.party) &&
      (!applied.value.account || t.accountId === applied.value.account) &&
      (!applied.value.direction || t.direction === applied.value.direction) &&
      (!applied.value.status ||
        bankStatus(t.amount, t.allocated) === applied.value.status) &&
      (!applied.value.project || t.projectId === applied.value.project) &&
      inDateRange(t.date, applied.value.dates),
  ),
);
const cash = computed(() =>
  store.cash.filter(
    (c) =>
      `${c.transactionNo || ""}${c.proof}`.includes(applied.value.keyword) &&
      c.party.includes(applied.value.party) &&
      (!applied.value.account || c.accountId === applied.value.account) &&
      (!applied.value.project || c.projectId === applied.value.project) &&
      (!applied.value.direction || c.direction === applied.value.direction) &&
      inDateRange(c.date, applied.value.dates),
  ),
);
function bankStatus(amount: string, allocated: string) {
  return cents(allocated) === 0n
    ? "待认领"
    : cents(allocated) === cents(amount)
      ? "已认领"
      : "部分认领";
}
const accountName = (id?: string) =>
  store.bankAccounts.find((a) => a.id === id)?.name || "—";
const matchOpen = ref(false);
const matchBankId = ref<string>();
const matchTarget = ref<string>();
const matchType = ref<"payment" | "ledger">();
function match(bankId?: string, paymentId?: string) {
  matchBankId.value = bankId;
  matchTarget.value = paymentId;
  matchType.value = paymentId ? "payment" : undefined;
  matchOpen.value = true;
}
const detail = ref(false);
const paymentId = ref("");
const selected = computed(() =>
  store.payments.find((p) => p.id === paymentId.value),
);
function show(id: string) {
  paymentId.value = id;
  detail.value = true;
}
function exportRows() {
  if (tab.value === "payments")
    downloadCsv(
      "付款任务.csv",
      [
        "付款编号",
        "项目",
        "收款人",
        "用途",
        "申请日期",
        "金额",
        "审批状态",
        "支付状态",
        "支付账户",
        "实付日期",
        "银行交易号",
      ],
      payments.value.map((p) => [
        p.code,
        store.projectName(p.projectId),
        p.payee,
        p.purpose,
        p.date,
        p.amount,
        p.approvalStatus || "已通过",
        p.status,
        accountName(p.accountId),
        p.paidAt,
        p.bankTransactionNo,
      ]),
    );
  else if (tab.value === "bank")
    downloadCsv(
      "银行流水.csv",
      [
        "交易日期",
        "交易号",
        "账户",
        "方向",
        "对方户名",
        "对方账号",
        "交易金额",
        "已认领",
        "可认领",
        "摘要",
        "认领状态",
      ],
      banks.value.map((t) => [
        t.date,
        t.transactionNo,
        accountName(t.accountId),
        t.direction,
        t.party,
        t.partyAccount,
        t.amount,
        t.allocated,
        subtractMoney(t.amount, t.allocated),
        t.summary,
        bankStatus(t.amount, t.allocated),
      ]),
    );
  else
    downloadCsv(
      "资金收付明细.csv",
      [
        "交易日期",
        "账户",
        "交易号",
        "项目",
        "方向",
        "对方户名",
        "金额",
        "业务单号",
        "依据",
      ],
      cash.value.map((c) => [
        c.date,
        accountName(c.accountId),
        c.transactionNo,
        store.projectName(c.projectId),
        c.direction,
        c.party,
        c.amount,
        c.source,
        c.proof,
      ]),
    );
}
onDeactivated(() => {
  accountsOpen.value = false;
  detail.value = false;
  matchOpen.value = false;
});
</script>
<template>
  <PageHeading title="资金管理" />
  <section class="card">
    <div class="card-tabs">
      <el-tabs v-model="tab"
        ><el-tab-pane label="付款任务" name="payments" /><el-tab-pane
          label="银行流水"
          name="bank" /><el-tab-pane label="资金收付" name="cash"
      /></el-tabs>
    </div>
    <QueryPanel @search="run" @reset="reset"
      ><template #actions
        ><ImportActions v-if="tab === 'bank'" kind="bank" /><el-button
          @click="accountsOpen = true"
          ><Landmark :size="14" />银行账户</el-button
        ><el-button @click="exportRows"
          ><Download :size="14" />导出</el-button
        ></template
      ><QueryField
        :label="tab === 'payments' ? '付款编号 / 用途' : '银行交易号 / 摘要'"
        ><el-input v-model="draft.keyword" clearable /></QueryField
      ><QueryField label="对方户名"
        ><el-input
          v-model="draft.party"
          clearable
          placeholder="收款人、客户或供应商" /></QueryField
      ><QueryField label="项目"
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
      ><QueryField label="银行账户"
        ><el-select v-model="draft.account" clearable placeholder="全部账户"
          ><el-option
            v-for="a in store.bankAccounts"
            :key="a.id"
            :label="a.name"
            :value="a.id" /></el-select></QueryField
      ><QueryField v-if="tab !== 'payments'" label="收支方向"
        ><el-select v-model="draft.direction" clearable placeholder="全部方向"
          ><el-option label="收入" value="收入" /><el-option
            label="支出"
            value="支出" /></el-select></QueryField
      ><QueryField
        v-if="tab !== 'cash'"
        :label="tab === 'payments' ? '支付状态' : '认领状态'"
        ><el-select v-model="draft.status" clearable placeholder="全部状态"
          ><el-option
            v-for="v in tab === 'payments'
              ? ['待确认', '已确认']
              : ['待认领', '部分认领', '已认领']"
            :key="v"
            :label="v"
            :value="v" /></el-select></QueryField
      ><QueryField :label="tab === 'payments' ? '申请日期' : '交易日期'" wide
        ><DateRangeField
          v-model="draft.dates"
          :label="tab === 'payments' ? '申请日期' : '交易日期'" /></QueryField
    ></QueryPanel>
    <template v-if="tab === 'payments'"
      ><BusinessTable :data="payments" fill table-key="treasury.payments"
        ><el-table-column
          label="付款单 / 用途"
          min-width="240"
          column-key="col.01"
          :sort-value="(row: any) => row.code"
          ><template #default="{ row }"
            ><button class="text-link cell-title" @click="show(row.id)">
              {{ row.code }}</button
            ><small class="cell-subtitle">{{ row.purpose }}</small></template
          ></el-table-column
        ><el-table-column
          prop="payee"
          label="收款人"
          width="110"
          column-key="col.02"
        /><el-table-column
          label="项目"
          min-width="200"
          column-key="col.03"
          :sort-value="(row: any) => store.projectName(row.projectId)"
          ><template #default="{ row }">{{
            store.projectName(row.projectId)
          }}</template></el-table-column
        ><el-table-column
          prop="date"
          label="申请日期"
          width="110"
          column-key="col.04"
        /><el-table-column
          label="金额"
          width="130"
          align="right"
          column-key="col.05"
          :sort-value="(row: any) => money(row.amount)"
          ><template #default="{ row }">{{
            money(row.amount)
          }}</template></el-table-column
        ><el-table-column
          label="审批状态"
          width="100"
          column-key="col.06"
          :sort-value="(row: any) => row.approvalStatus || '已通过'"
          ><template #default="{ row }">{{
            row.approvalStatus || "已通过"
          }}</template></el-table-column
        ><el-table-column
          label="支付状态"
          width="110"
          column-key="col.07"
          :sort-value="(row: any) => row.status"
          ><template #default="{ row }"
            ><StatusBadge :status="row.status" /></template></el-table-column
        ><el-table-column
          label="操作"
          width="190"
          fixed="right"
          column-key="col.08"
          ><template #default="{ row }"
            ><el-button link type="primary" @click="show(row.id)"
              >详情</el-button
            ><el-button
              v-if="store.can('treasury.confirm') && row.status === '待确认'"
              link
              type="primary"
              @click="match(undefined, row.id)"
              >关联流水确认</el-button
            ></template
          ></el-table-column
        ><template #empty><EmptyState /></template
        ><template #summary>
          <span
            >{{ payments.length }} 笔 · 待确认
            {{
              money(
                sumMoney(
                  payments
                    .filter((p) => p.status === "待确认")
                    .map((p) => p.amount),
                ),
              )
            }}</span
          ></template
        ></BusinessTable
      >
    </template>
    <template v-else-if="tab === 'bank'"
      ><BusinessTable :data="banks" fill table-key="treasury.banks"
        ><el-table-column
          label="交易号 / 摘要"
          min-width="240"
          column-key="col.01"
          :sort-value="(row: any) => row.transactionNo"
          ><template #default="{ row }"
            ><b class="cell-title">{{ row.transactionNo }}</b
            ><small class="cell-subtitle">{{ row.summary }}</small></template
          ></el-table-column
        ><el-table-column
          prop="date"
          label="交易日期"
          width="110"
          column-key="col.02"
        /><el-table-column
          label="账户"
          min-width="175"
          column-key="col.03"
          :sort-value="(row: any) => accountName(row.accountId)"
          ><template #default="{ row }">{{
            accountName(row.accountId)
          }}</template></el-table-column
        ><el-table-column
          prop="party"
          label="对方户名"
          min-width="165"
          column-key="col.04"
        /><el-table-column
          prop="direction"
          label="方向"
          width="75"
          column-key="col.05"
        /><el-table-column
          label="交易金额"
          width="130"
          align="right"
          column-key="col.06"
          :sort-value="(row: any) => money(row.amount)"
          ><template #default="{ row }">{{
            money(row.amount)
          }}</template></el-table-column
        ><el-table-column
          label="可认领金额"
          width="130"
          align="right"
          column-key="col.07"
          :sort-value="
            (row: any) => money(subtractMoney(row.amount, row.allocated))
          "
          ><template #default="{ row }">{{
            money(subtractMoney(row.amount, row.allocated))
          }}</template></el-table-column
        ><el-table-column
          label="状态"
          width="110"
          column-key="col.08"
          :sort-value="(row: any) => bankStatus(row.amount, row.allocated)"
          ><template #default="{ row }">{{
            bankStatus(row.amount, row.allocated)
          }}</template></el-table-column
        ><el-table-column
          v-if="store.can('bank.match')"
          label="操作"
          width="100"
          fixed="right"
          column-key="col.09"
          ><template #default="{ row }"
            ><el-button
              v-if="cents(row.amount) > cents(row.allocated)"
              link
              type="primary"
              @click="match(row.id)"
              >认领</el-button
            ></template
          ></el-table-column
        ><template #empty><EmptyState /></template
        ><template #summary>
          <span>共 {{ banks.length }} 笔银行流水</span></template
        ></BusinessTable
      >
    </template>
    <template v-else
      ><BusinessTable :data="cash" fill table-key="treasury.cash"
        ><el-table-column
          prop="date"
          label="交易日期"
          width="110"
          column-key="col.01"
        /><el-table-column
          label="银行交易号 / 依据"
          min-width="235"
          column-key="col.02"
          :sort-value="(row: any) => row.transactionNo || row.proof"
          ><template #default="{ row }">{{
            row.transactionNo || row.proof
          }}</template></el-table-column
        ><el-table-column
          label="账户"
          min-width="170"
          column-key="col.03"
          :sort-value="(row: any) => accountName(row.accountId)"
          ><template #default="{ row }">{{
            accountName(row.accountId)
          }}</template></el-table-column
        ><el-table-column
          prop="party"
          label="对方户名"
          min-width="170"
          column-key="col.04"
        /><el-table-column
          label="项目"
          min-width="200"
          column-key="col.05"
          :sort-value="(row: any) => store.projectName(row.projectId)"
          ><template #default="{ row }">{{
            store.projectName(row.projectId)
          }}</template></el-table-column
        ><el-table-column
          prop="direction"
          label="方向"
          width="75"
          column-key="col.06"
        /><el-table-column
          label="金额"
          width="135"
          align="right"
          column-key="col.07"
          :sort-value="(row: any) => money(row.amount)"
          ><template #default="{ row }">{{
            money(row.amount)
          }}</template></el-table-column
        ><el-table-column
          prop="source"
          label="关联业务单"
          min-width="180"
          column-key="col.08"
        /><template #empty><EmptyState /></template
        ><template #summary>
          <span>共 {{ cash.length }} 笔收付记录</span></template
        ></BusinessTable
      >
    </template>
  </section>
  <el-dialog v-model="accountsOpen" title="银行账户清单" width="780px"
    ><BusinessTable :data="store.bankAccounts" table-key="treasury.accounts"
      ><el-table-column
        prop="id"
        label="账户编号"
        width="165"
        column-key="col.01"
      /><el-table-column
        prop="name"
        label="账户名称"
        min-width="170"
        column-key="col.02"
      /><el-table-column
        prop="bank"
        label="开户行"
        width="135"
        column-key="col.03"
      /><el-table-column
        label="账号"
        min-width="175"
        column-key="col.04"
        :sort-value="
          (row: any) =>
            store.can('treasury.confirm')
              ? row.number
              : `**** ${row.number.slice(-4)}`
        "
        ><template #default="{ row }">{{
          store.can("treasury.confirm")
            ? row.number
            : `**** ${row.number.slice(-4)}`
        }}</template></el-table-column
      ></BusinessTable
    ></el-dialog
  >
  <el-drawer v-model="detail" title="付款任务详情" size="680px"
    ><template v-if="selected"
      ><h2>{{ selected.code }}</h2>
      <div class="detail-kpis">
        <div class="detail-kpi">
          <small>待支付金额</small><b>{{ money(selected.amount) }}</b>
        </div>
        <div class="detail-kpi">
          <small>支付状态</small><b>{{ selected.status }}</b>
        </div>
      </div>
      <dl class="detail-list">
        <dt>收款人</dt>
        <dd>{{ selected.payee }}</dd>
        <dt>项目</dt>
        <dd>{{ store.projectName(selected.projectId) }}</dd>
        <dt>付款用途</dt>
        <dd>{{ selected.purpose }}</dd>
        <dt>来源单据</dt>
        <dd>
          <RouterLink
            v-if="selected.expenseId"
            :to="`/expenses?detail=${selected.expenseId}`"
            >查看费用报销单</RouterLink
          ><span v-else>—</span>
        </dd>
        <dt>申请日期</dt>
        <dd>{{ selected.date }}</dd>
        <dt>审批状态</dt>
        <dd>{{ selected.approvalStatus || "已通过" }}</dd>
        <dt>付款账户</dt>
        <dd>{{ accountName(selected.accountId) }}</dd>
        <dt>实际付款日期</dt>
        <dd>{{ selected.paidAt || "—" }}</dd>
        <dt>银行交易号</dt>
        <dd>{{ selected.bankTransactionNo || "—" }}</dd>
        <dt>付款依据</dt>
        <dd>{{ selected.proof || "尚未关联银行流水" }}</dd>
      </dl></template
    ><template #footer
      ><el-button @click="detail = false">关闭</el-button
      ><el-button
        v-if="selected?.status === '待确认' && store.can('treasury.confirm')"
        type="primary"
        @click="match(undefined, selected!.id)"
        >关联银行流水确认实付</el-button
      ></template
    ></el-drawer
  ><BankMatchDialog
    v-model="matchOpen"
    :bank-id="matchBankId"
    :target-type="matchType"
    :target-id="matchTarget"
  />
</template>
