<script setup lang="ts">
defineProps<{ label: string; wide?: boolean }>();
</script>
<template>
  <label class="query-field" :class="{ 'query-wide': wide }"
    ><span>{{ label }}</span
    ><slot
  /></label>
</template>
