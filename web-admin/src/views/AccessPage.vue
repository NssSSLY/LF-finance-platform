<script setup lang="ts">
import BusinessTable from "../components/BusinessTable.vue";
import { onDeactivated } from "vue";
import { computed, ref } from "vue";
import { ElMessage } from "element-plus";
import { useWorkspace } from "../stores/workspace";
import { copy, useQuery } from "../composables/query";
import { permissionLabels, entities, type Role } from "../models/business";
import { assertRoleSeparation, requirePermission } from "../services/access";
import { logAction } from "../services/business-domain";
import PageHeading from "../components/PageHeading.vue";
import QueryPanel from "../components/QueryPanel.vue";
import QueryField from "../components/QueryField.vue";
const store = useWorkspace();
const { draft, applied, run, reset } = useQuery({
  keyword: "",
  department: "",
  role: "",
  enabled: "",
});
const rows = computed(() =>
  store.state.users.filter(
    (u) =>
      `${u.name}${u.employeeCode}`.includes(applied.value.keyword) &&
      (!applied.value.department ||
        u.department === applied.value.department) &&
      (!applied.value.role || u.roleIds.includes(applied.value.role)) &&
      (applied.value.enabled === "" ||
        u.enabled === (applied.value.enabled === "true")),
  ),
);
const open = ref(false);
const userId = ref("");
const roles = ref<string[]>([]);
const entityIds = ref<("lf-tech" | "lf-engineering")[]>([]);
const projectIds = ref<string[]>([]);
const enabled = ref(true);
function edit(id: string) {
  const u = store.state.users.find((u) => u.id === id)!;
  userId.value = id;
  roles.value = [...u.roleIds];
  entityIds.value = [...u.entityIds];
  projectIds.value = [...u.projectIds];
  enabled.value = u.enabled;
  open.value = true;
}
function save() {
  try {
    store.transact((s, u) => {
      requirePermission(s, u, "access.manage");
      if (userId.value === u.id) throw new Error("不能修改本人授权");
      assertRoleSeparation(s, roles.value);
      if (
        !roles.value.length ||
        roles.value.some((id) => !s.roles.some((r) => r.id === id)) ||
        !entityIds.value.length
      )
        throw new Error("请选择有效角色及法人范围");
      if (
        projectIds.value.some(
          (id) =>
            !s.projects.some(
              (p) => p.id === id && entityIds.value.includes(p.entityId),
            ),
        )
      )
        throw new Error("授权项目须属于所选法人");
      const target = s.users.find((x) => x.id === userId.value)!;
      Object.assign(target, {
        roleIds: [...roles.value],
        entityIds: [...entityIds.value],
        projectIds: [...projectIds.value],
        enabled: enabled.value,
      });
      logAction(
        s,
        u,
        "调整人员授权",
        target.id,
        `角色 ${roles.value.join("、")}；法人 ${entityIds.value.join("、")}；项目 ${projectIds.value.join("、")}`,
      );
    });
    open.value = false;
    ElMessage.success("人员授权已保存");
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}
const roleOpen = ref(false);
const role = ref<Role>();
function editRole(r: Role) {
  role.value = copy(r);
  roleOpen.value = true;
}
function saveRole() {
  if (!role.value) return;
  try {
    const input = copy(role.value);
    store.transact((s, u) => {
      requirePermission(s, u, "access.manage");
      if (u.roleIds.includes(input.id)) throw new Error("不能修改本人所属角色");
      if (!input.name.trim()) throw new Error("角色名称必填");
      const current = s.roles.find((r) => r.id === input.id)!;
      Object.assign(current, input, {
        updatedAt: new Date().toISOString(),
        updatedBy: u.name,
      });
      for (const person of s.users) assertRoleSeparation(s, person.roleIds);
      logAction(s, u, "修改角色权限", input.id, input.permissions.join("、"));
    });
    roleOpen.value = false;
    ElMessage.success("角色权限已保存");
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}
const scopeNames: Record<string, string> = {
  self: "本人相关",
  project: "指定项目",
  entity: "授权法人",
  all: "授权法人全部",
};
const tab = ref("users");
onDeactivated(() => {
  open.value = false;
  roleOpen.value = false;
});
</script>
<template>
  <PageHeading title="人员与权限" />
  <section class="card">
    <div class="card-tabs">
      <el-tabs v-model="tab"
        ><el-tab-pane label="人员授权" name="users" /><el-tab-pane
          label="角色权限"
          name="roles"
      /></el-tabs>
    </div>
    <template v-if="tab === 'users'"
      ><QueryPanel @search="run" @reset="reset"
        ><QueryField label="姓名 / 工号"
          ><el-input v-model="draft.keyword" clearable /></QueryField
        ><QueryField label="部门"
          ><el-select
            v-model="draft.department"
            clearable
            placeholder="全部部门"
            ><el-option
              v-for="v in [
                ...new Set(store.state.users.map((u) => u.department)),
              ]"
              :key="v"
              :label="v"
              :value="v" /></el-select></QueryField
        ><QueryField label="角色"
          ><el-select v-model="draft.role" clearable placeholder="全部角色"
            ><el-option
              v-for="r in store.state.roles"
              :key="r.id"
              :label="r.name"
              :value="r.id" /></el-select></QueryField
        ><QueryField label="账号状态"
          ><el-select v-model="draft.enabled" clearable placeholder="全部状态"
            ><el-option label="启用" value="true" /><el-option
              label="停用"
              value="false" /></el-select></QueryField></QueryPanel
      ><BusinessTable :data="rows" fill table-key="access.users"
        ><el-table-column
          label="人员"
          min-width="150"
          column-key="col.01"
          :sort-value="(row: any) => row.name"
          ><template #default="{ row }"
            ><b>{{ row.name }}</b
            ><small class="cell-subtitle">{{
              row.employeeCode
            }}</small></template
          ></el-table-column
        ><el-table-column
          prop="department"
          label="部门"
          width="135"
          column-key="col.02"
        /><el-table-column
          label="角色"
          min-width="180"
          column-key="col.03"
          :sort-value="
            (row: any) =>
              store.state.roles
                .filter((r) => row.roleIds.includes(r.id))
                .map((r) => r.name)
                .join('、')
          "
          ><template #default="{ row }">{{
            store.state.roles
              .filter((r) => row.roleIds.includes(r.id))
              .map((r) => r.name)
              .join("、")
          }}</template></el-table-column
        ><el-table-column
          label="法人范围"
          min-width="195"
          column-key="col.04"
          :sort-value="
            (row: any) =>
              entities
                .filter((e) => row.entityIds.includes(e.id))
                .map((e) => e.name)
                .join('、')
          "
          ><template #default="{ row }">{{
            entities
              .filter((e) => row.entityIds.includes(e.id))
              .map((e) => e.name)
              .join("、")
          }}</template></el-table-column
        ><el-table-column
          label="指定项目"
          width="100"
          column-key="col.05"
          :sort-value="(row: any) => row.projectIds.length"
          ><template #default="{ row }"
            >{{ row.projectIds.length }} 项</template
          ></el-table-column
        ><el-table-column
          label="账号状态"
          width="100"
          column-key="col.06"
          :sort-value="(row: any) => (row.enabled ? '启用' : '停用')"
          ><template #default="{ row }">{{
            row.enabled ? "启用" : "停用"
          }}</template></el-table-column
        ><el-table-column label="操作" width="110" column-key="col.07"
          ><template #default="{ row }"
            ><el-button
              v-if="row.id !== store.currentUser.id"
              link
              type="primary"
              @click="edit(row.id)"
              >调整授权</el-button
            ><span v-else class="muted">当前账号</span></template
          ></el-table-column
        ></BusinessTable
      ></template
    ><template v-else
      ><BusinessTable :data="store.state.roles" fill table-key="access.roles"
        ><el-table-column
          prop="name"
          label="角色名称"
          width="160"
          column-key="col.01"
        /><el-table-column
          label="数据范围"
          width="140"
          column-key="col.02"
          :sort-value="(row: any) => scopeNames[row.scope]"
          ><template #default="{ row }">{{
            scopeNames[row.scope]
          }}</template></el-table-column
        ><el-table-column label="权限" min-width="400" column-key="col.03"
          ><template #default="{ row }"
            ><div class="permission-tags">
              <el-tag v-for="p in row.permissions" :key="p" effect="plain">{{
                permissionLabels[p as keyof typeof permissionLabels]
              }}</el-tag>
            </div></template
          ></el-table-column
        ><el-table-column label="操作" width="110" column-key="col.04"
          ><template #default="{ row }"
            ><el-button
              v-if="!store.currentUser.roleIds.includes(row.id)"
              link
              type="primary"
              @click="editRole(row)"
              >编辑权限</el-button
            ></template
          ></el-table-column
        ></BusinessTable
      ></template
    >
  </section>
  <el-dialog v-model="open" title="调整人员授权" width="720px"
    ><el-form label-position="top"
      ><el-form-item label="人员"
        ><el-input
          :model-value="store.userName(userId)"
          disabled /></el-form-item
      ><el-form-item label="角色 *"
        ><el-select v-model="roles" multiple
          ><el-option
            v-for="r in store.state.roles"
            :key="r.id"
            :label="r.name"
            :value="r.id" /></el-select></el-form-item
      ><el-form-item label="法人范围 *"
        ><el-select v-model="entityIds" multiple
          ><el-option
            v-for="e in entities"
            :key="e.id"
            :label="e.name"
            :value="e.id" /></el-select></el-form-item
      ><el-form-item label="指定项目"
        ><el-select v-model="projectIds" multiple filterable
          ><el-option
            v-for="p in store.state.projects.filter((p) =>
              entityIds.includes(p.entityId),
            )"
            :key="p.id"
            :label="p.name"
            :value="p.id" /></el-select></el-form-item
      ><el-form-item label="账号状态"
        ><el-switch v-model="enabled" active-text="启用" inactive-text="停用"
      /></el-form-item>
      <p class="field-help">
        会计复核与出纳付款权限互斥。看板需单独授权；系统管理员不默认拥有经营和付款权限。
      </p></el-form
    ><template #footer
      ><el-button @click="open = false">取消</el-button
      ><el-button type="primary" @click="save">保存授权</el-button></template
    ></el-dialog
  >
  <el-dialog v-model="roleOpen" title="编辑角色权限" width="820px"
    ><el-form v-if="role" label-position="top"
      ><div class="form-grid">
        <el-form-item label="角色名称"
          ><el-input v-model="role.name" /></el-form-item
        ><el-form-item label="数据范围"
          ><el-select v-model="role.scope"
            ><el-option label="本人相关" value="self" /><el-option
              label="指定项目"
              value="project" /><el-option
              label="授权法人"
              value="entity" /><el-option
              label="授权法人全部"
              value="all" /></el-select
        ></el-form-item>
      </div>
      <el-form-item label="菜单与操作权限"
        ><el-checkbox-group v-model="role.permissions" class="permissions-grid"
          ><el-checkbox
            v-for="(label, key) in permissionLabels"
            :key="key"
            :value="key"
            >{{ label }}</el-checkbox
          ></el-checkbox-group
        ></el-form-item
      ></el-form
    ><template #footer
      ><el-button @click="roleOpen = false">取消</el-button
      ><el-button type="primary" @click="saveRole"
        >保存权限</el-button
      ></template
    ></el-dialog
  >
</template>
