<script setup lang="ts">
import { computed } from "vue";
const props = defineProps<{ status: string; dot?: boolean }>();
const tone = computed(() => {
  if (
    [
      "已完成",
      "已确认",
      "已结项",
      "已同意",
      "SUCCEEDED",
      "已启用",
      "正常",
      "已结清",
    ].includes(props.status)
  )
    return "green";
  if (
    [
      "待复核",
      "待付款",
      "待确认",
      "待结项",
      "RETRY_WAIT",
      "库存预警",
      "迟到",
    ].includes(props.status)
  )
    return "orange";
  if (
    [
      "已退回",
      "已拒绝",
      "QUARANTINED",
      "已逾期",
      "未映射",
      "存储异常",
    ].includes(props.status)
  )
    return "red";
  if (["进行中", "已关联", "公司仓", "项目仓", "处理中"].includes(props.status))
    return "blue";
  return "gray";
});
const label = computed(
  () =>
    ({ SUCCEEDED: "处理成功", RETRY_WAIT: "等待重试", QUARANTINED: "已隔离" })[
      props.status
    ] || props.status,
);
</script>
<template>
  <span class="status-badge" :class="tone"
    ><i v-if="dot !== false"></i>{{ label }}</span
  >
</template>
