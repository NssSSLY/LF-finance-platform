/** Money stays as decimal strings. Charts may convert to Number for visual scales only. */
export function cents(value: string): bigint {
  if (!/^-?\d+(\.\d{1,2})?$/.test(value))
    throw new Error("金额须为最多两位小数的十进制数");
  const negative = value.startsWith("-");
  const [whole, decimal = ""] = value.replace("-", "").split(".");
  const result = BigInt(whole!) * 100n + BigInt(decimal.padEnd(2, "0"));
  return negative ? -result : result;
}
export function decimal(value: bigint): string {
  const abs = value < 0n ? -value : value;
  return `${value < 0n ? "-" : ""}${abs / 100n}.${String(abs % 100n).padStart(2, "0")}`;
}
export const sumMoney = (values: string[]) =>
  decimal(values.reduce((a, b) => a + cents(b), 0n));
export const subtractMoney = (a: string, b: string) =>
  decimal(cents(a) - cents(b));
export const multiplyMoney = (a: string, count: number) => {
  if (!Number.isSafeInteger(count)) throw new Error("数量必须为安全整数");
  return decimal(cents(a) * BigInt(count));
};
export function money(value: string, symbol = true): string {
  const normalized = decimal(cents(value));
  const [integer, fraction] = normalized.split(".");
  return `${symbol ? "¥ " : ""}${integer!.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${fraction}`;
}
export function wan(value: string): string {
  const amount = cents(value);
  const scaled = ((amount < 0n ? -amount : amount) + 5000n) / 10000n;
  return `${amount < 0n ? "-" : ""}${scaled / 100n}.${String(scaled % 100n).padStart(2, "0")}`;
}
export const today = () => new Date().toLocaleDateString("sv-SE");
export const uid = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
export function downloadCsv(
  filename: string,
  headers: string[],
  rows: unknown[][],
) {
  const cell = (v: unknown) => {
    let text = String(v ?? "");
    if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const blob = new Blob(
    [
      "\uFEFF" +
        [headers, ...rows].map((row) => row.map(cell).join(",")).join("\r\n"),
    ],
    { type: "text/csv;charset=utf-8" },
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
