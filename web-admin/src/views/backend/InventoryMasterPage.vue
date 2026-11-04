<script setup lang="ts">
import { ref, computed } from "vue";
import { useRoute } from "vue-router";
import { ElMessage } from "element-plus";
import { Plus } from "@lucide/vue";
import { useWorkspace } from "../../stores/workspace";
import { useBackendSession } from "../../stores/backend-session";
import { useQuery, type DateRange } from "../../composables/query";
import { request, send } from "../../services/backend-api";
import { options, inventoryTypes } from "../../services/inventory-api";
import PageHeading from "../../components/PageHeading.vue";
import QueryPanel from "../../components/QueryPanel.vue";
import QueryField from "../../components/QueryField.vue";
import DateRangeField from "../../components/DateRangeField.vue";
import InventoryGrid from "../../components/InventoryGrid.vue";
const view =
    String(useRoute().meta.pageId) === "UI-065" ? "warehouses" : "materials",
  warehouse = view === "warehouses",
  store = useWorkspace(),
  session = useBackendSession();
const { draft, applied, run, reset } = useQuery({
  keyword: "",
  type: "",
  dates: null as DateRange,
});
const version = ref(0);
const query = computed(() => ({
  keyword: applied.value.keyword,
  ...(warehouse
    ? {
        entityId: store.entity === "all" ? "" : store.entity,
        type: applied.value.type,
      }
    : {}),
  from: applied.value.dates?.[0],
  to: applied.value.dates?.[1],
}));
const queryKey = computed(() => JSON.stringify([query.value, version.value]));
const open = ref(false),
  saving = ref(false),
  form = ref<any>({}),
  projects = ref<any[]>([]);
