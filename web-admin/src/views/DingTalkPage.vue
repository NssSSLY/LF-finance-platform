<script setup lang="ts">
import BusinessTable from "../components/BusinessTable.vue";
import { onDeactivated } from "vue";
import { computed, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { Download, RefreshCw, Cable } from "@lucide/vue";
import { useWorkspace } from "../stores/workspace";
import { serviceConfigured, dingtalkRequest } from "../services/dingtalk-api";
import { useQuery, inDateRange, type DateRange } from "../composables/query";
import { money, today, downloadCsv } from "../utils/money";
import PageHeading from "../components/PageHeading.vue";
import QueryPanel from "../components/QueryPanel.vue";
import QueryField from "../components/QueryField.vue";
import DateRangeField from "../components/DateRangeField.vue";
import EmptyState from "../components/EmptyState.vue";
interface Attendance {
  id: string;
  employeeName: string;
  employeeCode: string;
  department: string;
  workDate: string;
  checkType: string;
  planTime: string;
  actualTime: string;
  timeResult: string;
  locationResult: string;
  groupName: string;
}
interface RemoteApproval {
  id: string;
  code: string;
  title: string;
  applicant: string;
  projectId: string;
  amount: string;
  date: string;
  processCode: string;
  result: string;
  status: string;
  mapped: boolean;
}
interface RemoteEvent {
  id: string;
  instanceId: string;
  type: string;
  result?: string;
  receivedAt: string;
  status: string;
  attempts: number;
  duration: number;
  error?: string;
}
const timeNames: Record<string, string> = {
  Normal: "正常",
  Late: "迟到",
  Early: "早退",
  NotSigned: "未打卡",
  SeriousLate: "严重迟到",
  Absenteeism: "旷工",
};
const eventNames: Record<string, string> = {
  SUCCEEDED: "成功",
  RETRY_WAIT: "等待重试",
  QUARANTINED: "已隔离",
};
const store = useWorkspace();
const connected = serviceConfigured();
const tab = ref("approvals");
const busy = ref(false);
const page = ref(1);
const { draft, applied, run, reset } = useQuery({
  keyword: "",
  project: "",
  processCode: "",
  department: "",
  result: "",
  status: "",
  type: "",
  dates: [today().slice(0, 7) + "-01", today()] as DateRange,
});
watch([tab, applied], () => (page.value = 1));
const fetchedApprovals = ref<RemoteApproval[]>();
const fetchedEvents = ref<RemoteEvent[]>();
const attendance = ref<Attendance[]>([]);
const approvalBase = computed(() => fetchedApprovals.value || store.approvals);
const eventBase = computed(() => fetchedEvents.value || store.events);
const approvals = computed(() =>
  approvalBase.value.filter(
    (a) =>
      `${a.id}${a.code}${a.title}${a.applicant}`.includes(
        applied.value.keyword,
      ) &&
      (!applied.value.project || a.projectId === applied.value.project) &&
      a.processCode.includes(applied.value.processCode) &&
      (!applied.value.result || a.result === applied.value.result) &&
      inDateRange(a.date, applied.value.dates),
  ),
);
const events = computed(() =>
  eventBase.value.filter(
    (e) =>
      `${e.id}${e.instanceId}${e.error || ""}`.includes(
        applied.value.keyword,
      ) &&
      (!applied.value.status || e.status === applied.value.status) &&
      (!applied.value.type || e.type === applied.value.type) &&
      inDateRange(e.receivedAt, applied.value.dates),
  ),
);
const attendanceRows = computed(() =>
  attendance.value.filter(
    (a) =>
      `${a.employeeName}${a.employeeCode}`.includes(applied.value.keyword) &&
      a.department.includes(applied.value.department) &&
      (!applied.value.result || a.timeResult === applied.value.result) &&
      inDateRange(a.workDate, applied.value.dates),
  ),
);
const connectionOpen = ref(false);
const connection = ref<Record<string, unknown>>();
async function checkConnection() {
  connectionOpen.value = true;
  if (!connected) return;
  busy.value = true;
  try {
    connection.value = await dingtalkRequest("connection");
  } catch (e) {
    ElMessage.error((e as Error).message);
  } finally {
    busy.value = false;
  }
}
async function queryRemote() {
  run();
  if (!connected) return;
  busy.value = true;
  try {
    const path =
      tab.value === "approvals"
        ? "approvals/query"
        : tab.value === "events"
          ? "events/query"
          : "attendance/query";
    const result = await dingtalkRequest(path, {
      ...applied.value,
      entityId: store.entity,
    });
    const list = result.items;
    if (!Array.isArray(list)) throw new Error("服务端未返回有效记录列表");
    if (tab.value === "approvals") fetchedApprovals.value = list;
    else if (tab.value === "events") fetchedEvents.value = list;
    else attendance.value = list;
    ElMessage.success(`已获取 ${list.length} 条记录`);
  } catch (e) {
    ElMessage.error((e as Error).message);
  } finally {
    busy.value = false;
  }
}
async function replay(id: string) {
  try {
    const { value } = await ElMessageBox.prompt(
      "填写重放原因，原审批数据保持不变",
      "重放失败事件",
      {
        inputValidator: (v: string) =>
          v.trim().length >= 5 || "请至少填写5个字符",
        confirmButtonText: "提交重放",
        cancelButtonText: "取消",
      },
    );
    await dingtalkRequest(`events/${encodeURIComponent(id)}/replay`, {
      reason: value,
    });
    ElMessage.success("服务端已接收重放请求");
    await queryRemote();
  } catch (e) {
    if (e instanceof Error) ElMessage.error(e.message);
  }
}
const detail = ref(false);
const selectedId = ref("");
const selected = computed(() =>
  approvalBase.value.find((a) => a.id === selectedId.value),
);
function show(id: string) {
  selectedId.value = id;
  detail.value = true;
}
const eventDetail = ref(false);
const eventId = ref("");
const selectedEvent = computed(() =>
  eventBase.value.find((e) => e.id === eventId.value),
);
function exportRows() {
  if (tab.value === "approvals")
    downloadCsv(
      "钉钉审批记录.csv",
      [
        "实例ID",
        "审批编号",
        "标题",
        "发起人",
        "项目",
        "模板编码",
        "日期",
        "金额",
        "结果",
        "映射状态",
      ],
      approvals.value.map((a) => [
        a.id,
        a.code,
        a.title,
        a.applicant,
        store.projectName(a.projectId),
        a.processCode,
        a.date,
        a.amount,
        a.result,
        a.mapped ? "已映射" : "待映射",
      ]),
    );
  else if (tab.value === "events")
    downloadCsv(
      "钉钉事件记录.csv",
      [
        "事件ID",
        "审批实例",
        "类型",
        "接收时间",
        "处理状态",
        "重试次数",
        "异常",
      ],
      events.value.map((e) => [
        e.id,
        e.instanceId,
        e.type,
        e.receivedAt,
        e.status,
        e.attempts,
        e.error,
      ]),
    );
  else
    downloadCsv(
      "钉钉考勤记录.csv",
      [
        "工号",
        "姓名",
        "部门",
        "工作日期",
        "班次",
        "打卡类型",
        "计划时间",
        "实际时间",
        "时间结果",
        "位置结果",
      ],
      attendanceRows.value.map((a) => [
        a.employeeCode,
        a.employeeName,
        a.department,
        a.workDate,
        a.groupName,
        a.checkType,
        a.planTime,
        a.actualTime,
        a.timeResult,
        a.locationResult,
      ]),
    );
}
onDeactivated(() => {
  detail.value = false;
  eventDetail.value = false;
  connectionOpen.value = false;
});
</script>
<template>
  <PageHeading title="钉钉接入" /><el-alert
    v-if="!connected"
    title="尚未配置服务端连接"
    description="连接后可查询钉钉审批与考勤数据、接收审批完成事件；当前仅能查看已有记录。"
    type="info"
    :closable="false"
    show-icon
    class="page-alert"
  />
  <section class="card">
    <div class="card-tabs">
      <el-tabs v-model="tab" @tab-change="reset"
        ><el-tab-pane label="OA审批" name="approvals" /><el-tab-pane
          label="考勤记录"
          name="attendance" /><el-tab-pane label="审批事件" name="events"
      /></el-tabs>
    </div>
    <QueryPanel @search="run" @reset="reset"
      ><template #actions
        ><el-button @click="checkConnection"
          ><Cable :size="14" />连接信息</el-button
        ><el-button @click="exportRows"><Download :size="14" />导出</el-button
        ><el-button
          v-if="store.can('integrations.manage')"
          type="primary"
          :disabled="!connected"
          :loading="busy"
          @click="queryRemote"
          ><RefreshCw :size="14" />获取最新数据</el-button
        ></template
      ><QueryField
        :label="
          tab === 'attendance'
            ? '姓名 / 工号'
            : tab === 'events'
              ? '事件 / 实例 / 异常'
              : '实例 / 单号 / 标题 / 发起人'
        "
        ><el-input v-model="draft.keyword" clearable /></QueryField
      ><template v-if="tab === 'approvals'"
        ><QueryField label="归属项目"
          ><el-select
            v-model="draft.project"
            clearable
            filterable
            placeholder="全部项目"
            ><el-option
              v-for="p in store.projects"
              :key="p.id"
              :label="p.name"
              :value="p.id" /></el-select></QueryField
        ><QueryField label="审批模板编码"
          ><el-input v-model="draft.processCode" clearable /></QueryField
        ><QueryField label="审批结果"
          ><el-select v-model="draft.result" clearable placeholder="全部结果"
            ><el-option label="同意" value="agree" /><el-option
              label="拒绝"
              value="refuse" /></el-select></QueryField></template
      ><template v-if="tab === 'attendance'"
        ><QueryField label="部门"
          ><el-input v-model="draft.department" clearable /></QueryField
        ><QueryField label="考勤结果"
          ><el-select v-model="draft.result" clearable placeholder="全部结果"
            ><el-option
              v-for="v in [
                'Normal',
                'Late',
                'Early',
                'NotSigned',
                'SeriousLate',
                'Absenteeism',
              ]"
              :key="v"
              :label="timeNames[v]"
              :value="v" /></el-select></QueryField></template
      ><template v-if="tab === 'events'"
        ><QueryField label="事件类型"
          ><el-select v-model="draft.type" clearable placeholder="全部类型"
            ><el-option label="审批完成" value="finish" /><el-option
              label="审批终止"
              value="terminate" /></el-select></QueryField
        ><QueryField label="处理状态"
          ><el-select v-model="draft.status" clearable placeholder="全部状态"
            ><el-option
              v-for="v in ['SUCCEEDED', 'RETRY_WAIT', 'QUARANTINED']"
              :key="v"
              :label="eventNames[v]"
              :value="v" /></el-select></QueryField></template
      ><QueryField
        :label="
          tab === 'events'
            ? '事件接收日期'
            : tab === 'attendance'
              ? '考勤日期'
              : '审批日期'
        "
        wide
        ><DateRangeField
          v-model="draft.dates"
          label="钉钉业务日期" /></QueryField
      ><template #extra
        ><el-button
          v-if="tab === 'attendance'"
          :disabled="!connected"
          :loading="busy"
          @click="queryRemote"
          >查询钉钉考勤</el-button
        ></template
      ></QueryPanel
    >
    <template v-if="tab === 'approvals'"
      ><BusinessTable :data="approvals" fill table-key="dingtalk.approvals"
        ><el-table-column
          label="审批单 / 标题"
          min-width="255"
          column-key="col.01"
          :sort-value="(row: any) => row.title"
          ><template #default="{ row }"
            ><button class="text-link cell-title" @click="show(row.id)">
              {{ row.title }}</button
            ><small class="cell-subtitle">{{ row.code }}</small></template
          ></el-table-column
        ><el-table-column
          prop="applicant"
          label="发起人"
          width="95"
          column-key="col.02"
        /><el-table-column
          label="项目"
          min-width="200"
          column-key="col.03"
          :sort-value="(row: any) => store.projectName(row.projectId)"
          ><template #default="{ row }">{{
            store.projectName(row.projectId)
          }}</template></el-table-column
        ><el-table-column
          prop="date"
          label="审批日期"
          width="110"
          column-key="col.04"
        /><el-table-column
          label="金额"
          width="135"
          align="right"
          column-key="col.05"
          :sort-value="(row: any) => money(row.amount)"
          ><template #default="{ row }">{{
            money(row.amount)
          }}</template></el-table-column
        ><el-table-column
          label="审批结果"
          width="105"
          column-key="col.06"
          :sort-value="(row: any) => (row.result === 'agree' ? '同意' : '拒绝')"
          ><template #default="{ row }">{{
            row.result === "agree" ? "同意" : "拒绝"
          }}</template></el-table-column
        ><el-table-column
          label="业务映射"
          width="105"
          column-key="col.07"
          :sort-value="(row: any) => (row.mapped ? '已映射' : '待映射')"
          ><template #default="{ row }">{{
            row.mapped ? "已映射" : "待映射"
          }}</template></el-table-column
        ><el-table-column
          label="操作"
          width="100"
          fixed="right"
          column-key="col.08"
          ><template #default="{ row }"
            ><el-button link type="primary" @click="show(row.id)"
              >原单快照</el-button
            ></template
          ></el-table-column
        ><template #empty><EmptyState /></template
        ><template #summary>
          <span>共 {{ approvals.length }} 笔审批</span></template
        ></BusinessTable
      >
    </template>
    <template v-else-if="tab === 'attendance'"
      ><BusinessTable
        :data="attendanceRows"
        fill
        table-key="dingtalk.attendance"
        ><el-table-column
          prop="employeeName"
          label="姓名"
          width="95"
          column-key="col.01"
        /><el-table-column
          prop="employeeCode"
          label="工号"
          width="115"
          column-key="col.02"
        /><el-table-column
          prop="department"
          label="部门"
          min-width="140"
          column-key="col.03"
        /><el-table-column
          prop="workDate"
          label="工作日期"
          width="110"
          column-key="col.04"
        /><el-table-column
          prop="groupName"
          label="考勤组 / 班次"
          min-width="140"
          column-key="col.05"
        /><el-table-column
          prop="checkType"
          label="打卡类型"
          width="100"
          column-key="col.06"
        /><el-table-column
          prop="planTime"
          label="计划打卡"
          min-width="165"
          column-key="col.07"
        /><el-table-column
          prop="actualTime"
          label="实际打卡"
          min-width="165"
          column-key="col.08"
        /><el-table-column
          prop="timeResult"
          label="时间结果"
          width="110"
          column-key="col.09"
        /><el-table-column
          prop="locationResult"
          label="位置结果"
          width="110"
          column-key="col.10"
        /><template #empty
          ><EmptyState
            title="暂无考勤记录"
            :description="
              connected
                ? '选择考勤日期后查询钉钉考勤。'
                : '连接服务端后可按日期查询考勤。'
            " /></template
        ><template #summary>
          <span>共 {{ attendanceRows.length }} 条考勤记录</span></template
        ></BusinessTable
      >
    </template>
    <template v-else
      ><BusinessTable :data="events" fill table-key="dingtalk.events"
        ><el-table-column
          prop="id"
          label="事件ID"
          min-width="175"
          column-key="col.01"
        /><el-table-column
          prop="instanceId"
          label="审批实例"
          min-width="180"
          column-key="col.02"
        /><el-table-column
          label="接收时间"
          width="175"
          column-key="col.03"
          :sort-value="
            (row: any) => new Date(row.receivedAt).toLocaleString('zh-CN')
          "
          ><template #default="{ row }">{{
            new Date(row.receivedAt).toLocaleString("zh-CN")
          }}</template></el-table-column
        ><el-table-column
          label="类型"
          width="105"
          column-key="col.04"
          :sort-value="
            (row: any) => (row.type === 'finish' ? '审批完成' : '审批终止')
          "
          ><template #default="{ row }">{{
            row.type === "finish" ? "审批完成" : "审批终止"
          }}</template></el-table-column
        ><el-table-column
          label="处理状态"
          width="110"
          column-key="col.05"
          :sort-value="(row: any) => eventNames[row.status] || row.status"
          ><template #default="{ row }">{{
            eventNames[row.status] || row.status
          }}</template></el-table-column
        ><el-table-column
          prop="attempts"
          label="重试次数"
          width="95"
          column-key="col.06"
        /><el-table-column
          prop="error"
          label="异常原因"
          min-width="200"
          show-overflow-tooltip
          column-key="col.07"
        /><el-table-column
          label="操作"
          width="145"
          fixed="right"
          column-key="col.08"
          ><template #default="{ row }"
            ><el-button
              link
              type="primary"
              @click="
                eventId = row.id;
                eventDetail = true;
              "
              >详情</el-button
            ><el-button
              v-if="
                row.status !== 'SUCCEEDED' && store.can('integrations.manage')
              "
              link
              type="primary"
              :disabled="!connected"
              @click="replay(row.id)"
              >重放</el-button
            ></template
          ></el-table-column
        ><template #empty><EmptyState /></template
        ><template #summary>
          <span>共 {{ events.length }} 条事件</span></template
        ></BusinessTable
      >
    </template>
  </section>
  <el-drawer v-model="detail" title="钉钉原审批快照" size="680px"
    ><template v-if="selected"
      ><h2>{{ selected.title }}</h2>
      <dl class="detail-list">
        <dt>审批实例</dt>
        <dd>{{ selected.id }}</dd>
        <dt>单据编号</dt>
        <dd>{{ selected.code }}</dd>
        <dt>审批模板</dt>
        <dd>{{ selected.processCode }}</dd>
        <dt>发起人</dt>
        <dd>{{ selected.applicant }}</dd>
        <dt>归属项目</dt>
        <dd>{{ store.projectName(selected.projectId) }}</dd>
        <dt>金额</dt>
        <dd>{{ money(selected.amount) }}</dd>
        <dt>审批日期</dt>
        <dd>{{ selected.date }}</dd>
        <dt>审批结果</dt>
        <dd>{{ selected.result === "agree" ? "同意" : "拒绝" }}</dd>
      </dl>
      <RouterLink
        v-for="e in store.expenses.filter((e) => e.externalId === selectedId)"
        :key="e.id"
        :to="`/expenses?detail=${e.id}`"
        >查看本系统费用单 {{ e.code }}</RouterLink
      ></template
    ></el-drawer
  ><el-dialog v-model="eventDetail" title="审批事件详情" width="660px"
    ><dl v-if="selectedEvent" class="detail-list">
      <dt>事件ID</dt>
      <dd>{{ selectedEvent.id }}</dd>
      <dt>审批实例</dt>
      <dd>{{ selectedEvent.instanceId }}</dd>
      <dt>处理状态</dt>
      <dd>{{ selectedEvent.status }}</dd>
      <dt>尝试次数</dt>
      <dd>{{ selectedEvent.attempts }}</dd>
      <dt>处理耗时</dt>
      <dd>{{ selectedEvent.duration }} ms</dd>
      <dt>异常信息</dt>
      <dd>{{ selectedEvent.error || "—" }}</dd>
    </dl></el-dialog
  ><el-dialog v-model="connectionOpen" title="钉钉连接信息" width="650px"
    ><template v-if="!connected"
      ><el-alert
        title="尚未配置服务端连接"
        description="由管理员配置后端服务及企业内部应用授权后启用查询与事件接收。"
        type="info"
        :closable="false"
    /></template>
    <dl v-else-if="connection" class="detail-list">
      <template v-for="(value, key) in connection" :key="key"
        ><dt>{{ key }}</dt>
        <dd>{{ value }}</dd></template
      >
    </dl>
    <p v-else class="muted">正在获取服务端连接状态。</p></el-dialog
  >
</template>
