export type EntityId = "lf-tech" | "lf-engineering";
export interface Project {
  id: string;
  code: string;
  name: string;
  customer: string;
  owner: string;
  color: string;
  entityId: EntityId;
  status:
    "草稿" | "审批中" | "已驳回" | "进行中" | "已暂停" | "待结项" | "已结项";
  budget: string;
  revenue: string;
  cost: string;
  progress: number;
  startDate: string;
  endDate: string;
  category: string;
  createdAt?: string;
  updatedAt?: string;
  creatorId?: string;
  description?: string;
  estimatedRevenue?: string;
  estimatedCost?: string;
  contractAmount?: string;
  risk?: string;
  members?: string[];
  approvedAt?: string;
  reviewNote?: string;
  attachments?: import("./models/business").Attachment[];
}
export interface Expense {
  id: string;
  code: string;
  title: string;
  applicant: string;
  department: string;
  projectId: string;
  amount: string;
  date: string;
  source: "LOCAL" | "DINGTALK";
  externalId?: string;
  approvalResult?: "agree" | "refuse";
  status: "草稿" | "待复核" | "待付款" | "已完成" | "已退回";
  remark: string;
  applicantId?: string;
  createdAt?: string;
  submittedAt?: string;
  retrievedAt?: string;
  lines?: import("./models/business").ExpenseLine[];
  attachments?: import("./models/business").Attachment[];
  expenseType?: string;
  payee?: string;
  payeeAccount?: string;
  payeeBank?: string;
  advanceId?: string;
  advanceOffset?: string;
  reviewNote?: string;
  reviewedBy?: string;
  accountingSubject?: string;
  ccUserIds?: string[];
  readUserIds?: string[];
}
export interface StockItem {
  id: string;
  sku: string;
  name: string;
  specification: string;
  category: string;
  unit: string;
  entityId: EntityId;
  warehouse: string;
  warehouseType: "公司仓" | "项目仓";
  projectId?: string;
  quantity: number;
  reserved: number;
  minimum: number;
  unitCost: string;
  color: string;
  frozen?: number;
  inTransit?: number;
  location?: string;
  batch?: string;
  createdAt?: string;
}
export interface StockMovement {
  id: string;
  groupId: string;
  stockId: string;
  date: string;
  type:
    | "期初入库"
    | "采购入库"
    | "调拨出库"
    | "调拨入库"
    | "实际耗用"
    | "盘盈入库"
    | "盘亏出库";
  quantity: number;
  projectId?: string;
  cost: string;
  operator: string;
  remark: string;
}
export interface LedgerItem {
  id: string;
  code: string;
  kind: "应收" | "应付";
  party: string;
  projectId: string;
  amount: string;
  settled: string;
  dueDate: string;
  date: string;
  source: string;
  contractNo?: string;
  sourceRef?: string;
  accountingDate?: string;
  creatorId?: string;
  dispute?: string;
}
export interface PaymentRequest {
  id: string;
  code: string;
  payee: string;
  projectId: string;
  amount: string;
  expenseId?: string;
  purpose: string;
  date: string;
  status: "待确认" | "已确认";
  proof?: string;
  accountId?: string;
  bankTransactionId?: string;
  paidAt?: string;
  approvalStatus?: string;
  bankTransactionNo?: string;
}
export interface CashRecord {
  id: string;
  projectId: string;
  direction: "收入" | "支出";
  amount: string;
  date: string;
  party: string;
  proof: string;
  source: string;
  bankTransactionId?: string;
  accountId?: string;
  transactionNo?: string;
}
export interface Approval {
  id: string;
  code: string;
  title: string;
  applicant: string;
  projectId: string;
  amount: string;
  date: string;
  processCode: string;
  result: "agree" | "refuse";
  status: "已完成";
  mapped: boolean;
}
export interface CallbackEvent {
  id: string;
  instanceId: string;
  type: "finish" | "terminate";
  result?: "agree" | "refuse";
  receivedAt: string;
  status: "SUCCEEDED" | "RETRY_WAIT" | "QUARANTINED";
  attempts: number;
  duration: number;
  error?: string;
  replayReason?: string;
  lastReplayAt?: string;
}
export interface DictionaryItem {
  id: string;
  type: string;
  code: string;
  name: string;
  enabled: boolean;
  used: boolean;
  entityId?: EntityId | "all";
  sort?: number;
  effectiveFrom?: string;
  effectiveTo?: string;
  version?: number;
  updatedAt?: string;
  updatedBy?: string;
}
export interface DemoState {
  schemaVersion: 1;
  projects: Project[];
  expenses: Expense[];
  stock: StockItem[];
  movements: StockMovement[];
  ledger: LedgerItem[];
  payments: PaymentRequest[];
  cash: CashRecord[];
  approvals: Approval[];
  events: CallbackEvent[];
  dictionaries: DictionaryItem[];
  settings: {
    company: string;
    appAlias: string;
    tokenRef: string;
    aesRef: string;
  };
}
