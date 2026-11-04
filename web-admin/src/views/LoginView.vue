<script setup lang="ts">
import { ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import { useBackendSession } from "../stores/backend-session";
const username = ref(""),
  password = ref(""),
  busy = ref(false),
  session = useBackendSession(),
  router = useRouter(),
  route = useRoute();
async function login() {
  if (!username.value || !password.value) return;
  busy.value = true;
  try {
    await session.login(username.value.trim(), password.value);
    password.value = "";
    const next = String(route.query.redirect || "/projects");
    await router.replace(
      next.startsWith("/") && !next.startsWith("//") && next !== "/login"
        ? next
        : "/projects",
    );
  } catch (e) {
    ElMessage.error((e as Error).message);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <main class="login-screen">
    <div class="login-card">
      <img src="/leadflight-logo.png" alt="领飞科技 LEADFLIGHT" />
      <h1>财务协同平台</h1>
      <p>登录你的工作账号</p>
      <el-form label-position="top" @submit.prevent="login"
        ><el-form-item label="账号"
          ><el-input
            v-model="username"
            autocomplete="username"
            placeholder="请输入账号"
            aria-label="账号" /></el-form-item
        ><el-form-item label="密码"
          ><el-input
            v-model="password"
            type="password"
            show-password
            autocomplete="current-password"
            placeholder="请输入密码"
            aria-label="密码" /></el-form-item
        ><el-button
          type="primary"
          native-type="submit"
          :loading="busy"
          :disabled="!username || !password"
          >登录</el-button
        ></el-form
      >
    </div>
  </main>
</template>
<style scoped>
.login-screen {
  height: 100dvh;
  display: grid;
  place-items: center;
  background:
    radial-gradient(ellipse at 20% 10%, #eaf2ff 0, transparent 60%), #f5f7fb;
  padding: 20px;
}
.login-card {
  width: 390px;
  max-width: 100%;
  padding: 30px 36px 36px;
  border-radius: 14px;
  background: white;
  box-shadow: 0 12px 60px #253d5b12;
  border: 1px solid #e9edf4;
}
.login-card > img {
  display: block;
  width: 150px;
  margin: 0 auto 18px;
}
.login-card h1 {
  text-align: center;
  font-size: 21px;
}
.login-card > p {
  text-align: center;
  color: #9aa6b6;
  font-size: 12px;
  margin: 10px 0 28px;
}
.login-card .el-button {
  width: 100%;
  height: 38px;
  margin-top: 6px;
}
</style>
