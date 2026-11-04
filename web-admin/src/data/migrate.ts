import type { DemoState } from "../types";
import type {
  Permission,
  Role,
  User,
  WorkspaceState,
} from "../models/business";
import { today, uid } from "../utils/money";
const date = "2026-11-03";
export const defaultUsers: User[] = [
  {
    id: "u-platform",
    employeeCode: "EMP-012",
    name: "管理员",
    department: "综合管理部",
    roleIds: ["finance-manager", "administrator", "warehouse"],
    entityIds: ["lf-tech", "lf-engineering"],
    projectIds: [],
    enabled: true,
  },
  {
    id: "u-linyi",
    employeeCode: "EMP-006",
    name: "林一",
    department: "项目交付部",
    roleIds: ["employee"],
    entityIds: ["lf-tech"],
    projectIds: ["p1", "p2"],
    enabled: true,
  },
  {
    id: "u-zhangming",
    employeeCode: "EMP-001",
    name: "张明",
    department: "项目交付部",
    roleIds: ["project-manager"],
    entityIds: ["lf-tech"],
    projectIds: ["p1", "p6"],
    enabled: true,
  },
  {
    id: "u-liyue",
    employeeCode: "EMP-002",
    name: "李悦",
    department: "技术研发部",
    roleIds: ["employee"],
    entityIds: ["lf-tech"],
    projectIds: ["p2"],
    enabled: true,
  },
  {
    id: "u-wangchen",
    employeeCode: "EMP-003",
    name: "王晨",
    department: "项目交付部",
    roleIds: ["employee"],
    entityIds: ["lf-tech"],
    projectIds: ["p3", "p8"],
    enabled: true,
  },
  {
    id: "u-chenhao",
    employeeCode: "EMP-004",
    name: "陈昊",
    department: "工程实施部",
    roleIds: ["employee"],
    entityIds: ["lf-engineering"],
    projectIds: ["p4", "p7"],
    enabled: true,
  },
  {
    id: "u-liuning",
    employeeCode: "EMP-005",
    name: "刘宁",
    department: "技术服务部",
    roleIds: ["employee"],
    entityIds: ["lf-tech"],
    projectIds: ["p5"],
    enabled: true,
  },
  {
    id: "u-accountant",
    employeeCode: "EMP-007",
    name: "程静",
    department: "财务部",
    roleIds: ["accountant"],
    entityIds: ["lf-tech", "lf-engineering"],
    projectIds: [],
    enabled: true,
  },
  {
    id: "u-treasurer",
    employeeCode: "EMP-008",
    name: "乔宁",
    department: "财务部",
    roleIds: ["treasurer"],
    entityIds: ["lf-tech", "lf-engineering"],
    projectIds: [],
    enabled: true,
  },
  {
    id: "u-manager",
    employeeCode: "EMP-009",
    name: "周敏",
    department: "财务部",
    roleIds: ["finance-manager"],
    entityIds: ["lf-tech", "lf-engineering"],
    projectIds: [],
    enabled: true,
  },
  {
    id: "u-warehouse",
    employeeCode: "EMP-010",
    name: "赵凯",
    department: "仓储部",
    roleIds: ["warehouse"],
    entityIds: ["lf-tech", "lf-engineering"],
    projectIds: [],
    enabled: true,
  },
  {
    id: "u-admin",
    employeeCode: "EMP-011",
    name: "系统管理员",
    department: "信息技术部",
    roleIds: ["employee", "administrator"],
    entityIds: ["lf-tech", "lf-engineering"],
    projectIds: [],
    enabled: true,
  },
];
function role(
  id: string,
  name: string,
  scope: Role["scope"],
  permissions: Permission[],
): Role {
  return {
    id,
    name,
    scope,
    permissions,
    system: true,
    updatedAt: date,
    updatedBy: "系统初始化",
  };
}
const employee: Permission[] = [
  "expense.read",
  "expense.create",
  "expense.import",
];
const projects: Permission[] = [
  "project.read",
  "project.write",
  "project.import",
];
const finance: Permission[] = [
  "project.read",
  "expense.read",
  "expense.review",
  "ledger.read",
  "ledger.write",
  "ledger.import",
  "treasury.read",
  "inventory.read",
];
export const defaultRoles: Role[] = [
  role("employee", "员工", "self", employee),
  role("project-manager", "项目负责人", "project", [
    ...employee,
    ...projects,
    "dashboard.project",
    "reports.read",
    "inventory.read",
  ]),
  role("accountant", "会计", "entity", [...employee, ...finance]),
  role("treasurer", "出纳", "entity", [
    ...employee,
    "project.read",
    "ledger.read",
    "treasury.read",
    "treasury.confirm",
    "bank.import",
    "bank.match",
  ]),
  role("finance-manager", "财务主管", "all", [
    ...employee,
    ...projects,
    ...finance,
    "project.approve",
    "dashboard.company",
    "dashboard.project",
    "reports.read",
    "inventory.approve",
    "dictionary.read",
    "dictionary.write",
    "dictionary.publish",
    "dictionary.import",
  ]),
  role("warehouse", "仓管", "entity", [
    ...employee,
    "project.read",
    "inventory.read",
    "inventory.write",
    "inventory.import",
  ]),
  role("administrator", "系统管理员", "all", [
    "integrations.read",
    "integrations.manage",
    "dictionary.read",
    "dictionary.write",
    "dictionary.publish",
    "dictionary.import",
    "access.manage",
  ]),
];
export function migrateState(base: DemoState | WorkspaceState): WorkspaceState {
  const s = base as WorkspaceState;
  const fresh = s.dataModelVersion !== 2;
  s.users ??= structuredClone(defaultUsers);
  if (!s.users.some((u) => u.id === "u-platform"))
    s.users.push(
      structuredClone(defaultUsers.find((u) => u.id === "u-platform")!),
    );
  s.roles ??= structuredClone(defaultRoles);
  s.importBatches ??= [];
  s.audit ??= [];
  s.savedViews ??= [];
  s.stockOrders ??= [];
  s.counts ??= [];
  s.financialEvents ??= s.projects.flatMap((p) => [
    {
      id: `opening-revenue-${p.id}`,
      projectId: p.id,
      date: "2026-11-01",
      kind: "收入" as const,
      amount: p.revenue,
      source: "期初经营数据",
      posted: true,
      category: "确认收入",
    },
    {
      id: `opening-cost-${p.id}`,
      projectId: p.id,
      date: "2026-11-01",
      kind: "成本" as const,
      amount: p.cost,
      source: "期初经营数据",
      posted: true,
      category: "期初成本",
    },
  ]);
  s.bankAccounts ??= [
    {
      id: "bank-tech",
      entityId: "lf-tech",
      name: "领飞科技基本户",
      bank: "中国工商银行",
      number: "6222000000001868",
    },
    {
      id: "bank-engineering",
      entityId: "lf-engineering",
      name: "领飞工程基本户",
      bank: "中国建设银行",
      number: "6227000000002958",
    },
  ];
  s.bankTransactions ??= [
    {
      id: "bank-tx-001",
      accountId: "bank-tech",
      transactionNo: "ICBC20261103001",
      date,
      direction: "支出",
      party: "王晨",
      partyAccount: "6222000000001003",
      amount: "4280.00",
      allocated: "0.00",
      summary: "项目交付差旅报销",
    },
    {
      id: "bank-tx-002",
      accountId: "bank-tech",
      transactionNo: "ICBC20261103002",
      date,
      direction: "收入",
      party: "远景城市运营有限公司",
      partyAccount: "6222000000002001",
      amount: "200000.00",
      allocated: "0.00",
      summary: "项目阶段回款",
    },
  ];
  s.advances ??= [
    {
      id: "adv-personal",
      code: "JK-202610-001",
      userId: "u-linyi",
      projectId: "p1",
      amount: "2000.00",
      remaining: "2000.00",
    },
  ];
  for (const p of s.projects) {
    p.attachments ??= [];
    p.createdAt ??= p.startDate;
    p.creatorId ??= "u-zhangming";
    p.members ??= s.users
      .filter((u) => u.projectIds.includes(p.id))
      .map((u) => u.id);
    p.estimatedRevenue ??= p.revenue;
    p.estimatedCost ??= p.cost;
    p.contractAmount ??= p.budget;
    p.risk ??= "正常";
    p.description ??= "";
    if (!["草稿", "审批中", "已驳回"].includes(p.status))
      p.approvedAt ??= p.startDate;
  }
  for (const e of s.expenses) {
    e.applicantId ??=
      s.users.find((u) => u.name === e.applicant)?.id || "u-linyi";
    e.createdAt ??= e.date;
    e.expenseType ??= "差旅报销";
    e.advanceOffset ??= "0.00";
    e.payee ??= e.applicant;
    e.payeeAccount ??= "";
    e.payeeBank ??= "";
    e.attachments ??= [];
    e.ccUserIds ??= [];
    e.readUserIds ??= [];
    e.lines ??= [
      {
        id: uid("line"),
        projectId: e.projectId,
        date: e.date,
        category: "差旅交通",
        amount: e.amount,
        tax: "0.00",
        nonDeductibleTax: "0.00",
        invoiceNumber: "",
        payer: "员工垫付",
        remark: e.remark,
      },
    ];
    e.retrievedAt ??= e.source === "DINGTALK" ? e.date : undefined;
  }
  for (const item of s.stock) {
    item.frozen ??= 0;
    item.inTransit ??= 0;
    item.location ??= "A-01";
    item.batch ??= "";
    item.createdAt ??= "2026-11-01";
  }
  for (const item of s.ledger) {
    item.contractNo ??= `HT-${item.projectId.toUpperCase()}-001`;
    item.sourceRef ??= item.code;
    item.accountingDate ??= item.date;
  }
  for (const d of s.dictionaries) {
    d.entityId ??= "all";
    d.sort ??= 0;
    d.effectiveFrom ??= "2026-01-01";
    d.effectiveTo ??= "";
    d.version ??= 1;
    d.updatedAt ??= date;
    d.updatedBy ??= "系统初始化";
  }
  if (fresh) {
    for (const [id, title, projectId, amount, status] of [
      ["exp-personal-1", "园区现场交通费用", "p1", "286.40", "草稿"],
      ["exp-personal-2", "需求调研差旅费用", "p2", "1580.00", "待复核"],
    ] as const) {
      if (!s.expenses.some((e) => e.id === id))
        s.expenses.push({
          id,
          code: id === "exp-personal-1" ? "BX-202611-006" : "BX-202611-007",
          title,
          projectId,
          amount,
          status,
          applicant: "林一",
          applicantId: "u-linyi",
          department: "项目交付部",
          date,
          createdAt: date,
          source: "LOCAL",
          remark: "",
          expenseType: "差旅报销",
          advanceOffset: "0.00",
          payee: "林一",
          payeeAccount: "6222000000001006",
          payeeBank: "中国工商银行",
          attachments: [],
          ccUserIds: [],
          readUserIds: [],
          lines: [
            {
              id: uid("line"),
              projectId,
              date,
              category: "差旅交通",
              amount,
              tax: "0.00",
              nonDeductibleTax: "0.00",
              invoiceNumber: "",
              payer: "员工垫付",
              remark: "",
            },
          ],
        });
    }
    const cc = s.expenses.find((e) => e.id === "ex1");
    if (cc && !cc.ccUserIds?.includes("u-linyi")) cc.ccUserIds?.push("u-linyi");
  }
  s.dataModelVersion = 2;
  return s;
}
