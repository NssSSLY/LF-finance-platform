export type FixedSide = "" | "left" | "right";
export interface TableColumn {
  key: string;
  label: string;
  width: number;
  fixed: FixedSide;
  sortable: boolean;
  locked?: "start" | "end";
  value?: (row: any) => unknown;
}
export interface ColumnLayout {
  key: string;
  width: number;
  visible: boolean;
  fixed: FixedSide;
}
export interface TableSort {
  key: string;
  order: "ascending" | "descending";
}
export interface TableLayout {
  version: 1;
  columns: ColumnLayout[];
  sort: TableSort | null;
  updatedAt?: string;
}
export function normalizeLayout(
  schema: TableColumn[],
  saved?: Partial<TableLayout> | null,
): TableLayout {
  const known = new Map(schema.map((c) => [c.key, c]));
  const columns: ColumnLayout[] = [];
  for (const item of Array.isArray(saved?.columns) ? saved.columns : []) {
    const c = known.get(item?.key);
    if (!c || columns.some((x) => x.key === c.key)) continue;
    columns.push({
      key: c.key,
      width: c.locked
        ? c.width
        : Math.min(
            800,
            Math.max(
              80,
              Number.isFinite(item.width) ? Math.round(item.width) : c.width,
            ),
          ),
      visible: c.locked ? true : item.visible !== false,
      fixed: c.locked
        ? c.fixed
        : ["left", "right"].includes(item.fixed)
          ? item.fixed
          : "",
    });
  }
  for (const c of schema)
    if (!columns.some((x) => x.key === c.key))
      columns.push({
        key: c.key,
        width: c.width,
        visible: true,
        fixed: c.fixed,
      });
  if (!columns.some((c) => c.visible && !known.get(c.key)?.locked)) {
    const first = columns.find((c) => !known.get(c.key)?.locked);
    if (first) first.visible = true;
  }
  columns.sort((a, b) => {
    const rank = (x: ColumnLayout) =>
      known.get(x.key)?.locked === "start"
        ? 0
        : x.fixed === "left"
          ? 1
          : known.get(x.key)?.locked === "end"
            ? 4
            : x.fixed === "right"
              ? 3
              : 2;
    return rank(a) - rank(b);
  });
  const sort = saved?.sort,
    field = sort && known.get(sort.key);
  return {
    version: 1,
    columns,
    sort:
      field?.sortable &&
      columns.some((c) => c.key === field.key && c.visible) &&
      ["ascending", "descending"].includes(sort!.order)
        ? { key: sort!.key, order: sort!.order }
        : null,
  };
}
const collator = new Intl.Collator("zh-CN", {
  numeric: true,
  sensitivity: "base",
});
const empty = (v: unknown) =>
  v === null ||
  v === undefined ||
  String(v).trim() === "" ||
  String(v).trim() === "—";
function decimal(value: unknown) {
  const s = String(value)
    .trim()
    .replace(/[￥¥$,%\s]/g, "");
  if (!/^-?\d+(?:\.\d+)?$/.test(s)) return;
  const [whole, fraction = ""] = s.split(".");
  return {
    n: BigInt(whole! + fraction),
    scale: 10n ** BigInt(fraction.length),
  };
}
export function compareValues(a: unknown, b: unknown) {
  const x = decimal(a),
    y = decimal(b);
  if (x && y) {
    const left = x.n * y.scale,
      right = y.n * x.scale;
    return left === right ? 0 : left < right ? -1 : 1;
  }
  return collator.compare(String(a), String(b));
}
export function sortTableRows<T>(
  rows: T[],
  sort: TableSort | null,
  schema: TableColumn[],
): T[] {
  const column = sort && schema.find((c) => c.key === sort.key);
  if (!column?.value || !sort) return rows;
  const get = column.value;
  return rows
    .map((row, index) => ({ row, index, value: get(row) }))
    .sort((a, b) => {
      if (empty(a.value) || empty(b.value))
        return empty(a.value) === empty(b.value)
          ? a.index - b.index
          : empty(a.value)
            ? 1
            : -1;
      return (
        compareValues(a.value, b.value) *
          (sort.order === "ascending" ? 1 : -1) || a.index - b.index
      );
    })
    .map((x) => x.row);
}
