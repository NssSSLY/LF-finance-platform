<script setup lang="ts">
import { nextTick, ref, watch } from "vue";
import {
  Home,
  X,
  ChevronDown,
  RotateCw,
  XCircle,
  ArrowLeftToLine,
  ArrowRightToLine,
} from "@lucide/vue";
import type { WorkspaceTab, TabAction } from "../services/tab-policy";
const props = defineProps<{ tabs: WorkspaceTab[]; active: string }>();
const emit = defineEmits<{
  navigate: [string];
  close: [string, TabAction];
  refresh: [string];
}>();
const strip = ref<HTMLElement>();
function command(action: string, path: string) {
  if (action === "refresh") emit("refresh", path);
  else emit("close", path, action as TabAction);
}
watch(
  () => props.active,
  async () => {
    await nextTick();
    strip.value
      ?.querySelector<HTMLElement>("[aria-selected=true]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  },
);
</script>
<template>
  <div class="workspace-tabs">
    <div
      ref="strip"
      class="workspace-tab-strip"
      role="tablist"
      aria-label="已打开页面"
    >
      <div
        v-for="tab in tabs"
        :key="tab.id"
        class="workspace-tab"
        role="tab"
        tabindex="0"
        :aria-label="tab.title"
        :aria-selected="active === tab.path"
        :class="{ active: active === tab.path }"
        @click="emit('navigate', tab.fullPath)"
        @keydown.enter="emit('navigate', tab.fullPath)"
      >
        <el-dropdown
          trigger="contextmenu"
          :trigger-keys="[]"
          :tabindex="-1"
          @command="command(String($event), tab.path)"
          ><div class="workspace-tab-content">
            <Home v-if="tab.pinned" :size="13" /><span>{{ tab.title }}</span
            ><button
              v-if="!tab.pinned"
              class="tab-close"
              :aria-label="`关闭${tab.title}`"
              @click.stop="emit('close', tab.path, 'current')"
            >
              <X :size="12" />
            </button>
          </div>
          <template #dropdown
            ><el-dropdown-menu
              ><el-dropdown-item command="refresh">刷新当前页</el-dropdown-item
              ><el-dropdown-item command="current" :disabled="tab.pinned"
                >关闭当前页</el-dropdown-item
              ><el-dropdown-item command="others">关闭其他页</el-dropdown-item
              ><el-dropdown-item command="all">关闭所有页</el-dropdown-item
              ><el-dropdown-item divided command="left"
                >关闭左侧页</el-dropdown-item
              ><el-dropdown-item command="right"
                >关闭右侧页</el-dropdown-item
              ></el-dropdown-menu
            ></template
          ></el-dropdown
        >
      </div>
    </div>
    <el-dropdown trigger="click" @command="command(String($event), active)"
      ><button class="tab-actions" aria-label="页面标签操作">
        <ChevronDown :size="16" /></button
      ><template #dropdown
        ><el-dropdown-menu
          ><el-dropdown-item command="refresh"
            ><RotateCw :size="14" />刷新当前页</el-dropdown-item
          ><el-dropdown-item command="current" :disabled="active === '/'"
            ><X :size="14" />关闭当前页</el-dropdown-item
          ><el-dropdown-item command="others"
            ><XCircle :size="14" />关闭其他页</el-dropdown-item
          ><el-dropdown-item command="all"
            ><XCircle :size="14" />关闭所有页</el-dropdown-item
          ><el-dropdown-item divided command="left"
            ><ArrowLeftToLine :size="14" />关闭左侧页</el-dropdown-item
          ><el-dropdown-item command="right"
            ><ArrowRightToLine :size="14" />关闭右侧页</el-dropdown-item
          ></el-dropdown-menu
        ></template
      ></el-dropdown
    >
  </div>
</template>
