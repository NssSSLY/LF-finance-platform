<script setup lang="ts">
import {
  LayoutDashboard,
  FolderKanban,
  FileText,
  ShoppingCart,
  ReceiptText,
  ArrowLeftRight,
  Wallet,
  BookOpen,
  Landmark,
  ChartNoAxesCombined,
  Percent,
  Package,
  Building2,
  Settings2,
} from "@lucide/vue";
import type { MenuNode } from "../navigation/catalogue";
defineProps<{ node: MenuNode }>();
const icons: Record<string, any> = {
  dashboard: LayoutDashboard,
  project: FolderKanban,
  contract: FileText,
  purchase: ShoppingCart,
  expense: ReceiptText,
  ledger: ArrowLeftRight,
  treasury: Wallet,
  invoice: FileText,
  accounting: BookOpen,
  asset: Landmark,
  report: ChartNoAxesCombined,
  tax: Percent,
  inventory: Package,
  master: Building2,
  settings: Settings2,
};
</script>
<template>
  <el-sub-menu v-if="node.children" :index="node.id" :data-menu="node.id"
    ><template #title
      ><el-icon
        ><component
          :is="icons[node.icon]"
          :size="18"
          :stroke-width="1.7" /></el-icon
      ><span>{{ node.title }}</span></template
    ><MenuBranch
      v-for="child in node.children"
      :key="child.id"
      :node="child" /></el-sub-menu
  ><el-menu-item v-else :index="node.path!" :data-page-id="node.pageId"
    ><span class="menu-leaf-dot"></span
    ><template #title>{{ node.title }}</template></el-menu-item
  >
</template>
