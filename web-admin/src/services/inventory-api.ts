import { request } from "./backend-api";
import { money } from "../utils/money";
export const inventoryTypes: Record<string, string> = {
  COMPANY: "公司仓",
  PROJECT: "项目仓",
  CONSUMABLE: "耗材 / 礼品",
  EQUIPMENT: "设备",
  PURCHASE_IN: "采购入库",
  CONSUME_OUT: "实际耗用出库",
  RETURN_IN: "原单退料",
};
export const inventoryStatuses: Record<string, string> = {
  DRAFT: "草稿",
  PENDING: "待审核",
  RETURNED: "已退回",
  APPROVED: "已批准",
  POSTED: "已过账",
  CANCELLED: "已作废",
};
export function quantity(value: unknown) {
  return value == null
    ? "—"
    : String(value)
        .replace(/(\.\d*?)0+$/, "$1")
        .replace(/\.$/, "");
}
export function cell(row: any, key: string) {
  const value = row[key];
  if (value == null || value === "") return "—";
  if (key === "enabled") return value ? "已启用" : "已停用";
  if (key === "frozen" && typeof value === "boolean")
    return value ? "已冻结" : "正常";
  if (key === "status") return inventoryStatuses[value] || value;
  if (["warehouseType", "documentType", "kind"].includes(key))
    return inventoryTypes[value] || value;
  if (key === "unitCost") return quantity(value);
  if (["amount", "amountAfter", "totalAmount"].includes(key))
    return key === "totalAmount" &&
      row.documentType !== "PURCHASE_IN" &&
      row.status !== "POSTED"
      ? "待过账计价"
      : money(value, false);
  if (
    ["quantity", "quantityAfter", "reserved", "frozen", "available"].includes(
      key,
    )
  )
    return quantity(value);
  if (["updatedAt", "createdAt"].includes(key))
    return String(value).replace("T", " ").slice(0, 19);
  return String(value);
}
export function lineAmount(q: string, p: string) {
  if (!/^\d{1,12}(\.\d{1,4})?$/.test(q) || !/^\d{1,12}(\.\d{1,6})?$/.test(p))
    return "0.00";
  const scaled = (s: string, n: number) => {
    const [a, b = ""] = s.split(".");
    return BigInt(a! + b.padEnd(n, "0"));
  };
  const cents = (scaled(q, 4) * scaled(p, 6) + 50000000n) / 100000000n;
  return `${cents / 100n}.${String(cents % 100n).padStart(2, "0")}`;
}
export async function options(kind: string, keyword = "") {
  return request<any[]>(
    `/api/inventory/options/${kind}?keyword=${encodeURIComponent(keyword)}`,
  );
}
