<script setup lang="ts">
import { computed, ref, watch, onMounted, onDeactivated } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ElMessage, ElMessageBox } from "element-plus";
import { Plus } from "@lucide/vue";
import { useWorkspace } from "../../stores/workspace";
import { useBackendSession } from "../../stores/backend-session";
import { useQuery, type DateRange } from "../../composables/query";
import { request, send } from "../../services/backend-api";
import {
  options,
  quantity,
  inventoryTypes,
  inventoryStatuses,
  lineAmount,
} from "../../services/inventory-api";
import { today, money, sumMoney } from "../../utils/money";
import PageHeading from "../../components/PageHeading.vue";
import QueryPanel from "../../components/QueryPanel.vue";
import QueryField from "../../components/QueryField.vue";
import DateRangeField from "../../components/DateRangeField.vue";
import InventoryGrid from "../../components/InventoryGrid.vue";
import StatusBadge from "../../components/StatusBadge.vue";
const route = useRoute(),
  router = useRouter(),
  pageId = String(route.meta.pageId),
  pagePath = route.path,
  store = useWorkspace(),
  session = useBackendSession();
const config: Record<string, any> = {
  "UI-071": {
    title: "采购入库",
    view: "documents",
    type: "PURCHASE_IN",
    newLabel: "新建入库单",
  },
  "UI-077": {
    title: "公司仓领用出库",
    view: "documents",
    type: "CONSUME_OUT",
    warehouseType: "COMPANY",
    newLabel: "新建出库单",
  },
  "UI-078": {
    title: "项目仓耗用",
    view: "documents",
    type: "CONSUME_OUT",
    warehouseType: "PROJECT",
    newLabel: "新建耗用单",
  },
  "UI-082": {
    title: "项目余料退库",
    view: "documents",
    type: "RETURN_IN",
    newLabel: "新建退料单",
  },
  "UI-073": { title: "库存余额", view: "balances" },
  "UI-089": { title: "收发存与追溯", view: "movements" },
  "UI-090": { title: "物料成本结转", view: "costs" },
};
const page = config[pageId],
  isDoc = page.view === "documents";
const { draft, applied, run, reset } = useQuery({
  keyword: "",
  warehouseId: String(route.query.warehouseId || ""),
  materialId: String(route.query.materialId || ""),
  projectId: "",
  status: "",
  dates: null as DateRange,
  asOf: today(),
});
const version = ref(0),
  query = computed(() => ({
    keyword: applied.value.keyword,
    warehouseId: applied.value.warehouseId,
    materialId: applied.value.materialId,
    projectId: applied.value.projectId,
    entityId: store.entity === "all" ? "" : store.entity,
    status: applied.value.status,
    type: page.type,
    warehouseType: page.warehouseType,
    from: page.view === "balances" ? undefined : applied.value.dates?.[0],
    to: page.view === "balances" ? undefined : applied.value.dates?.[1],
    asOf: page.view === "balances" ? applied.value.asOf : undefined,
  })),
  queryKey = computed(() => JSON.stringify([query.value, version.value]));
const warehouses = ref<any[]>([]),
  materials = ref<any[]>([]),
  projects = ref<any[]>([]),
  originals = ref<any[]>([]);