async function searchProjects(k = "") {
  projects.value = await options("projects", k);
}
async function edit(row?: any) {
  try {
    if (warehouse) {
      await searchProjects();
      if (row) {
        const data = await request(`/api/inventory/warehouses/${row.id}`);
        form.value = {
          ...data.warehouse,
          entityId: data.warehouse.legalEntityId,
          userIds: data.userIds,
          expectedRevision: data.warehouse.revision,
        };
      } else
        form.value = {
          code: "",
          name: "",
          entityId:
            store.entity === "all" ? session.user!.entityIds[0] : store.entity,
          warehouseType: "COMPANY",
          projectId: null,
          managerId: session.user!.id,
          userIds: [session.user!.id],
          enabled: true,
          frozen: false,
        };
    } else
      form.value = row
        ? { ...row, expectedRevision: row.revision }
        : {
            code: "",
            name: "",
            category: "",
            unit: "",
            kind: "CONSUMABLE",
            enabled: true,
          };
    open.value = true;
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}
async function save() {
  saving.value = true;
  try {
    const f = form.value;
    const body = warehouse
      ? {
          code: f.code,
          name: f.name,
          entityId: f.entityId,
          warehouseType: f.warehouseType,
          projectId: f.warehouseType === "PROJECT" ? f.projectId : null,
          managerId: f.managerId,
          userIds: f.userIds,
          enabled: f.enabled,
          frozen: f.frozen,
          expectedRevision: f.id ? f.expectedRevision : undefined,
        }
      : {
          code: f.code,
          name: f.name,
          category: f.category,
          unit: f.unit,
          kind: f.kind,
          enabled: f.enabled,
          expectedRevision: f.id ? f.expectedRevision : undefined,
        };
    await send(
      `/api/inventory/${view}${f.id ? "/" + f.id : ""}`,
      f.id ? "PUT" : "POST",
      body,
    );
    open.value = false;
    version.value++;
    ElMessage.success("档案已保存");
  } catch (e) {
    ElMessage.error((e as Error).message);
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <PageHeading :title="warehouse ? '仓库档案' : '物料档案'" />
  <section class="card">
    <QueryPanel
      @search="
        run();
        version++;
      "
      @reset="
        reset();
        version++;
      "
      ><QueryField :label="warehouse ? '仓库 / 编码' : '物料 / 编码'"
        ><el-input
          v-model="draft.keyword"
          clearable
          placeholder="名称、编码" /></QueryField
      ><QueryField v-if="warehouse" label="仓库类型"
        ><el-select v-model="draft.type" clearable placeholder="全部类型"
          ><el-option value="COMPANY" label="公司仓" /><el-option
            value="PROJECT"
            label="项目仓" /></el-select></QueryField
      ><QueryField label="更新时间" wide
        ><DateRangeField v-model="draft.dates" /></QueryField
      ><template #actions
        ><el-button
          v-if="store.can('inventory.manage')"
          type="primary"
          @click="edit()"
          ><Plus :size="14" />{{
            warehouse ? "新建仓库" : "新建物料"
          }}</el-button
        ></template
      ></QueryPanel
    ><InventoryGrid :view="view" :query="query" :query-key="queryKey"
      ><template #actions="{ row }"
        ><el-button
          v-if="store.can('inventory.manage')"
          link
          type="primary"
          @click="edit(row)"
          >编辑</el-button
        ><span v-else>—</span></template
      ></InventoryGrid
    >
  </section>
  <el-dialog
    v-model="open"
    :title="`${form.id ? '编辑' : '新建'}${warehouse ? '仓库' : '物料'}`"
    width="760px"
    :close-on-click-modal="false"
    ><el-form label-position="top" class="form-grid"
      ><el-form-item :label="warehouse ? '仓库编码' : '物料编码'"
        ><el-input
          v-model="form.code"
          :disabled="!!form.id"
          aria-label="档案编码"
          maxlength="80" /></el-form-item
      ><el-form-item :label="warehouse ? '仓库名称' : '物料名称'"
        ><el-input
          v-model="form.name"
          aria-label="档案名称"
          maxlength="160" /></el-form-item
      ><template v-if="warehouse"
        ><el-form-item label="法人主体"
          ><el-select
            v-model="form.entityId"
            :disabled="!!form.id"
            @change="
              form.projectId = null;
              form.userIds = [];
            "
            ><el-option
              v-for="e in session.metadata.entities"
              :key="e.id"
              :label="e.name"
              :value="e.id" /></el-select></el-form-item
        ><el-form-item label="仓库类型"
          ><el-select
            v-model="form.warehouseType"
            :disabled="!!form.id"
            @change="form.projectId = null"
            ><el-option label="公司仓" value="COMPANY" /><el-option
              label="项目仓"
              value="PROJECT" /></el-select></el-form-item
        ><el-form-item
          v-if="form.warehouseType === 'PROJECT'"
          label="所属项目"
          class="full"
          ><el-select
            v-model="form.projectId"
            filterable
            remote
            :remote-method="searchProjects"
            :disabled="!!form.id"
            placeholder="搜索项目名称或编号"
            ><el-option
              v-for="p in projects.filter((p) => p.entityId === form.entityId)"
              :key="p.id"
              :label="p.name"
              :value="p.id" /></el-select></el-form-item
        ><el-form-item label="仓管员"
          ><el-select v-model="form.managerId" filterable
            ><el-option
              v-for="p in session.metadata.people"
              :key="p.id"
              :label="p.name"
              :value="p.id" /></el-select></el-form-item
        ><el-form-item label="授权使用人员"
          ><el-select v-model="form.userIds" multiple filterable
            ><el-option
              v-for="p in session.metadata.people"
              :key="p.id"
              :label="p.name"
              :value="p.id" /></el-select></el-form-item
        ><el-form-item label="冻结仓库"
          ><el-switch v-model="form.frozen" /></el-form-item></template
      ><template v-else
        ><el-form-item label="物料分类"
          ><el-input
            v-model="form.category"
            aria-label="物料分类"
            maxlength="100" /></el-form-item
        ><el-form-item label="基本单位"
          ><el-input
            v-model="form.unit"
            :disabled="!!form.id"
            aria-label="基本单位"
            maxlength="20" /></el-form-item
        ><el-form-item label="物料性质"
          ><el-select v-model="form.kind" :disabled="!!form.id"
            ><el-option
              v-for="k in ['CONSUMABLE', 'EQUIPMENT']"
              :key="k"
              :value="k"
              :label="inventoryTypes[k]" /></el-select></el-form-item></template
      ><el-form-item label="启用状态"
        ><el-switch v-model="form.enabled" /></el-form-item></el-form
    ><template #footer
      ><el-button @click="open = false">取消</el-button
      ><el-button type="primary" :loading="saving" @click="save"
        >保存</el-button
      ></template
    ></el-dialog
  >
</template>
