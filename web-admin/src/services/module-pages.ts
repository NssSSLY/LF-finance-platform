import { businessDefinition } from "../navigation/catalogue";
import { fieldKind, fieldOptions, type RequirementPage } from "./requirements";
import { cents, today, uid } from "../utils/money";
import { validDay } from "../composables/query";
export interface ModuleRecord {
  id: string;
  code: string;
  status: string;
  entityId: string;
  values: Record<string, any>;
  createdAt: string;
  updatedAt: string;
  creator: string;
  audit: { time: string; actor: string; action: string; note: string }[];
  attachments: import("../models/business").Attachment[];
}
export type ModuleAction =
  | "create"
  | "copy"
  | "edit"
  | "detail"
  | "submit"
  | "withdraw"
  | "review"
  | "reject"
  | "cancel"
  | "enable"
  | "disable"
  | "export"
  | "import"
  | "print"
  | "linked"
  | "read"
  | "readAll"
  | "backend";
export function pageCapabilities(p: RequirementPage) {
  const kinds = p.actions.map((a) => actionKind(a.label));
  return {
    edit: kinds.includes("create") || kinds.includes("edit"),
    submit: p.actions.some((a) => /提交|送审/.test(a.label)),
    review: kinds.includes("review"),
  };
}
export function actionKind(label: string): ModuleAction {
  if (/复制/.test(label)) return "copy";
  if (/^全部已读/.test(label)) return "readAll";
  if (/^(已读|标记已读)/.test(label)) return "read";
  if (/导出|下载|导出模板/.test(label)) return "export";
  if (/导入|上传/.test(label)) return "import";
  if (
    /付款执行|发起支付|网银|过账|记账|关账|月结|反结|纳税|申报|验真|补查|重放|同步|连接测试|查询真实|人工重放|重发/.test(
      label,
    )
  )
    return "backend";
  if (/新建|新增|创建|登记|申请|生成草稿|生成.*草稿|生成.*申请/.test(label))
    return "create";
  if (/编辑|修改|维护|补充/.test(label)) return "edit";
  if (/审核|复核|通过|批准|确认一致|验收/.test(label)) return "review";
  if (/驳回|退回|拒收/.test(label)) return "reject";
  if (/撤回|撤销未/.test(label)) return "withdraw";
  if (/作废|取消|终止|冲回/.test(label)) return "cancel";
  if (/停用|禁用/.test(label)) return "disable";
  if (/启用|发布/.test(label)) return "enable";
  if (/提交|送审|保存|暂存/.test(label)) return "submit";
  if (/打印/.test(label)) return "print";
  if (/查看|预览|明细|详情|历史|追溯|流水|轨迹/.test(label)) return "detail";
  return "linked";
}
export function fieldKey(index: number) {
  return `field-${index}`;
}
export function moduleOptions(label: string, p: RequirementPage) {
  if (/^(主体|法律主体|法人)$/.test(label))
    return ["领飞科技有限公司", "领飞工程有限公司"];
  const special: [RegExp, string[]][] = [
    [/合同类型|合同性质/, ["销售合同", "采购合同", "服务合同", "分包合同"]],
    [/付款类型/, ["报销款", "采购款", "员工借款", "预付款"]],
    [/项目类型/, ["系统集成", "软件开发", "设备交付", "技术服务"]],
    [/会计制度/, ["企业会计准则", "小企业会计准则"]],
    [/纳税身份/, ["一般纳税人", "小规模纳税人"]],
    [/科目/, ["银行存款", "应收账款", "主营业务成本", "管理费用"]],
    [/税种/, ["增值税", "附加税费", "企业所得税"]],
    [/税率/, ["0%", "1%", "3%", "6%", "9%", "13%"]],
    [/发票类型|发票种类/, ["增值税专用发票", "普通发票"]],
    [/审核结果/, ["通过", "退回"]],
    [/处理方式/, ["正常处理", "退回补正"]],
  ];
  const found = special.find(([re]) => re.test(label));
  return found?.[1] || fieldOptions(label, p);
}
export function rowValue(
  row: ModuleRecord,
  label: string,
  p: RequirementPage,
): any {
  if (p.id === "UI-003" && /标题/.test(label))
    return row.code.endsWith("001") ? "费用报销待复核" : "采购申请审核通过";
  if (/状态|启停/.test(label)) return row.status;
  if (/(编号|单号|合同号|凭证号|订单号|到货单号|任务号)$/.test(label))
    return row.code;
  const match = p.form.findIndex((f) => f.label === label);
  if (match >= 0 && row.values[fieldKey(match)] !== undefined)
    return row.values[fieldKey(match)];
  const relaxed = p.form.findIndex(
    (f) =>
      f.label.length > 1 &&
      (f.label.includes(label) || label.includes(f.label)) &&
      !/说明|备注/.test(f.label),
  );
  if (relaxed >= 0 && row.values[fieldKey(relaxed)] !== undefined)
    return row.values[fieldKey(relaxed)];
  if (/日期|时间|签署日|到期日|业务日/.test(label))
    return row.createdAt.slice(0, 10);
  if (/人员|申请人|负责人|经办|发布人|员工|库管人/.test(label))
    return row.creator;
  if (/法人|主体/.test(label))
    return row.entityId === "lf-engineering"
      ? "领飞工程有限公司"
      : "领飞科技有限公司";
  if (/客户|对手方|往来/.test(label)) return "远景城市运营有限公司";
  if (/供应商/.test(label)) return "锐联智能设备有限公司";
  if (/项目/.test(label)) return "智慧园区数字化升级";
  if (/物料|设备名称/.test(label)) return "商务礼盒";
  if (/仓库/.test(label)) return "公司物料仓";
  if (/含税|总额|金额|余额|成本|预算|收入|原值|实收|实付|单价/.test(label))
    return "1,000.00";
  if (/税额/.test(label)) return "56.60";
  if (/比例|毛利率/.test(label)) return "30.00%";
  if (/数量|账面|预留|可用|冻结|在途/.test(label))
    return /冻结|在途/.test(label) ? "0" : "10";
  if (/标题|名称|摘要|事由/.test(label)) return `${p.title}记录`;
  if (/币种/.test(label)) return "CNY";
  if (/版本/.test(label)) return "1";
  return row.values[`column-${label}`] ?? "—";
}
export function displayValue(value: any): string {
  if (Array.isArray(value)) {
    if (value[0] && typeof value[0] === "object")
      return `${value.length} 个附件`;
    return value.join(" 至 ");
  }
  return value === null || value === undefined || value === ""
    ? "—"
    : String(value);
}
export function seedModuleRecords(pageId: string): ModuleRecord[] {
  const p = businessDefinition(pageId)!;
  const prefix =
    pageId === "UI-023"
      ? "HT"
      : pageId === "UI-028"
        ? "PO"
        : pageId.startsWith("UI-0")
          ? "YW"
          : "DJ";
  return [0, 1].map((i) => ({
    id: `initial-${pageId}-${i}`,
    code: `${prefix}-${today().replaceAll("-", "")}-${String(i + 1).padStart(3, "0")}`,
    status:
      pageId === "UI-003"
        ? i
          ? "已读"
          : "未读"
        : pageId === "UI-010"
          ? "成功"
          : i
            ? "待审核"
            : "草稿",
    entityId: "lf-tech",
    values: Object.fromEntries(
      p.form.map((f, n) => {
        const options = moduleOptions(f.label, p);
        const kind = fieldKind(f.label);
        return [
          fieldKey(n),
          /名称|事由|标题/.test(f.label)
            ? `${p.title}${i ? "二" : "一"}`
            : kind === "daterange"
              ? [today(), today()]
              : kind === "month"
                ? today().slice(0, 7)
                : kind === "year"
                  ? today().slice(0, 4)
                  : kind === "date"
                    ? today()
                    : kind === "money"
                      ? /税额/.test(f.label)
                        ? "56.60"
                        : "1000.00"
                      : options.length
                        ? options[Math.min(i, options.length - 1)]!
                        : "",
        ];
      }),
    ),
    createdAt: today(),
    updatedAt: today(),
    creator: i ? "张明" : "林一",
    audit: [],
    attachments: [],
  }));
}
export function validateModuleValues(
  p: RequirementPage,
  values: Record<string, any>,
) {
  for (const [fIndex, f] of p.form.entries()) {
    const value = values[fieldKey(fIndex)];
    if (value === null || value === undefined || value === "") continue;
    const kind = fieldKind(f.label);
    if (kind === "money" && cents(String(value)) < 0n)
      throw new Error(`${f.label}不能为负数`);
    if (kind === "date" && !validDay(String(value)))
      throw new Error(`${f.label}格式不正确`);
    if (
      kind === "daterange" &&
      (!Array.isArray(value) ||
        !validDay(value[0]) ||
        !validDay(value[1]) ||
        value[0] > value[1])
    )
      throw new Error(`${f.label}起止日期不正确`);
    if (
      kind === "number" &&
      (!Number.isFinite(Number(value)) || Number(value) < 0)
    )
      throw new Error(`${f.label}须为非负数`);
  }
}
export function transitionRecord(
  record: ModuleRecord,
  action: ModuleAction,
  actor: string,
  note = "",
) {
  const status = record.status;
  if (action === "read") record.status = "已读";
  else if (action === "submit") {
    if (!["草稿", "已退回", "待补正"].includes(status))
      throw new Error("当前状态不能提交");
    record.status = "待审核";
  } else if (action === "withdraw") {
    if (status !== "待审核") throw new Error("仅可撤回待审核单据");
    record.status = "草稿";
  } else if (action === "review" || action === "reject") {
    if (status !== "待审核") throw new Error("当前单据不处于待审核状态");
    if (note.trim().length < 2) throw new Error("请填写处理意见");
    record.status = action === "review" ? "已审核" : "已退回";
  } else if (action === "cancel") {
    if (!["草稿", "待审核", "已退回"].includes(status))
      throw new Error("当前状态不能作废");
    record.status = "已作废";
  } else if (action === "enable") record.status = "启用";
  else if (action === "disable") record.status = "停用";
  else throw new Error("该操作需要在对应业务单中处理");
  const label: Partial<Record<ModuleAction, string>> = {
    submit: "提交审核",
    withdraw: "撤回",
    review: "审核通过",
    reject: "退回",
    cancel: "作废",
    enable: "启用",
    disable: "停用",
    read: "标记已读",
  };
  record.updatedAt = new Date().toISOString();
  record.audit.unshift({
    time: record.updatedAt,
    actor,
    action: label[action]!,
    note,
  });
}
export function newModuleRecord(
  p: RequirementPage,
  values: Record<string, any>,
  actor: string,
  entityId: string,
): ModuleRecord {
  const codeField = p.form.findIndex((f) =>
    /^(编号|合同号|合同编号|单据编号|编码|代码)$/.test(f.label),
  );
  const entityField = p.form.findIndex((f) =>
    /^(主体|法律主体|法人)$/.test(f.label),
  );
  return {
    id: uid("business-record"),
    code: String(
      values[fieldKey(codeField)] ||
        `DJ-${today().replaceAll("-", "")}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`,
    ),
    status: "草稿",
    entityId: String(values[fieldKey(entityField)] || "").includes("工程")
      ? "lf-engineering"
      : entityId,
    values: JSON.parse(JSON.stringify(values)),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    creator: actor,
    audit: [],
    attachments: [],
  };
}
