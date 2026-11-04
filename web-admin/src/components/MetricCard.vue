<script setup lang="ts">
import { ArrowUpRight, ArrowDownRight } from "@lucide/vue";
defineProps<{
  label: string;
  value: string | number;
  unit?: string;
  note?: string;
  trend?: string;
  down?: boolean;
  color?: string;
}>();
</script>
<template>
  <article class="metric-card">
    <div class="metric-top">
      <span>{{ label }}</span
      ><span class="metric-icon" :class="color || 'blue'"><slot /></span>
    </div>
    <div class="metric-value">
      {{ value }}<small v-if="unit">{{ unit }}</small>
    </div>
    <div class="metric-foot">
      <span
        v-if="trend"
        :class="['metric-trend', down ? 'negative' : 'positive']"
        ><component :is="down ? ArrowDownRight : ArrowUpRight" :size="13" />{{
          trend
        }}</span
      ><span>{{ note }}</span>
    </div>
  </article>
</template>
