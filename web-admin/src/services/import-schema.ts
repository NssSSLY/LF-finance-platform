import type { ImportKind, Permission } from "../models/business";
export interface ImportColumn {
  key: string;
  label: string;
  required?: boolean;
  note?: string;
  example?: string;
}
export interface ImportSchema {
  name: string;
  permission: Permission;
  columns: ImportColumn[];
  note: string;
}
const c = (
  key: string,
  label: string,
  required = false,
  note = "",
  example = "",
): ImportColumn => ({ key, label, required, note, example });
const ledgerColumns = [
  c("code", "单据编号", true),
  c("entity", "法人编码", true, "LF-KJ / LF-GC"),
  c("project", "项目编号", true),
  c("party", "往来单位", true),
  c("contract", "合同编号"),
  c("date", "账单日期", true, "YYYY-MM-DD"),
  c("due", "到期日期", true, "YYYY-MM-DD"),
  c("amount", "业务金额", true, "大于0，最多2位小数"),
  c("source", "确认依据", true, "结算、验收或期初依据；不以开票重复建单"),
  c("sourceRef", "来源单号", true),
];
export const importSchemas: Record<ImportKind, ImportSchema> = {
  projects: {
    name: "项目立项",
    permission: "project.import",
    note: "仅导入立项草稿。预算须审批生效，收入与成本实际发生额不从立项模板导入。",
    columns: [
      c("code", "项目编号", true),
      c("entity", "法人编码", true, "LF-KJ / LF-GC"),
      c("name", "项目名称", true),
      c("customer", "客户名称", true),
      c("owner", "负责人工号", true, "选择已维护人员的工号", "EMP-001"),
      c("category", "项目类型", true, "使用已启用字典"),
      c("start", "开始日期", true, "YYYY-MM-DD"),
      c("end", "结束日期", true, "YYYY-MM-DD"),
      c("budget", "项目预算", true, "大于0，最多2位小数"),
      c("estimatedRevenue", "收入估计", false, "最多2位小数"),
      c("estimatedCost", "成本估计", false, "最多2位小数"),
      c("remark", "项目说明"),
    ],
  },
  expenses: {
    name: "费用报销",
    permission: "expense.import",
    note: "一行对应一条费用明细，同报销单号合并为一张本地草稿；同单不可跨法人。普通员工只可导入本人费用。",
    columns: [
      c("code", "报销单号", true),
      c("employee", "申请人工号", true, "已维护员工工号", "EMP-006"),
      c("project", "项目编号", true),
      c("title", "费用事由", true),
      c("date", "费用日期", true, "YYYY-MM-DD"),
      c("expenseType", "报销类型", true, "差旅报销 / 日常报销 / 项目费用"),
      c("category", "费用类别", true, "已启用费用类别"),
      c("payer", "支付方", true, "员工垫付 / 公司卡"),
      c("amount", "含税金额", true, "最多2位小数"),
      c("tax", "税额", false, "不得超过含税金额"),
      c("nonDeductibleTax", "不可抵扣税额", false, "不得超过税额"),
      c("invoice", "发票号码"),
      c("payee", "收款户名"),
      c("payeeAccount", "收款账号", false, "文本格式，保留前导零"),
      c("payeeBank", "开户行"),
      c("remark", "明细说明"),
    ],
  },
  "ledger-receivable": {
    name: "应收业务单",
    permission: "ledger.import",
    note: "以结算、验收或期初依据建立应收，初始已核销额为0；导入不生成资金、成本或凭证。",
    columns: ledgerColumns,
  },
  "ledger-payable": {
    name: "应付业务单",
    permission: "ledger.import",
    note: "以结算、验收或期初依据建立应付，初始已核销额为0；导入不生成资金、成本或凭证。",
    columns: ledgerColumns,
  },
  stock: {
    name: "期初库存",
    permission: "inventory.import",
    note: "仅新增期初库存组合，不覆盖已有库存；公司仓项目为空，项目仓必须绑定同法人项目。",
    columns: [
      c("entity", "法人编码", true, "LF-KJ / LF-GC"),
      c("sku", "物料编码", true),
      c("name", "物料名称", true),
      c("specification", "规格型号"),
      c("category", "物料分类", true),
      c("warehouseType", "仓库类型", true, "公司仓 / 项目仓"),
      c("warehouse", "仓库名称", true),
      c("location", "库位"),
      c("project", "项目编号"),
      c("batch", "批次"),
      c("unit", "基本单位", true),
      c("quantity", "期初数量", true, "按当前物料主单位填写整数"),
      c("unitCost", "单位成本", true, "非负，最多2位小数"),
      c("minimum", "安全库存", false, "非负整数"),
      c("date", "期初日期", true, "不得晚于当前日期"),
    ],
  },
  bank: {
    name: "银行流水",
    permission: "bank.import",
    note: "同银行账户与银行交易号去重；导入后处于待认领，不直接确认实付、核销、成本或会计凭证。",
    columns: [
      c("account", "银行账户编号", true, "在资金账户清单中查看"),
      c("transactionNo", "银行交易号", true, "银行唯一交易编号"),
      c("date", "交易日期", true, "YYYY-MM-DD"),
      c("direction", "收支方向", true, "收入 / 支出"),
      c("party", "对方户名", true),
      c("partyAccount", "对方账号"),
      c("amount", "交易金额", true, "正数，最多2位小数"),
      c("summary", "交易摘要"),
    ],
  },
  dictionary: {
    name: "业务字典",
    permission: "dictionary.import",
    note: "导入的字典项保持停用，复核后发布；同类型及法人范围下编码唯一，不能改写已引用编码。",
    columns: [
      c("type", "字典类型", true, "费用类别 / 物料分类 / 项目类型"),
      c("code", "项编码", true, "大写字母、数字、下划线"),
      c("name", "显示名称", true),
      c("entity", "适用法人", false, "空表示共用；LF-KJ / LF-GC"),
      c("sort", "排序", false, "非负整数"),
      c("from", "生效日期", true, "YYYY-MM-DD"),
      c("to", "失效日期", false, "YYYY-MM-DD，不早于生效日期"),
    ],
  },
};
