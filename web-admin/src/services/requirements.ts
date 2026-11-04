import source from "../data/page-specifications.json";
import { createSeed } from "../data/seed";
import { defaultUsers } from "../data/migrate";
export interface RequirementField {
  label: string;
  group: string;
  required: boolean | null;
}
export interface RequirementAction {
  label: string;
  group: string;
}
export interface RequirementPage {
  id: string;
  title: string;
  priority: string;
  module: string;
  roles: string;
  purpose: string;
  filtersText: string;
  columnsText: string;
  formText: string;
  actionsText: string;
  rules: string;
  links: string;
  api: string;
  acceptance: string;
  layout: string;
  filters: string[];
  columns: string[];
  form: RequirementField[];
  actions: RequirementAction[];
  businessRoute: string | null;
  implementation: string;
  reviewRoute: string;
}
export const pageSpecifications = source.pages as RequirementPage[];
export const specificationSource = {
  name: source.source,
  hash: source.source_sha256,
  version: source.version,
};
export const requirementModules = [
  ...new Set(pageSpecifications.map((p) => p.module)),
];
export type ControlKind =
  | "text"
  | "textarea"
  | "select"
  | "date"
  | "daterange"
  | "month"
  | "year"
  | "number"
  | "money"
  | "attachment";
const sample = createSeed();
export function fieldKind(label: string, filter = false): ControlKind {
  if (/附件|上传|回函|电子档案|证据/.test(label))
    return filter ? "text" : "attachment";
  if (
    /说明|原因|意见|备注|策略|日志|差异明细|变更差异|审批链|预览|影响对象/.test(
      label,
    )
  )
    return filter ? "text" : "textarea";
  if (/年度|会计年/.test(label)) return "year";
  if (/期间|月份|年月/.test(label)) return filter ? "daterange" : "month";
  if (
    /日期|时间|发生日|起止|到期|截止日|签署日|签收日|生效日|开票日/.test(label)
  )
    return filter || /起止|区间/.test(label) ? "daterange" : "date";
  if (
    /金额|单价|价税|合同额|总额|税额|余额|预算额|估计|核销额|差额|成本额|应付额|申请额|^(含税|未税额)$/.test(
      label,
    )
  )
    return "money";
  if (/数量|排序|次数|天数|时限/.test(label)) return "number";
  if (
    /状态|类型|类别|法人|主体|项目|部门|人员|员工|申请人|负责人|仓库|单位|币种|科目|税率|口径|是否|启停|生效|纳税身份|对手方|客户|供应商|角色|权限|支付方|收支|待我处理/.test(
      label,
    )
  )
    return "select";
  return "text";
}
export const controlKindLabels: Record<ControlKind, string> = {
  text: "文本",
  textarea: "多行文本",
  select: "选择",
  date: "日期",
  daterange: "日期区间",
  month: "会计月份",
  year: "年度",
  number: "数量",
  money: "金额",
  attachment: "附件",
};
export function fieldOptions(label: string, page: RequirementPage): string[] {
  if (/仓库类型|仓库性质/.test(label)) return ["公司仓", "项目仓"];
  if (/仓库/.test(label))
    return [...new Set(sample.stock.map((s) => s.warehouse))];
  if (/法人|法律主体/.test(label))
    return ["领飞科技有限公司", "领飞工程有限公司"];
  if (/币种/.test(label)) return ["人民币 CNY"];
  if (/项目/.test(label)) return sample.projects.slice(0, 4).map((p) => p.name);
  if (/客户/.test(label))
    return sample.projects.slice(0, 3).map((p) => p.customer);
  if (/供应商|对手方/.test(label))
    return [...new Set(sample.ledger.map((l) => l.party))].slice(0, 4);
  if (/部门/.test(label))
    return [...new Set(defaultUsers.map((u) => u.department))];
  if (/员工|人员|申请人|负责人|发布人|库管人/.test(label))
    return defaultUsers.slice(0, 6).map((u) => u.name);
  if (/待我处理/.test(label)) return ["待我处理", "我发起的", "抄送我的"];
  if (/已读|阅读状态/.test(label)) return ["未读", "已读"];
  if (/启停|启用|是否|生效状态/.test(label)) return ["启用", "停用"];
  if (/口径/.test(label)) return ["经营确认（含未过账）", "仅已过账来源"];
  if (/支付方/.test(label)) return ["员工垫付", "公司卡"];
  if (/收支/.test(label)) return ["收入", "支出"];
  if (/费用类型|费用类别/.test(label))
    return sample.dictionaries
      .filter((d) => d.type === "费用类别" && d.enabled)
      .map((d) => d.name);
  if (/物料类别|物料分类/.test(label)) return ["商务礼品", "项目设备"];
  if (/类型|类别/.test(label))
    return /字典/.test(label) ? ["费用类别", "物料分类", "项目类型"] : [];
  if (/状态/.test(label)) {
    const n = Number(page.id.slice(3));
    if (n >= 15 && n <= 22)
      return ["草稿", "审批中", "进行中", "已暂停", "已结项"];
    if (n >= 31 && n <= 33)
      return ["草稿", "待复核", "待付款", "已完成", "已退回"];
    if (n >= 34 && n <= 41) return ["未核销", "部分核销", "已结清"];
    if (n >= 42 && n <= 47)
      return ["待确认", "已确认", "待认领", "部分认领", "已认领"];
    if (n >= 65 && n <= 92)
      return ["草稿", "待审核", "已批准", "在途", "已完成", "已退回"];
    return ["草稿", "待审核", "已通过", "已退回", "已完成"];
  }
  return [];
}
export function sampleFieldValue(
  label: string,
  page: RequirementPage,
  index = 0,
): string {
  if (/编号|单号|编码|代码|任务号|凭证号|ID/.test(label))
    return `${page.id.replace("UI-", "")}-202611-${String(index + 1).padStart(3, "0")}`;
  if (/项目/.test(label)) return sample.projects[index % 2]!.name;
  if (/法人|主体/.test(label)) return "领飞科技有限公司";
  if (/客户|往来单位|对手方/.test(label))
    return sample.projects[index % 2]!.customer;
  if (/供应商/.test(label)) return "锐联智能设备有限公司";
  if (/金额|合同额|收入|实收|实付|成本|余额|合计|预算|差额|单价/.test(label))
    return (index ? 2560 : 1000).toLocaleString("zh-CN", {
      minimumFractionDigits: 2,
    });
  if (/率/.test(label)) return "—";
  if (/日期|时间|期间|年月/.test(label)) return "2026-11-04";
  if (/数量|账面|冻结|预留|可用|在途|次数/.test(label))
    return label === "冻结" || label === "在途" ? "0" : "10";
  if (/启停|启用|生效状态/.test(label)) return "启用";
  if (/状态/.test(label)) return fieldOptions("状态", page)[0] || "草稿";
  if (/仓库/.test(label)) return "公司物料仓";
  if (/物料/.test(label)) return "商务礼盒";
  if (/人员|申请人|负责人|处理人|库管人|发起人|员工/.test(label))
    return defaultUsers[index % 2]!.name;
  if (/标题|名称|摘要/.test(label)) return `${page.title}样例 ${index + 1}`;
  if (/币种/.test(label)) return "CNY";
  return "—";
}
export interface ReviewRecord {
  pageId: string;
  status: "待确认" | "需调整" | "已确认";
  note: string;
  reviewer: string;
  updatedAt: string;
}
export function pageFieldDefinitions(p: RequirementPage) {
  const field = (
    area: string,
    label: string,
    filter: boolean,
    display = false,
  ) => {
    const kind = display ? "display" : fieldKind(label, filter);
    const options = display ? [] : fieldOptions(label, p);
    return {
      area,
      label,
      control: kind,
      controlLabel: display
        ? "展示字段"
        : controlKindLabels[kind as ControlKind],
      required: null,
      requiredLabel: display ? "—" : "待确认",
      options,
      optionsLabel: display
        ? "按来源业务单取数"
        : options.join("、") || "按业务字典及规则确认",
      controlStatus: display ? "来源字段" : "初步建议",
      length: null,
      precision: null,
    };
  };
  return [
    ...p.filters.map((l) => field("查询筛选", l, true)),
    ...p.columns.map((l) => field("列表展示", l, false, true)),
    ...p.form.map((f) =>
      field(f.group ? `表单 · ${f.group}` : "新建 / 详情", f.label, false),
    ),
  ];
}
export interface ReviewDocument {
  version: 1;
  sourceHash: string;
  records: Record<string, ReviewRecord>;
}
export const REVIEW_STORAGE_KEY = "lingfei-page-requirements-review-v1";
export function restoreReview(raw: string | null): ReviewDocument {
  const fresh: ReviewDocument = {
    version: 1,
    sourceHash: specificationSource.hash,
    records: {},
  };
  if (!raw) return fresh;
  try {
    const parsed = JSON.parse(raw);
    if (parsed.version !== 1 || !parsed.records) return fresh;
    for (const [id, value] of Object.entries(parsed.records)) {
      const r = value as ReviewRecord;
      if (
        !pageSpecifications.some((p) => p.id === id) ||
        !["待确认", "需调整", "已确认"].includes(r.status)
      )
        continue;
      fresh.records[id] = {
        pageId: id,
        status: parsed.sourceHash === fresh.sourceHash ? r.status : "待确认",
        note: typeof r.note === "string" ? r.note : "",
        reviewer: typeof r.reviewer === "string" ? r.reviewer : "",
        updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : "",
      };
    }
  } catch {}
  return fresh;
}
