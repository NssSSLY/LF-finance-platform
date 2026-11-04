<script setup lang="ts">
import { FolderSearch } from "@lucide/vue";
withDefaults(defineProps<{ title?: string; description?: string }>(), {
  title: "暂无匹配记录",
  description: "试试调整筛选条件，或新建一条记录。",
});
</script>
<template>
  <div class="empty-state">
    <span><FolderSearch :size="30" /></span><strong>{{ title }}</strong>
    <p>{{ description }}</p>
    <slot />
  </div>
</template>
