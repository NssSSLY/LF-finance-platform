import type { Permission } from "../models/business";
import { pageSpecifications } from "../services/requirements";
export interface MenuNode {
  id: string;
  title: string;
  icon: string;
  path?: string;
  pageId?: string;
  permission?: Permission;
  children?: MenuNode[];
}
export interface SystemPage {
  id: string;
  title: string;
  path: string;
  icon: string;
  permission?: Permission;
  parents: { id: string; title: string; path: string }[];
}
type Leaf = [number, string, string?];
const original: Record<number, string> = {
  1: "/boards/overview",
  2: "/",
  6: "/access",
  9: "/integrations/dingtalk",
  15: "/projects",
  20: "/boards/projects",
  31: "/expenses",
  34: "/ledger",
  43: "/treasury",
  59: "/reports",
  73: "/inventory",
  94: "/settings",
};
function leaf(
  prefix: string,
  icon: string,
  permission: Permission | undefined,
  [n, title, slug]: Leaf,
): MenuNode {
  return {
    id: `page-${n}`,
    title,
    icon,
    pageId: `UI-${String(n).padStart(3, "0")}`,
    path: original[n] || `${prefix}/${slug || String(n)}`,
    permission,
  };
}
function group(
  id: string,
  title: string,
  icon: string,
  permission: Permission | undefined,
  items: Leaf[],
  prefix = `/${id}`,
): MenuNode {
  return {
    id,
    title,
    icon,
    children: items.map((x) => leaf(prefix, icon, permission, x)),
  };
}
export const menuTree: MenuNode[] = [
  group("workspace", "工作台", "dashboard", undefined, [
    [2, "我的工作台"],
    [1, "经营总览"],
    [3, "消息中心", "messages"],
  ]),
  group("projects", "项目管理", "project", "project.read", [
    [15, "项目台账"],
    [16, "项目档案", "profile"],
    [17, "项目预算", "budgets"],
    [18, "成本归集", "costs"],
    [19, "收入与验收", "revenue"],
    [20, "项目经营看板"],
    [21, "费用分摊", "allocations"],
    [22, "项目收尾", "closing"],
    [93, "项目阶段与成员", "members"],
  ]),
  group("contracts", "合同管理", "contract", "project.read", [
    [23, "销售合同", "sales"],
    [24, "合同履约", "performance"],
    [25, "采购与分包合同", "purchase"],
    [26, "合同变更", "changes"],
  ]),
  group("procurement", "采购管理", "purchase", "project.read", [
    [27, "采购申请", "requests"],
    [28, "采购订单", "orders"],
    [29, "到货与服务验收", "acceptance"],
    [92, "采购三单匹配", "matching"],
  ]),
  group("expenses", "费用管理", "expense", "expense.read", [
    [30, "费用申请", "requests"],
    [31, "费用报销"],
    [32, "报销审核", "reviews"],
    [33, "员工借还款", "advances"],
  ]),
  {
    id: "ledger",
    title: "往来管理",
    icon: "ledger",
    children: [
      group(
        "receivables",
        "应收管理",
        "ledger",
        "ledger.read",
        [
          [34, "应收台账"],
          [35, "回款认领", "receipts"],
          [36, "应收核销", "allocations"],
          [37, "催收与信用", "collection"],
        ],
        "/receivables",
      ),
      group(
        "payables",
        "应付管理",
        "ledger",
        "ledger.read",
        [
          [38, "应付台账", "ledger"],
          [39, "预付登记", "prepayments"],
          [40, "应付核销", "allocations"],
        ],
        "/payables",
      ),
      leaf("/ledger", "ledger", "ledger.read", [
        41,
        "往来对账",
        "reconciliation",
      ]),
    ],
  },
  group("treasury", "资金管理", "treasury", "treasury.read", [
    [42, "付款申请", "requests"],
    [43, "付款执行"],
    [44, "转账与退款", "transfers"],
    [45, "银行流水", "statements"],
    [46, "资金计划", "plans"],
    [47, "银行余额与对账", "reconciliation"],
  ]),
  group("invoices", "发票管理", "invoice", "ledger.read", [
    [48, "开票申请", "requests"],
    [49, "销项发票", "sales"],
    [50, "进项发票", "purchase"],
  ]),
  group("accounting", "财务核算", "accounting", "ledger.read", [
    [51, "凭证模板", "templates"],
    [52, "凭证草稿", "drafts"],
    [53, "记账凭证", "vouchers"],
    [54, "总账与明细账", "ledger"],
    [55, "财务报表", "statements"],
    [56, "期末处理", "period-end"],
    [57, "结账控制台", "closing"],
  ]),
  group("assets", "资产管理", "asset", "inventory.read", [
    [58, "固定资产与人工成本", "cards"],
    [91, "项目设备台账", "project-equipment"],
  ]),
  group("reports", "报表中心", "report", "reports.read", [
    [59, "经营分析"],
    [60, "预算与成本差异", "variance"],
  ]),
  group("tax", "税务管理", "tax", "ledger.read", [
    [61, "税种与政策", "policies"],
    [62, "税务测算与申报", "declarations"],
    [63, "完税与税会差异", "payments"],
  ]),
  {
    id: "warehouse",
    title: "仓储管理",
    icon: "inventory",
    children: [
      group(
        "warehouse-master",
        "仓储档案",
        "inventory",
        "inventory.read",
        [
          [65, "仓库档案", "warehouses"],
          [66, "库区与库位", "locations"],
          [67, "物料档案", "materials"],
          [68, "单位与条码", "units"],
          [69, "供应商物料价目", "prices"],
        ],
        "/warehouse/master",
      ),
      group(
        "warehouse-inbound",
        "入库管理",
        "inventory",
        "inventory.read",
        [
          [70, "到货与质检", "inspection"],
          [71, "采购入库", "purchase"],
          [72, "其他入库", "other"],
          [83, "采购退货", "returns"],
        ],
        "/warehouse/inbound",
      ),
      group(
        "warehouse-stock",
        "库存台账",
        "inventory",
        "inventory.read",
        [
          [73, "库存余额"],
          [74, "批次与序列号", "batches"],
          [88, "库存预警", "warnings"],
          [89, "收发存与追溯", "movements"],
        ],
        "/warehouse/stock",
      ),
      group(
        "warehouse-issue",
        "领用与借还",
        "inventory",
        "inventory.read",
        [
          [75, "项目备料计划", "plans"],
          [76, "领用申请", "requests"],
          [77, "公司仓领用出库", "company"],
          [78, "项目仓耗用", "consumption"],
          [82, "项目余料退库", "returns"],
          [84, "借用与归还", "loans"],
        ],
        "/warehouse/issues",
      ),
      group(
        "warehouse-transfer",
        "仓间调拨",
        "inventory",
        "inventory.read",
        [
          [79, "调拨申请", "requests"],
          [80, "调拨出库与在途", "dispatch"],
          [81, "调拨签收", "receipts"],
        ],
        "/warehouse/transfers",
      ),
      group(
        "warehouse-count",
        "库存盘点",
        "inventory",
        "inventory.read",
        [
          [85, "盘点计划", "plans"],
          [86, "实盘与复盘", "results"],
          [87, "盘盈亏与报废", "adjustments"],
        ],
        "/warehouse/counts",
      ),
      leaf("/warehouse", "inventory", "inventory.read", [
        90,
        "物料成本结转",
        "costs",
      ]),
    ],
  },
  group("master-data", "基础资料", "master", "dictionary.read", [
    [11, "客户档案", "customers"],
    [12, "供应商与收款账户", "suppliers"],
    [13, "公司银行账户", "bank-accounts"],
    [14, "会计科目", "subjects"],
  ]),
  group("system", "系统管理", "settings", "dictionary.read", [
    [4, "法人账套与期间", "entities"],
    [5, "组织与考勤", "organization"],
    [6, "角色与数据权限"],
    [7, "审核规则与审批映射", "workflows"],
    [8, "费用与税率参数", "parameters"],
    [9, "钉钉接入"],
    [10, "操作审计", "audit"],
    [64, "电子档案", "archives"],
    [94, "业务字典"],
    [95, "字典版本与发布", "dictionary-versions"],
  ]),
];
function visit(
  nodes: MenuNode[],
  parents: SystemPage["parents"] = [],
): SystemPage[] {
  return nodes.flatMap((n) => {
    if (n.children) {
      const first = firstPath(n);
      return visit(n.children, [
        ...parents,
        { id: n.id, title: n.title, path: first },
      ]);
    }
    return [
      {
        id: n.pageId!,
        path: n.path!,
        title: n.title,
        icon: n.icon,
        permission: n.permission,
        parents,
      },
    ];
  });
}
export function firstPath(node: MenuNode): string {
  return node.path || firstPath(node.children![0]!);
}
export const systemPages = visit(menuTree);
const byId = new Map(systemPages.map((p) => [p.id, p]));
for (const n of [1, 20])
  byId.get(`UI-${String(n).padStart(3, "0")}`)!.permission =
    n === 1 ? "dashboard.company" : "dashboard.project";
for (const [n, permission] of [
  [5, "integrations.read"],
  [6, "access.manage"],
  [7, "expense.review"],
  [9, "integrations.read"],
  [10, "access.manage"],
] as const)
  byId.get(`UI-${String(n).padStart(3, "0")}`)!.permission = permission;
// Leaf permissions are shared by the router and menu, so hiding a menu never replaces route checks.
function sync(nodes: MenuNode[]) {
  for (const n of nodes) {
    if (n.children) sync(n.children);
    else n.permission = byId.get(n.pageId!)?.permission;
  }
}
sync(menuTree);
export const pageById = (id: string) => byId.get(id);
export const pageByPath = (path: string) =>
  systemPages.find((p) => p.path === path);
export function visibleMenus(
  can: (permission: Permission) => boolean,
  nodes = menuTree,
): MenuNode[] {
  return nodes.flatMap((n) => {
    if (n.children) {
      const children = visibleMenus(can, n.children);
      return children.length ? [{ ...n, children }] : [];
    }
    return !n.permission || can(n.permission) ? [n] : [];
  });
}
export function businessDefinition(id: string) {
  const source = pageSpecifications.find((p) => p.id === id);
  const page = byId.get(id);
  return source && page ? { ...source, title: page.title } : undefined;
}
