<script setup lang="ts">
import { computed } from "vue";
import type { RequirementPage } from "../services/requirements";
import { fieldKind } from "../services/requirements";
import { moduleOptions } from "../services/module-pages";
import FileAttachments from "./FileAttachments.vue";
const props = defineProps<{
  label: string;
  page: RequirementPage;
  filter?: boolean;
  disabled?: boolean;
}>();
const model = defineModel<any>();
const kind = computed(() =>
  /附件|照片|图片/.test(props.label) && !props.filter
    ? "attachment"
    : fieldKind(props.label, props.filter),
);
const options = computed(() => moduleOptions(props.label, props.page));
</script>
<template>
  <el-select
    v-if="kind === 'select'"
    v-model="model"
    filterable
    clearable
    :allow-create="!options.length"
    :disabled="disabled"
    :placeholder="filter ? '全部' : '请选择'"
    :aria-label="label"
    ><el-option
      v-for="v in options"
      :key="v"
      :label="v"
      :value="v" /></el-select
  ><el-date-picker
    v-else-if="kind === 'daterange'"
    v-model="model"
    type="daterange"
    value-format="YYYY-MM-DD"
    start-placeholder="开始日期"
    end-placeholder="结束日期"
    range-separator="至"
    :disabled="disabled"
    :aria-label="label"
  /><el-date-picker
    v-else-if="['date', 'month', 'year'].includes(kind)"
    v-model="model"
    :type="kind as 'date' | 'month' | 'year'"
    :value-format="
      kind === 'month' ? 'YYYY-MM' : kind === 'year' ? 'YYYY' : 'YYYY-MM-DD'
    "
    :disabled="disabled"
    placeholder="请选择"
    :aria-label="label"
  /><FileAttachments
    v-else-if="kind === 'attachment'"
    :model-value="Array.isArray(model) ? model : []"
    :readonly="disabled"
    @update:model-value="model = $event"
  /><el-input
    v-else
    v-model="model"
    :type="kind === 'textarea' ? 'textarea' : 'text'"
    :rows="3"
    :inputmode="kind === 'money' || kind === 'number' ? 'decimal' : undefined"
    :disabled="disabled"
    :placeholder="
      kind === 'money'
        ? '0.00'
        : filter
          ? '请输入查询内容'
          : /Secret|Token|AES/.test(label)
            ? '填写受控引用名称'
            : '请输入'
    "
    :aria-label="label"
    clearable
  />
</template>
