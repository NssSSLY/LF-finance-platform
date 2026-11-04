<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { useWorkspace } from "../stores/workspace";
import { cents, decimal, subtractMoney, money } from "../utils/money";
const open = defineModel<boolean>({ default: false });
const props = defineProps<{
  bankId?: string;
  targetType?: "payment" | "ledger";
  targetId?: string;
}>();
const emit = defineEmits<{ matched: [] }>();
const store = useWorkspace();
const bank = ref("");
const type = ref<"payment" | "ledger">("payment");
const target = ref("");
const amount = ref("");
const tx = computed(() =>
  store.bankTransactions.find((t) => t.id === bank.value),
);
const account = computed(() =>
  store.bankAccounts.find((a) => a.id === tx.value?.accountId),
);
const candidates = computed(() => {
  if (!tx.value) return [];
  const matches = (projectId: string, party: string, direction: string) =>
    store.projects.some(
      (p) => p.id === projectId && p.entityId === account.value?.entityId,
    ) &&
    party === tx.value!.party &&
    direction === tx.value!.direction;
  return type.value === "payment"
    ? store.payments
        .filter(
          (p) =>
            p.status === "待确认" &&
            matches(p.projectId, p.payee, "支出") &&
            store.state.expenses.find((e) => e.id === p.expenseId)
              ?.reviewedBy !== store.currentUser.id,
        )
        .map((p) => ({
          id: p.id,
          label: `${p.code} · ${p.payee} · ${money(p.amount)}`,
          remaining: p.amount,
        }))
    : store.ledger
        .filter(
          (l) =>
            cents(l.amount) > cents(l.settled) &&
            matches(l.projectId, l.party, l.kind === "应收" ? "收入" : "支出"),
        )
        .map((l) => ({
          id: l.id,
          label: `${l.code} · ${l.party} · ${money(subtractMoney(l.amount, l.settled))}`,
          remaining: subtractMoney(l.amount, l.settled),
        }));
});
function suggest() {
  const row = candidates.value.find((c) => c.id === target.value);
  if (!row || !tx.value) {
    amount.value = "";
    return;
  }
  amount.value = decimal(
    cents(row.remaining) <
      cents(subtractMoney(tx.value.amount, tx.value.allocated))
      ? cents(row.remaining)
      : cents(subtractMoney(tx.value.amount, tx.value.allocated)),
  );
}
watch(open, (v) => {
  if (v) {
    bank.value = props.bankId || "";
    type.value = props.targetType || "payment";
    target.value = props.targetId || "";
    suggest();
  }
});
watch(bank, () => {
  if (!candidates.value.some((c) => c.id === target.value))
    target.value = props.targetId || "";
  suggest();
});
watch([type, target], suggest);
function confirm() {
  try {
    if (!bank.value || !target.value)
      throw new Error("请选择银行流水和目标业务单");
    store.matchBank(bank.value, type.value, target.value, amount.value);
    ElMessage.success("银行流水已认领，业务单及资金记录已更新");
    open.value = false;
    emit("matched");
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}
</script>
<template>
  <el-dialog
    v-model="open"
    title="认领银行流水"
    width="660px"
    :close-on-click-modal="false"
    ><el-form label-position="top"
      ><el-form-item label="银行流水 *"
        ><el-select
          v-model="bank"
          filterable
          :disabled="!!bankId"
          placeholder="选择未完全认领的流水"
          ><el-option
            v-for="t in store.bankTransactions.filter(
              (t) => cents(t.amount) > cents(t.allocated),
            )"
            :key="t.id"
            :label="`${t.date} · ${t.transactionNo} · ${t.party} · ${t.direction} ${money(subtractMoney(t.amount, t.allocated))}`"
            :value="t.id" /></el-select
      ></el-form-item>
      <dl v-if="tx" class="detail-list compact">
        <dt>付款 / 收款账户</dt>
        <dd>{{ account?.name }}</dd>
        <dt>对方户名</dt>
        <dd>{{ tx.party }}</dd>
        <dt>可认领金额</dt>
        <dd>{{ money(subtractMoney(tx.amount, tx.allocated)) }}</dd>
      </dl>
      <el-form-item label="业务类型"
        ><el-radio-group v-model="type" :disabled="!!targetType"
          ><el-radio-button v-if="store.can('treasury.confirm')" value="payment"
            >付款任务</el-radio-button
          ><el-radio-button value="ledger"
            >往来核销</el-radio-button
          ></el-radio-group
        ></el-form-item
      ><el-form-item label="目标业务单 *"
        ><el-select
          v-model="target"
          filterable
          :disabled="!!targetId"
          placeholder="同法人、同户名、同收支方向"
          ><el-option
            v-for="r in candidates"
            :key="r.id"
            :label="r.label"
            :value="r.id" /></el-select></el-form-item
      ><el-form-item label="本次认领金额（元）*"
        ><el-input
          v-model="amount"
          inputmode="decimal"
          :disabled="type === 'payment'"
      /></el-form-item>
      <p class="field-help">
        付款任务按整笔申请金额确认；往来可分次核销。核销以本次选定的银行流水为依据。
      </p></el-form
    ><template #footer
      ><el-button @click="open = false">取消</el-button
      ><el-button
        type="primary"
        :disabled="!bank || !target || !store.can('bank.match')"
        @click="confirm"
        >确认认领</el-button
      ></template
    ></el-dialog
  >
</template>