async function searchWarehouses(k = "") {
  warehouses.value = await options("warehouses", k);
}
async function searchMaterials(k = "") {
  materials.value = await options("materials", k);
}
async function searchProjects(k = "") {
  projects.value = await options("projects", k);
}
async function searchOriginals(k = "") {
  const params = new URLSearchParams({
    type: "CONSUME_OUT",
    status: "POSTED",
    keyword: k,
    pageSize: "100",
  });
  originals.value = (await request(`/api/inventory/documents?${params}`)).items;
}
async function hydrateQuerySelections() {
  const materialId = draft.value.materialId,
    warehouseId = draft.value.warehouseId;
  if (materialId && !materials.value.some((m) => m.id === materialId)) {
    const selected = await request(`/api/inventory/materials/${materialId}`);
    if (!materials.value.some((m) => m.id === materialId))
      materials.value.push(selected);
  }
  if (warehouseId && !warehouses.value.some((w) => w.id === warehouseId)) {
    const data = await request(`/api/inventory/warehouses/${warehouseId}`);
    if (!warehouses.value.some((w) => w.id === warehouseId))
      warehouses.value.push({
        ...data.warehouse,
        entityId: data.warehouse.legalEntityId,
      });
  }
}
onMounted(async () => {
  try {
    await Promise.all([
      searchWarehouses(),
      searchMaterials(),
      searchProjects(),
    ]);
    await hydrateQuerySelections();
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
});
const formOpen = ref(false),
  detailOpen = ref(false),
  form = ref<any>({}),
  detail = ref<any>(),
  saving = ref(false),
  creationKey = ref(""),
  linePage = ref(1),
  lineSize = ref(10),
  detailPage = ref(1),
  detailSize = ref(10);
const formWarehouseOptions = computed(() =>
  warehouses.value.filter(
    (w) => !page.warehouseType || w.warehouseType === page.warehouseType,
  ),
);
const selectedWarehouse = computed(() =>
  warehouses.value.find((w) => w.id === form.value.warehouseId),
);
const visibleLines = computed(
    () =>
      form.value.lines?.slice(
        (linePage.value - 1) * lineSize.value,
        linePage.value * lineSize.value,
      ) || [],
  ),
  detailLines = computed(
    () =>
      detail.value?.lines?.slice(
        (detailPage.value - 1) * detailSize.value,
        detailPage.value * detailSize.value,
      ) || [],
  ),
  previewAmount = computed(() =>
    sumMoney(
      (form.value.lines || []).map((l: any) =>
        lineAmount(l.quantity || "", l.unitPrice || ""),
      ),
    ),
  );
const canEdit = (d: any) =>
  store.can("inventory.write") &&
  (d.creatorId === session.user?.id || store.can("inventory.manage"));
const canReview = (d: any) =>
  store.can("inventory.approve") &&
  d.creatorId !== session.user?.id &&
  d.submittedBy !== session.user?.id;
function warehouseChanged() {
  const w = selectedWarehouse.value;
  form.value.projectId = w?.projectId || "";
  for (const l of form.value.lines || []) {
    l.batch = "";
    l.batches = [];
  }
}
function addLine() {
  form.value.lines.push({
    materialId: "",
    batch: "",
    quantity: "1",
    unitPrice: "",
    batches: [],
  });
  linePage.value = Math.ceil(form.value.lines.length / lineSize.value);
}
async function materialChanged(l: any) {
  l.batch = "";
  l.batches = [];
  if (page.type === "CONSUME_OUT" && form.value.warehouseId && l.materialId) {
    try {
      const p = new URLSearchParams({
        warehouseId: form.value.warehouseId,
        materialId: l.materialId,
        pageSize: "100",
      });
      l.batches = (await request(`/api/inventory/balances?${p}`)).items.filter(
        (b: any) => b.available && /[1-9]/.test(String(b.available)),
      );
      if (l.batches.length === 1) l.batch = l.batches[0].batch;
    } catch (e) {
      ElMessage.error((e as Error).message);
    }
  }
}
async function loadOriginal(id: string) {
  if (!id) return;
  const data = await request(`/api/inventory/documents/${id}`);
  form.value.originalDocumentId = id;
  form.value.warehouseId = data.document.warehouseId;
  form.value.projectId = data.document.projectId;
  form.value.lines = data.lines
    .filter((l: any) => /[1-9]/.test(l.returnable))
    .map((l: any) => ({
      sourceLineId: l.id,
      materialId: l.materialId,
      materialName: l.materialName,
      unit: l.unit,
      batch: l.batch,
      quantity: l.returnable,
      returnable: l.returnable,
      unitPrice: l.unitPrice,
    }));
  linePage.value = 1;
  if (!originals.value.some((o) => o.id === id))
    originals.value.push(data.document);
}
async function create(originalId?: string) {
  creationKey.value = crypto.randomUUID();
  linePage.value = 1;
  form.value = {
    documentType: page.type,
    warehouseId: "",
    projectId: "",
    originalDocumentId: "",
    businessDate: today(),
    sourceReference: "",
    recipient: "",
    purpose: "",
    lines: [],
  };
  if (page.type === "RETURN_IN") {
    await searchOriginals();
    if (originalId) await loadOriginal(originalId);
  } else addLine();
  formOpen.value = true;
}
async function edit(row: any) {
  try {
    const data = await request(`/api/inventory/documents/${row.id}`);
    form.value = {
      ...data.document,
      expectedRevision: data.document.revision,
      lines: data.lines.map((l: any) => ({ ...l, batches: [] })),
    };
    linePage.value = 1;
    formOpen.value = true;
    if (page.type === "CONSUME_OUT")
      for (const l of form.value.lines) {
        const batch = l.batch;
        await materialChanged(l);
        l.batch = batch;
      }
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}
async function save(submit = false) {
  saving.value = true;
  try {
    const f = form.value;
    const body = {
      documentType: page.type,
      warehouseId: f.warehouseId,
      projectId: f.projectId || null,
      originalDocumentId:
        page.type === "RETURN_IN" ? f.originalDocumentId : null,
      businessDate: f.businessDate,
      sourceReference: f.sourceReference || "",
      recipient: f.recipient || "",
      purpose: f.purpose,
      lines: f.lines.map((l: any) => ({
        materialId: l.materialId,
        batch: l.batch,
        quantity: l.quantity,
        unitPrice: page.type === "PURCHASE_IN" ? l.unitPrice : undefined,
        sourceLineId: page.type === "RETURN_IN" ? l.sourceLineId : undefined,
      })),
      expectedRevision: f.id ? f.revision : undefined,
    };
    let data = await send(
      `/api/inventory/documents${f.id ? "/" + f.id : ""}`,
      f.id ? "PUT" : "POST",
      body,
      f.id ? undefined : { "Idempotency-Key": creationKey.value },
    );
    form.value = { ...data.document, lines: data.lines };
    if (submit)
      data = await send(
        `/api/inventory/documents/${data.document.id}/actions`,
        "POST",
        { action: "submit", expectedRevision: data.document.revision },
      );
    formOpen.value = false;
    version.value++;
    ElMessage.success(submit ? "仓储单据已提交审核" : "仓储草稿已保存");
  } catch (e) {
    ElMessage.error((e as Error).message);
  } finally {
    saving.value = false;
  }
}
async function show(id: string) {
  try {
    detail.value = await request(`/api/inventory/documents/${id}`);
    detailPage.value = 1;
    detailOpen.value = true;
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}
async function action(d: any, type: string) {
  try {
    let note = "";
    if (["approve", "reject", "revoke"].includes(type)) {
      const input = await ElMessageBox.prompt(
        "请填写审核意见",
        type === "revoke" ? "撤销批准" : "仓储单据审核",
        { inputValidator: (v) => v.trim().length >= 2 || "请填写至少2个字符" },
      );
      note = input.value;
    } else
      await ElMessageBox.confirm(
        type === "post"
          ? "确认按实际收发数量过账？过账后库存及相关项目物料成本将同时更新。"
          : "确认执行该操作？",
        "仓储单据",
      );
    saving.value = true;
    const data = await send(
      `/api/inventory/documents/${d.id}/actions`,
      "POST",
      { action: type, expectedRevision: d.revision, note },
    );
    if (detail.value?.document.id === d.id) detail.value = data;
    version.value++;
    ElMessage.success(type === "post" ? "仓储单据已过账" : "单据状态已更新");
  } catch (e) {
    if (e instanceof Error) ElMessage.error(e.message);
  } finally {
    saving.value = false;
  }
}
function movements(row: any) {
  router.push(
    `/warehouse/stock/movements?warehouseId=${row.warehouseId}&materialId=${row.materialId}`,
  );
}
function returnFrom(d: any) {
  detailOpen.value = false;
  router.push(`/warehouse/issues/returns?original=${d.id}`);
}
watch(
  () => route.fullPath,
  () => {
    if (route.path !== pagePath) return;
    if (route.query.original && page.type === "RETURN_IN")
      create(String(route.query.original));
    if (route.query.document) show(String(route.query.document));
    if (route.query.warehouseId || route.query.materialId) {
      draft.value.warehouseId = String(route.query.warehouseId || "");
      draft.value.materialId = String(route.query.materialId || "");
      run();
      version.value++;
      hydrateQuerySelections().catch((e) =>
        ElMessage.error((e as Error).message),
      );
    }
  },
  { immediate: true },
);
onDeactivated(() => {
  formOpen.value = false;
  detailOpen.value = false;
});
</script>
<template>
  <PageHeading :title="page.title" />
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
      ><QueryField label="关键字"
        ><el-input
          v-model="draft.keyword"
          clearable
          :placeholder="
            isDoc ? '单号、来源、领用人、事由' : '物料、仓库名称'
          " /></QueryField
      ><QueryField label="仓库"
        ><el-select
          v-model="draft.warehouseId"
          filterable
          remote
          :remote-method="searchWarehouses"
          clearable
          placeholder="全部授权仓库"
          ><el-option
            v-for="w in formWarehouseOptions"
            :key="w.id"
            :label="w.name"
            :value="w.id" /></el-select></QueryField
      ><QueryField v-if="!isDoc" label="物料"
        ><el-select
          v-model="draft.materialId"
          filterable
          remote
          :remote-method="searchMaterials"
          clearable
          placeholder="全部物料"
          ><el-option
            v-for="m in materials"
            :key="m.id"
            :label="m.name"
            :value="m.id" /></el-select></QueryField
      ><QueryField label="项目"
        ><el-select
          v-model="draft.projectId"
          filterable
          remote
          :remote-method="searchProjects"
          clearable
          placeholder="全部授权项目"
          ><el-option
            v-for="p in projects"
            :key="p.id"
            :label="p.name"
            :value="p.id" /></el-select></QueryField
      ><QueryField v-if="isDoc" label="单据状态"
        ><el-select v-model="draft.status" clearable placeholder="全部状态"
          ><el-option
            v-for="(v, k) in inventoryStatuses"
            :key="k"
            :label="v"
            :value="k" /></el-select></QueryField
      ><QueryField v-if="page.view === 'balances'" label="库存截止日"
        ><el-date-picker
          v-model="draft.asOf"
          value-format="YYYY-MM-DD"
          :clearable="false" /></QueryField
      ><QueryField v-else label="业务日期" wide
        ><DateRangeField v-model="draft.dates" /></QueryField
      ><template #actions
        ><el-button
          v-if="isDoc && store.can('inventory.write')"
          type="primary"
          @click="create()"
          ><Plus :size="14" />{{ page.newLabel }}</el-button
        ></template
      ></QueryPanel
    ><InventoryGrid :view="page.view" :query="query" :query-key="queryKey"
      ><template #actions="{ row }"
        ><div class="row-actions">
          <template v-if="isDoc"
            ><el-button link type="primary" @click="show(row.id)"
              >详情</el-button
            ><template
              v-if="canEdit(row) && ['DRAFT', 'RETURNED'].includes(row.status)"
              ><el-button link type="primary" @click="edit(row)">编辑</el-button
              ><el-button link type="primary" @click="action(row, 'submit')"
                >提交</el-button
              ></template
            ><el-button
              v-if="row.status === 'PENDING' && canReview(row)"
              link
              type="primary"
              @click="show(row.id)"
              >审核</el-button
            ><el-button
              v-if="row.status === 'APPROVED' && store.can('inventory.post')"
              link
              type="primary"
              :disabled="saving"
              @click="action(row, 'post')"
              >过账</el-button
            ></template
          ><el-button
            v-else-if="page.view === 'balances'"
            link
            type="primary"
            @click="movements(row)"
            >流水</el-button
          ><el-button v-else link type="primary" @click="show(row.documentId)"
            >原单</el-button
          >
        </div></template
      ></InventoryGrid
    >
  </section>
  <el-dialog
    v-model="formOpen"
    :title="form.id ? '编辑仓储单据' : page.newLabel"
    width="1080px"
    :close-on-click-modal="false"
    ><el-form label-position="top" class="form-grid inventory-doc-form"
      ><el-form-item
        v-if="page.type === 'RETURN_IN'"
        label="原耗用出库单"
        class="full"
        ><el-select
          v-model="form.originalDocumentId"
          filterable
          remote
          :remote-method="searchOriginals"
          :disabled="!!form.id"
          placeholder="搜索已过账出库单号"
          @change="loadOriginal"
          ><el-option
            v-for="d in originals"
            :key="d.id"
            :label="`${d.code} · ${d.purpose}`"
            :value="d.id" /></el-select></el-form-item
      ><el-form-item label="仓库"
        ><el-select
          v-model="form.warehouseId"
          filterable
          remote
          :remote-method="searchWarehouses"
          :disabled="!!form.id || page.type === 'RETURN_IN'"
          aria-label="单据仓库"
          @change="warehouseChanged"
          ><el-option
            v-for="w in formWarehouseOptions"
            :key="w.id"
            :label="w.name"
            :value="w.id" /></el-select></el-form-item
      ><el-form-item label="业务日期"
        ><el-date-picker
          v-model="form.businessDate"
          value-format="YYYY-MM-DD"
          :clearable="false" /></el-form-item
      ><el-form-item v-if="page.type === 'CONSUME_OUT'" label="成本归属项目"
        ><el-select
          v-model="form.projectId"
          filterable
          remote
          :remote-method="searchProjects"
          :disabled="selectedWarehouse?.warehouseType === 'PROJECT'"
          aria-label="成本归属项目"
          ><el-option
            v-for="p in projects.filter(
              (p) =>
                !selectedWarehouse || p.entityId === selectedWarehouse.entityId,
            )"
            :key="p.id"
            :label="p.name"
            :value="p.id" /></el-select></el-form-item
      ><el-form-item
        v-if="page.type === 'PURCHASE_IN'"
        label="采购验收 / 分批收货来源号"
        ><el-input
          v-model="form.sourceReference"
          maxlength="160"
          aria-label="采购来源号" /></el-form-item
      ><el-form-item v-if="page.type === 'CONSUME_OUT'" label="实际领用人"
        ><el-input
          v-model="form.recipient"
          maxlength="100"
          aria-label="实际领用人" /></el-form-item
      ><el-form-item label="用途 / 事由" class="full"
        ><el-input
          v-model="form.purpose"
          type="textarea"
          :rows="2"
          maxlength="1000"
          aria-label="用途事由" /></el-form-item
    ></el-form>
    <div class="inventory-line-heading">
      <h3>物料明细</h3>
      <el-button
        v-if="page.type !== 'RETURN_IN'"
        :disabled="form.lines?.length >= 100"
        @click="addLine"
        >添加物料</el-button
      >
    </div>
    <el-table
      :data="visibleLines"
      border
      max-height="310"
      class="inventory-form-lines"
      ><el-table-column label="物料" min-width="200"
        ><template #default="{ row }"
          ><span v-if="page.type === 'RETURN_IN'">{{ row.materialName }}</span
          ><el-select
            v-else
            v-model="row.materialId"
            filterable
            remote
            :remote-method="searchMaterials"
            placeholder="选择物料"
            @change="materialChanged(row)"
            ><el-option
              v-for="m in materials.filter(
                (m) => page.type !== 'CONSUME_OUT' || m.kind === 'CONSUMABLE',
              )"
              :key="m.id"
              :value="m.id"
              :label="`${m.code} · ${m.name}`" /></el-select></template></el-table-column
      ><el-table-column label="批次" min-width="160"
        ><template #default="{ row }"
          ><span v-if="page.type === 'RETURN_IN'">{{ row.batch }}</span
          ><el-select
            v-else-if="page.type === 'CONSUME_OUT'"
            v-model="row.batch"
            filterable
            placeholder="选择有可用量的批次"
            @visible-change="
              (v: boolean) => {
                if (v && !row.batches?.length) materialChanged(row);
              }
            "
            ><el-option
              v-for="b in row.batches"
              :key="b.id"
              :label="`${b.batch} · 可用 ${quantity(b.available)}`"
              :value="b.batch" /></el-select
          ><el-input
            v-else
            v-model="row.batch"
            maxlength="80"
            aria-label="物料批次" /></template></el-table-column
      ><el-table-column label="数量" width="130"
        ><template #default="{ row }"
          ><el-input
            v-model="row.quantity"
            inputmode="decimal"
            aria-label="物料数量" /></template></el-table-column
      ><el-table-column
        v-if="page.type === 'PURCHASE_IN'"
        label="入库单位成本（元）"
        width="175"
        ><template #default="{ row }"
          ><el-input
            v-model="row.unitPrice"
            inputmode="decimal"
            aria-label="物料单位成本" /></template></el-table-column
      ><el-table-column
        v-if="page.type === 'PURCHASE_IN'"
        label="入库金额（元）"
        width="150"
        align="right"
        ><template #default="{ row }">{{
          money(lineAmount(row.quantity || "", row.unitPrice || ""), false)
        }}</template></el-table-column
      ><el-table-column
        v-if="page.type === 'RETURN_IN'"
        label="原单可退量"
        width="130"
        align="right"
        ><template #default="{ row }">{{
          quantity(row.returnable)
        }}</template></el-table-column
      ><el-table-column label="操作" width="80" fixed="right"
        ><template #default="{ row }"
          ><el-button
            link
            type="danger"
            @click="
              form.lines.splice(form.lines.indexOf(row), 1);
              linePage = Math.min(
                linePage,
                Math.max(1, Math.ceil(form.lines.length / lineSize)),
              );
            "
            >移除</el-button
          ></template
        ></el-table-column
      ></el-table
    >
    <div class="inventory-line-footer">
      <span>{{
        page.type === "PURCHASE_IN"
          ? `入库合计 ${money(previewAmount)}`
          : `共 ${form.lines?.length || 0} 行`
      }}</span
      ><el-pagination
        v-model:current-page="linePage"
        v-model:page-size="lineSize"
        :page-sizes="[10, 20, 50, 100]"
        :total="form.lines?.length || 0"
        layout="sizes,prev,pager,next"
      />
    </div>
    <template #footer
      ><el-button @click="formOpen = false">取消</el-button
      ><el-button :loading="saving" @click="save(false)">保存草稿</el-button
      ><el-button type="primary" :loading="saving" @click="save(true)"
        >保存并提交</el-button
      ></template
    ></el-dialog
  >
  <el-drawer v-model="detailOpen" title="仓储单据详情" size="960px"
    ><template v-if="detail"
      ><div class="drawer-heading">
        <h2>{{ detail.document.code }}</h2>
        <StatusBadge :status="inventoryStatuses[detail.document.status]" />
      </div>
      <el-descriptions :column="2" border
        ><el-descriptions-item label="业务类型">{{
          inventoryTypes[detail.document.documentType]
        }}</el-descriptions-item
        ><el-descriptions-item label="仓库">{{
          detail.warehouseName
        }}</el-descriptions-item
        ><el-descriptions-item label="业务日期">{{
          detail.document.businessDate
        }}</el-descriptions-item
        ><el-descriptions-item label="单据金额">{{
          detail.document.status === "POSTED" ||
          detail.document.documentType === "PURCHASE_IN"
            ? money(detail.document.totalAmount)
            : "待过账计价"
        }}</el-descriptions-item
        ><el-descriptions-item label="来源号">{{
          detail.document.sourceReference || "—"
        }}</el-descriptions-item
        ><el-descriptions-item label="领用人">{{
          detail.document.recipient || "—"
        }}</el-descriptions-item
        ><el-descriptions-item label="用途事由" :span="2">{{
          detail.document.purpose
        }}</el-descriptions-item
        ><el-descriptions-item label="审核意见" :span="2">{{
          detail.document.reviewNote || "—"
        }}</el-descriptions-item></el-descriptions
      >
      <h3 class="inventory-detail-heading">物料明细</h3>
      <el-table :data="detailLines" border max-height="400"
        ><el-table-column
          prop="materialName"
          label="物料"
          min-width="180"
        /><el-table-column
          prop="batch"
          label="批次"
          min-width="130"
        /><el-table-column label="数量" width="120" align="right"
          ><template #default="{ row }">{{
            quantity(row.quantity)
          }}</template></el-table-column
        ><el-table-column prop="unit" label="单位" width="80" /><el-table-column
          label="金额（元）"
          width="150"
          align="right"
          ><template #default="{ row }">{{
            detail.document.status === "POSTED" ||
            detail.document.documentType === "PURCHASE_IN"
              ? money(row.amount, false)
              : "—"
          }}</template></el-table-column
        ><el-table-column
          v-if="
            detail.document.documentType === 'CONSUME_OUT' &&
            detail.document.status === 'POSTED'
          "
          label="可退数量"
          width="120"
          align="right"
          ><template #default="{ row }">{{
            quantity(row.returnable)
          }}</template></el-table-column
        ></el-table
      >
      <div class="inventory-line-footer">
        <span>共 {{ detail.lines.length }} 行</span
        ><el-pagination
          v-model:current-page="detailPage"
          v-model:page-size="detailSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="detail.lines.length"
          layout="sizes,prev,pager,next"
        /></div></template
    ><template #footer
      ><el-button @click="detailOpen = false">关闭</el-button
      ><template v-if="detail"
        ><template
          v-if="
            canEdit(detail.document) &&
            ['DRAFT', 'RETURNED'].includes(detail.document.status)
          "
          ><el-button @click="action(detail.document, 'cancel')"
            >作废草稿</el-button
          ><el-button type="primary" @click="action(detail.document, 'submit')"
            >提交审核</el-button
          ></template
        ><el-button
          v-if="
            canEdit(detail.document) && detail.document.status === 'PENDING'
          "
          @click="action(detail.document, 'withdraw')"
          >撤回</el-button
        ><template
          v-if="
            canReview(detail.document) && detail.document.status === 'PENDING'
          "
          ><el-button @click="action(detail.document, 'reject')">退回</el-button
          ><el-button type="primary" @click="action(detail.document, 'approve')"
            >批准</el-button
          ></template
        ><el-button
          v-if="
            canReview(detail.document) && detail.document.status === 'APPROVED'
          "
          @click="action(detail.document, 'revoke')"
          >撤销批准</el-button
        ><el-button
          v-if="
            store.can('inventory.post') && detail.document.status === 'APPROVED'
          "
          type="primary"
          :loading="saving"
          @click="action(detail.document, 'post')"
          >确认过账</el-button
        ><el-button
          v-if="
            store.can('inventory.write') &&
            detail.document.documentType === 'CONSUME_OUT' &&
            detail.document.status === 'POSTED'
          "
          type="primary"
          @click="returnFrom(detail.document)"
          >按原单退料</el-button
        ></template
      ></template
    ></el-drawer
  >
</template>
<style scoped>
.inventory-line-heading,
.inventory-line-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  margin: 16px 0 12px;
}
.inventory-line-heading h3,
.inventory-detail-heading {
  font-size: 14px;
}
.inventory-line-footer {
  font-size: 12px;
  color: #8491a4;
}
.inventory-doc-form {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.inventory-detail-heading {
  margin: 22px 0 14px;
}
@media (max-width: 640px) {
  .inventory-line-footer {
    flex-wrap: wrap;
  }
  .inventory-doc-form {
    grid-template-columns: 1fr;
  }
}
</style>
