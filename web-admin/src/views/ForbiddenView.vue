<script setup lang="ts">
import { ShieldAlert } from "@lucide/vue";
</script>
<template>
  <section class="card forbidden-view">
    <ShieldAlert :size="42" />
    <h1>无访问权限</h1>
    <p>当前账号未获授权查看此页面，请联系权限管理员。</p>
    <RouterLink to="/"
      ><el-button type="primary">返回个人工作台</el-button></RouterLink
    >
  </section>
</template>
