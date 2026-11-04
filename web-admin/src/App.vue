<script setup lang="ts">
import {
  computed,
  ref,
  onMounted,
  onBeforeUnmount,
  watch,
  defineComponent,
  cloneVNode,
  type VNode,
  type PropType,
} from "vue";
import { useRoute, useRouter } from "vue-router";
import {
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Bell,
  ChevronRight,
  Menu,
  FileText,
  ArrowUpRight,
  UserRound,
  Home,
} from "@lucide/vue";
import { visibleMenus, pageByPath, systemPages } from "./navigation/catalogue";
import { useWorkspace } from "./stores/workspace";
import { useNavigation } from "./stores/navigation";
import type { TabAction } from "./services/tab-policy";
import MenuBranch from "./components/MenuBranch.vue";
import WorkspaceTabs from "./components/WorkspaceTabs.vue";
import { useMenuUsage } from "./stores/menu-usage";
import { backendEnabled } from "./services/backend-api";
import { useBackendSession } from "./stores/backend-session";
const store = useWorkspace();
const navigation = useNavigation();
const usage = useMenuUsage();
const session = useBackendSession();
const route = useRoute();
const router = useRouter();
const mobileOpen = ref(false);
const searchOpen = ref(false);
const profileOpen = ref(false);
const query = ref("");
const small = ref(false);
const menu = ref<any>();
const menus = computed(() => {
  const nodes = visibleMenus(store.can);
  if (!backendEnabled) return nodes;
  function allowed(items: typeof nodes): typeof nodes {
    return items.flatMap((n) =>
      n.children
        ? allowed(n.children).length
          ? [{ ...n, children: allowed(n.children) }]
          : []
        : session.user?.pages.includes(n.pageId || "")
          ? [n]
          : [],
    );
  }
  return allowed(nodes);
});
const collapsed = computed(() => navigation.collapsed && !small.value);
const current = computed(() => pageByPath(route.path));
const activeTab = computed(() =>
  navigation.tabs.find((t) => t.path === route.path),
);
const cacheNames = computed(() => navigation.tabs.map((t) => t.id));
const frames = new Map<string, any>();
function frame(id: string) {
  if (!frames.has(id))
    frames.set(
      id,
      defineComponent({
        name: id,
        props: { view: { type: Object as PropType<VNode>, required: true } },
        setup: (props) => () => cloneVNode(props.view),
      }),
    );
  return frames.get(id);
}
watch(
  () => navigation.tabs.map((t) => t.id),
  (ids) => {
    for (const id of frames.keys()) if (!ids.includes(id)) frames.delete(id);
  },
);
watch(
  () => route.fullPath,
  () => {
    navigation.prune(store.can);
    navigation.open(route.path, route.fullPath);
    for (const p of current.value?.parents || []) menu.value?.open(p.id);
  },
  { immediate: true },
);
const searchResults = computed(() => {
  const q = query.value.trim().toLowerCase();
  return [
    ...systemPages
      .filter(
        (p) =>
          (!p.permission || store.can(p.permission)) &&
          (!backendEnabled || session.user?.pages.includes(p.id)),
      )
      .map((p) => ({
        title: p.title,
        subtitle: p.parents.map((n) => n.title).join(" / "),
        path: p.path,
      })),
    ...(store.can("project.read")
      ? store.projects.map((p) => ({
          title: p.name,
          subtitle: p.code,
          path: `/projects?detail=${p.id}`,
        }))
      : []),
    ...store.expenses.map((e) => ({
      title: e.title,
      subtitle: e.code,
      path: `/expenses?detail=${e.id}`,
    })),
  ]
    .filter((r) => !q || `${r.title}${r.subtitle}`.toLowerCase().includes(q))
    .slice(0, 12);
});
function navigate(path: string) {
  usage.record(store.currentUser.id, path);
  router.push(path);
  mobileOpen.value = false;
  searchOpen.value = false;
}
function menuSelected(path: string) {
  usage.record(store.currentUser.id, path);
  mobileOpen.value = false;
}
function breadcrumbClick(event: MouseEvent) {
  const link = (event.target as HTMLElement).closest("a");
  if (link)
    usage.record(store.currentUser.id, link.getAttribute("href") || "/");
}
function close(path: string, action: TabAction) {
  const next = navigation.close(route.path, path, action);
  if (next !== route.fullPath) router.push(next);
}
function refresh(path: string) {
  navigation.refresh(path);
}
function toggle() {
  if (small.value) mobileOpen.value = !mobileOpen.value;
  else navigation.toggle();
}
const shortcut = (e: KeyboardEvent) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    searchOpen.value = true;
  }
};
const resize = () => {
  small.value = window.innerWidth <= 768;
  if (!small.value) mobileOpen.value = false;
};
onMounted(() => {
  window.addEventListener("backend-session-expired", expireSession);
  resize();
  document.addEventListener("keydown", shortcut);
  window.addEventListener("resize", resize);
});
onBeforeUnmount(() => {
  window.removeEventListener("backend-session-expired", expireSession);
  document.removeEventListener("keydown", shortcut);
  window.removeEventListener("resize", resize);
});
function expireSession() {
  if (backendEnabled && route.path !== "/login") {
    session.expire();
    router.replace({ path: "/login", query: { redirect: route.fullPath } });
  }
}
async function logout() {
  await session.logout();
  profileOpen.value = false;
  await router.replace("/login");
}
</script>
<template>
  <RouterView v-if="route.path === '/login'" />
  <div
    v-else
    class="app-layout business-shell"
    :class="{ 'sidebar-collapsed': collapsed }"
  >
    <button
      v-if="mobileOpen"
      class="sidebar-mask"
      aria-label="关闭导航"
      @click="mobileOpen = false"
    ></button>
    <aside class="sidebar" :class="{ open: mobileOpen }">
      <RouterLink to="/" class="brand" aria-label="领飞科技 财务协同平台首页"
        ><img
          :src="
            collapsed ? '/favicon.svg?v=leadflight' : '/leadflight-logo.png'
          "
          :class="collapsed ? 'brand-symbol' : 'brand-lockup'"
          alt="领飞科技 LEADFLIGHT" /></RouterLink
      ><button
        class="sidebar-search"
        :class="{ compact: collapsed }"
        aria-label="搜索菜单与单据"
        @click="searchOpen = true"
      >
        <Search :size="16" /><template v-if="!collapsed"
          ><span>搜索菜单与单据</span><kbd>Ctrl K</kbd></template
        >
      </button>
      <nav aria-label="主导航" class="system-navigation">
        <el-menu
          ref="menu"
          router
          :default-active="route.path"
          :collapse="collapsed"
          :collapse-transition="false"
          :default-openeds="navigation.expanded"
          @open="navigation.expand($event, true)"
          @close="navigation.expand($event, false)"
          @select="menuSelected"
          ><MenuBranch v-for="node in menus" :key="node.id" :node="node"
        /></el-menu>
      </nav>
      <div class="sidebar-bottom">
        <button
          class="sidebar-collapse"
          :aria-label="collapsed ? '展开侧栏' : '收起侧栏'"
          @click="toggle"
        >
          <PanelLeftOpen v-if="collapsed" :size="17" /><PanelLeftClose
            v-else
            :size="17"
          /><span v-if="!collapsed">收起菜单</span>
        </button>
      </div>
    </aside>
    <section class="main-shell">
      <header class="topbar">
        <div class="topbar-left">
          <button
            class="icon-button shell-menu-toggle"
            :aria-label="
              small ? '打开导航' : collapsed ? '展开侧栏' : '收起侧栏'
            "
            @click="toggle"
          >
            <Menu v-if="small" :size="19" /><PanelLeftOpen
              v-else-if="collapsed"
              :size="18"
            /><PanelLeftClose v-else :size="18" /></button
          ><el-breadcrumb
            separator="/"
            class="system-breadcrumb"
            @click="breadcrumbClick"
            ><el-breadcrumb-item :to="{ path: '/' }"
              ><Home :size="13" /><span class="breadcrumb-home"
                >首页</span
              ></el-breadcrumb-item
            ><el-breadcrumb-item
              v-for="p in current?.parents || []"
              :key="p.id"
              :to="{ path: p.path }"
              >{{ p.title }}</el-breadcrumb-item
            ><el-breadcrumb-item :to="{ path: route.path }">{{
              current?.title || "访问受限"
            }}</el-breadcrumb-item></el-breadcrumb
          >
        </div>
        <div class="topbar-right">
          <el-select
            v-if="store.allowedEntities.length > 1"
            v-model="store.entity"
            aria-label="法人主体"
            class="entity-select"
            ><el-option label="全部法人主体" value="all" /><el-option
              v-for="e in store.allowedEntities"
              :key="e.id"
              :label="e.name"
              :value="e.id" /></el-select
          ><span v-else class="single-entity">{{
            store.allowedEntities[0]?.name
          }}</span
          ><span class="topbar-divider"></span
          ><el-popover placement="bottom-end" :width="340" trigger="click"
            ><template #reference
              ><button
                class="icon-button notification-button"
                aria-label="待办通知"
              >
                <Bell :size="19" /><i v-if="store.myTasks.length"></i></button
            ></template>
            <div class="notification-content">
              <h3>
                我的待办 <span>{{ store.myTasks.length }}</span>
              </h3>
              <button
                v-for="task in store.myTasks.slice(0, 5)"
                :key="task.id"
                @click="navigate(task.path)"
              >
                <span class="soft-icon blue"><FileText :size="18" /></span
                ><span
                  ><b>{{ task.title }}</b
                  ><small>{{ task.node }} · {{ task.code }}</small></span
                ><ChevronRight :size="15" />
              </button>
              <p v-if="!store.myTasks.length" class="muted">暂无待处理事项</p>
            </div></el-popover
          ><button class="user-profile" @click="profileOpen = true">
            <span class="avatar avatar-blue">{{
              store.currentUser.name.slice(0, 1)
            }}</span
            ><span class="user-name">{{ store.currentUser.name }}</span>
          </button>
        </div>
      </header>
      <WorkspaceTabs
        :tabs="navigation.tabs"
        :active="route.path"
        @navigate="navigate"
        @close="close"
        @refresh="refresh"
      />
      <div v-if="store.persistenceError" class="storage-warning" role="alert">
        数据未能保存，请检查浏览器存储空间及存储权限。
      </div>
      <main
        class="page-main"
        :class="{
          'workbench-main': route.path === '/',
          'board-main': [
            '/boards/overview',
            '/boards/projects',
            '/reports',
          ].includes(route.path),
        }"
      >
        <RouterView v-slot="{ Component }"
          ><KeepAlive :include="cacheNames"
            ><component
              v-if="Component && activeTab"
              :is="frame(activeTab.id)"
              :key="activeTab.id"
              :view="Component" /></KeepAlive
          ><component
            v-if="Component && !activeTab && !current"
            :is="Component"
        /></RouterView>
      </main>
      <footer class="app-footer">
        <span>领飞财务协同</span><span>{{ store.currentUser.department }}</span>
      </footer>
    </section>
    <el-dialog
      v-model="searchOpen"
      title="搜索菜单与单据"
      width="600px"
      class="search-dialog"
      ><el-input
        v-model="query"
        autofocus
        clearable
        placeholder="输入菜单、项目名称或单据编号"
        ><template #prefix><Search :size="17" /></template
      ></el-input>
      <div class="search-results">
        <button
          v-for="r in searchResults"
          :key="r.path"
          @click="navigate(r.path)"
        >
          <span class="soft-icon blue"><FileText :size="17" /></span
          ><span
            ><b>{{ r.title }}</b
            ><small>{{ r.subtitle }}</small></span
          ><ArrowUpRight :size="15" />
        </button>
        <p v-if="!searchResults.length" class="muted">没有找到匹配内容</p>
      </div></el-dialog
    ><el-dialog v-model="profileOpen" title="我的账号" width="540px"
      ><div class="drawer-heading">
        <span class="soft-icon large blue"><UserRound :size="25" /></span>
        <div>
          <h2>{{ store.currentUser.name }}</h2>
          <p class="muted">{{ store.currentUser.employeeCode }}</p>
        </div>
      </div>
      <dl class="detail-list">
        <dt>部门</dt>
        <dd>{{ store.currentUser.department }}</dd>
        <dt>角色</dt>
        <dd>{{ store.roleNames }}</dd>
        <dt>法人范围</dt>
        <dd>{{ store.allowedEntities.map((e) => e.name).join("、") }}</dd>
      </dl>
      <template v-if="backendEnabled" #footer
        ><el-button @click="logout">退出登录</el-button></template
      ></el-dialog
    >
  </div>
</template>
