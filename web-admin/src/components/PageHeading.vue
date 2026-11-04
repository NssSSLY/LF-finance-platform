<script setup lang="ts">
defineProps<{ title: string; description?: string; eyebrow?: string }>();
</script>
<template>
  <div class="page-heading page-identity visually-hidden">
    <h1>{{ title }}</h1>
  </div>
</template>
