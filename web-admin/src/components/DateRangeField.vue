<script setup lang="ts">
import type { DateRange } from "../composables/query";
const model = defineModel<DateRange>({ required: true });
defineProps<{ label?: string }>();
</script>
<template>
  <el-date-picker
    v-model="model"
    type="daterange"
    value-format="YYYY-MM-DD"
    start-placeholder="开始日期"
    end-placeholder="结束日期"
    range-separator="至"
    :aria-label="label || '日期范围'"
    clearable
  />
</template>
