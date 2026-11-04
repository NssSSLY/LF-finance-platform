import { importSchemas } from "./import-schema";
import type { ImportKind } from "../models/business";
import type { ImportError, SourceRow } from "./imports";
import { downloadBlob } from "./files";
export const MAX_FILE_SIZE = 10 * 1024 * 1024;
export function parseCsv(text: string): string[][] {
  text = text.replace(/^\uFEFF/, "");
  const first = text.split(/\r?\n/)[0] || "";
  const delimiter = first.includes("\t")
    ? "\t"
    : first.includes(";") && !first.includes(",")
      ? ";"
      : ",";
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false,
    closed = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else cell += char;
    } else if (char === '"') {
      if (cell || closed) throw new Error("CSV引号格式不正确");
      quoted = true;
    } else if (char === delimiter) {
      row.push(cell);
      cell = "";
      closed = false;
    } else if (char === "\r" || char === "\n") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      closed = false;
    } else {
      if (closed && !/\s/.test(char))
        throw new Error("CSV闭引号后包含非法字符");
      if (!closed) cell += char;
    }
  }
  if (quoted) throw new Error("CSV文件有未闭合引号");
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}
export function checkZipLimits(buffer: ArrayBuffer) {
  const v = new DataView(buffer);
  let end = -1;
  for (
    let i = buffer.byteLength - 22;
    i >= Math.max(0, buffer.byteLength - 65557);
    i--
  )
    if (v.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw new Error("不是有效的xlsx文件");
  const count = v.getUint16(end + 10, true);
  let pos = v.getUint32(end + 16, true),
    sum = 0;
  if (count === 65535 || count > 5000)
    throw new Error("工作簿结构过大，不支持此文件");
  for (let n = 0; n < count; n++) {
    if (pos + 46 > buffer.byteLength || v.getUint32(pos, true) !== 0x02014b50)
      throw new Error("工作簿目录损坏");
    sum += v.getUint32(pos + 24, true);
    if (sum > 50 * 1024 * 1024)
      throw new Error("解压后的工作簿超过50MB，请缩小数据范围");
    pos +=
      46 +
      v.getUint16(pos + 28, true) +
      v.getUint16(pos + 30, true) +
      v.getUint16(pos + 32, true);
  }
}
export async function readSpreadsheet(
  file: File,
  kind: ImportKind,
): Promise<{ rows: SourceRow[]; errors: ImportError[]; checksum: string }> {
  if (file.size > MAX_FILE_SIZE) throw new Error("文件不能超过10MB");
  const ext = file.name.toLowerCase().split(".").pop();
  if (!["xlsx", "csv"].includes(ext || ""))
    throw new Error("请选择xlsx或csv文件");
  const bytes = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const checksum = Array.from(new Uint8Array(digest))
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
  let matrix: string[][] = [];
  const errors: ImportError[] = [];
  if (ext === "csv") {
    let text;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder("gb18030").decode(bytes);
    }
    matrix = parseCsv(text);
  } else {
    checkZipLimits(bytes);
    const ExcelJS = (await import("exceljs")).default;
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes);
    const sheet = workbook.getWorksheet("数据") || workbook.worksheets[0];
    if (!sheet) throw new Error("工作簿没有数据表");
    if (sheet.rowCount > 5001 || sheet.columnCount > 100)
      throw new Error("文件最多5000行数据、100列");
    sheet.eachRow({ includeEmpty: true }, (row, n) => {
      const values: string[] = [];
      for (let col = 1; col <= sheet.columnCount; col++) {
        const cell = row.getCell(col),
          value = cell.value;
        if (cell.type === ExcelJS.ValueType.Formula) {
          errors.push({
            row: n,
            column: String(col),
            message: "不接受公式，请粘贴为值后重新导入",
            value: cell.formula || "",
          });
          values.push("");
        } else if (value instanceof Date)
          values.push(value.toISOString().slice(0, 10));
        else if (value && typeof value === "object" && "richText" in value)
          values.push(value.richText.map((t) => t.text).join(""));
        else if (value && typeof value === "object" && "text" in value)
          values.push(String(value.text));
        else
          values.push(
            value === null || value === undefined ? "" : String(value),
          );
      }
      matrix[n - 1] = values;
    });
  }
  const headers = (matrix[0] || []).map((h) => h.trim());
  const schema = importSchemas[kind];
  const known = new Map(schema.columns.map((c) => [c.label, c.key]));
  const seen = new Set<string>();
  for (const h of headers) {
    if (h && seen.has(h))
      errors.push({ row: 1, column: h, message: "列名重复", value: h });
    seen.add(h);
  }
  for (const col of schema.columns)
    if (col.required && !headers.includes(col.label))
      errors.push({
        row: 1,
        column: col.label,
        message: "缺少必填列",
        value: "",
      });
  const rows: SourceRow[] = [];
  for (let n = 1; n < matrix.length; n++) {
    const cells = matrix[n] || [];
    if (cells.every((c) => !c?.trim())) continue;
    const values: Record<string, string> = {};
    headers.forEach((h, i) => {
      const key = known.get(h);
      if (key) values[key] = cells[i]?.trim() || "";
    });
    rows.push({ row: n + 1, values });
  }
  if (rows.length > 5000) throw new Error("单次最多导入5000行数据");
  return { rows, errors, checksum };
}
export async function templateBlob(kind: ImportKind): Promise<Blob> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const schema = importSchemas[kind];
  const sheet = wb.addWorksheet("数据");
  sheet.columns = schema.columns.map((c) => ({
    header: c.label,
    key: c.key,
    width: Math.max(16, Math.min(30, c.label.length * 3 + 6)),
  }));
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF3370FF" },
  };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.getRow(1).height = 24;
  for (let row = 2; row <= 101; row++)
    for (let col = 1; col <= schema.columns.length; col++)
      sheet.getCell(row, col).numFmt = "@";
  const notes = wb.addWorksheet("填写说明");
  notes.columns = [
    { header: "字段", width: 24 },
    { header: "必填", width: 10 },
    { header: "填写规则", width: 65 },
    { header: "示例", width: 26 },
  ];
  notes.addRow(["业务规则", "", schema.note, ""]);
  for (const c of schema.columns)
    notes.addRow([
      c.label,
      c.required ? "是" : "否",
      c.note || "文本",
      c.example || "",
    ]);
  notes.addRow([
    "文件限制",
    "",
    "最大10MB、5000条；数据工作表第一行为列名；不允许公式。",
    "",
  ]);
  notes.getRow(1).font = { bold: true };
  const data = await wb.xlsx.writeBuffer();
  return new Blob([new Uint8Array(data).slice().buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
export async function downloadTemplate(kind: ImportKind) {
  downloadBlob(
    await templateBlob(kind),
    `${importSchemas[kind].name}导入模板.xlsx`,
  );
}
