import type { DemoState, EntityId, Expense, Project } from "../types";

export const permissionLabels = {
  "dashboard.company": "经营总览看板",
  "dashboard.project": "授权项目看板",
  "project.read": "查看项目",
  "project.write": "维护立项",
  "project.approve": "审核立项",
  "project.import": "导入立项",
  "expense.read": "查看报销",
  "expense.create": "维护本人报销",
  "expense.review": "财务复核",
  "expense.import": "导入报销",
  "ledger.read": "查看往来",
  "ledger.write": "维护往来",
  "ledger.import": "导入往来",
  "treasury.read": "查看资金",
  "treasury.confirm": "确认付款",
  "bank.import": "导入银行流水",
  "bank.match": "认领银行流水",
  "inventory.read": "查看库存",
  "inventory.write": "仓储操作",
  "inventory.approve": "复核仓储单据",
  "inventory.manage": "维护仓储档案",
  "inventory.post": "仓储过账",
  "inventory.all": "查看授权法人全部仓库",
  "inventory.import": "导入期初库存",
  "reports.read": "经营报表",
  "integrations.read": "查看钉钉集成",
  "integrations.manage": "维护钉钉接入",
  "dictionary.read": "查看字典",
  "dictionary.write": "维护字典",
  "dictionary.publish": "发布字典",
  "dictionary.import": "导入字典",
  "access.manage": "角色与授权",
} as const;
export type Permission = keyof typeof permissionLabels;
export interface User {
  id: string;
  employeeCode: string;
  name: string;
  department: string;
  roleIds: string[];
  entityIds: EntityId[];
  projectIds: string[];
  enabled: boolean;
}
export interface Role {
  id: string;
  name: string;
  scope: "self" | "project" | "entity" | "all";
  permissions: Permission[];
  system: boolean;
  updatedAt: string;
  updatedBy: string;
}
export interface ExpenseLine {
  id: string;
  projectId: string;
  date: string;
  category: string;
  amount: string;
  tax: string;
  nonDeductibleTax: string;
  invoiceNumber: string;
  payer: "员工垫付" | "公司卡";
  remark: string;
}
export interface Attachment {
  id: string;
  name: string;
  size: number;
  mime: string;
  createdAt: string;
}
export interface Advance {
  id: string;
  code: string;
  userId: string;
  projectId: string;
  amount: string;
  remaining: string;
}
export interface BankAccount {
  id: string;
  entityId: EntityId;
  name: string;
  bank: string;
  number: string;
}
export interface BankTransaction {
  id: string;
  accountId: string;
  transactionNo: string;
  date: string;
  direction: "收入" | "支出";
  party: string;
  partyAccount: string;
  amount: string;
  allocated: string;
  summary: string;
  batchId?: string;
  projectId?: string;
  remark?: string;
}
export interface ImportBatch {
  id: string;
  kind: ImportKind;
  fileName: string;
  checksum: string;
  count: number;
  createdAt: string;
  userId: string;
  entityIds: EntityId[];
  archiveId: string;
}
export type ImportKind =
  | "projects"
  | "expenses"
  | "ledger-receivable"
  | "ledger-payable"
  | "stock"
  | "bank"
  | "dictionary";
export interface AuditEntry {
  id: string;
  type: string;
  subjectId: string;
  userId: string;
  date: string;
  detail: string;
}
export interface SavedView {
  id: string;
  userId: string;
  page: string;
  name: string;
  query: Record<string, unknown>;
}
export interface StockOrder {
  id: string;
  code: string;
  type: "调拨" | "耗用";
  stockId: string;
  projectId: string;
  quantity: number;
  received: number;
  date: string;
  remark: string;
  creatorId: string;
  status: "草稿" | "待审核" | "已批准" | "在途" | "已完成" | "已退回";
  reviewedBy?: string;
}
export interface CountPlan {
  id: string;
  code: string;
  warehouse: string;
  date: string;
  snapshotAt: string;
  creatorId: string;
  reviewerId?: string;
  status: "盘点中" | "待复核" | "已调整" | "已取消";
  lines: {
    stockId: string;
    book: number;
    actual: number;
    reason: string;
    frozenBefore?: number;
  }[];
}
export interface FinancialEvent {
  id: string;
  projectId: string;
  date: string;
  kind: "收入" | "成本";
  amount: string;
  source: string;
  posted: boolean;
  category: string;
}
export interface WorkspaceState extends DemoState {
  dataModelVersion: 2;
  users: User[];
  roles: Role[];
  bankAccounts: BankAccount[];
  bankTransactions: BankTransaction[];
  advances: Advance[];
  importBatches: ImportBatch[];
  audit: AuditEntry[];
  savedViews: SavedView[];
  stockOrders: StockOrder[];
  counts: CountPlan[];
  financialEvents: FinancialEvent[];
}
export const entities = [
  { id: "lf-tech" as EntityId, name: "领飞科技有限公司", code: "LF-KJ" },
  { id: "lf-engineering" as EntityId, name: "领飞工程有限公司", code: "LF-GC" },
];
export const fullProjectStatuses: Project["status"][] = [
  "草稿",
  "审批中",
  "已驳回",
  "进行中",
  "已暂停",
  "待结项",
  "已结项",
];
export const fullExpenseStatuses: Expense["status"][] = [
  "草稿",
  "待复核",
  "待付款",
  "已完成",
  "已退回",
];
