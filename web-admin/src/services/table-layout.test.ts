import { describe, it, expect } from "vitest";
import {
  normalizeLayout,
  sortTableRows,
  compareValues,
  type TableColumn,
} from "./table-layout";
const schema: TableColumn[] = [
  {
    key: "selection",
    label: "选择",
    width: 48,
    fixed: "left",
    locked: "start",
    sortable: false,
  },
  {
    key: "name",
    label: "名称",
    width: 180,
    fixed: "",
    sortable: true,
    value: (r) => r.name,
  },
  {
    key: "amount",
    label: "金额",
    width: 140,
    fixed: "",
    sortable: true,
    value: (r) => r.amount,
  },
  {
    key: "action",
    label: "操作",
    width: 160,
    fixed: "right",
    locked: "end",
    sortable: false,
  },
];
describe("personal table layout rules", () => {
  it("reconciles missing and obsolete fields while protecting system columns", () => {
    const p = normalizeLayout(schema, {
      columns: [
        { key: "obsolete", width: 100, visible: true, fixed: "" },
        { key: "amount", width: 900, visible: true, fixed: "left" },
        { key: "selection", width: 200, visible: false, fixed: "right" },
      ],
    });
    expect(p.columns.map((c) => c.key)).toEqual([
      "selection",
      "amount",
      "name",
      "action",
    ]);
    expect(p.columns[0]).toMatchObject({
      width: 48,
      visible: true,
      fixed: "left",
    });
    expect(p.columns[1]!.width).toBe(800);
  });
  it("retains at least one data field and drops hidden or invalid sort targets", () => {
    const p = normalizeLayout(schema, {
      columns: schema.map((c) => ({
        key: c.key,
        width: c.width,
        visible: false,
        fixed: c.fixed,
      })),
      sort: { key: "amount", order: "descending" },
    });
    expect(p.columns.filter((c) => c.visible)).toHaveLength(3);
    expect(p.sort).toBeNull();
    expect(
      normalizeLayout(schema, { sort: { key: "action", order: "ascending" } })
        .sort,
    ).toBeNull();
  });
  it("compares financial decimals exactly beyond Number safe precision", () => {
    expect(
      compareValues("9,007,199,254,740,993.02", "9,007,199,254,740,993.01"),
    ).toBe(1);
    expect(compareValues("-0.01", "0.00")).toBe(-1);
    expect(compareValues("¥ 1,000.00", "999.99")).toBe(1);
  });
  it("sorts the complete result before slicing pages, with nulls last and stable ties", () => {
    const rows = Array.from({ length: 25 }, (_, i) => ({
      name: String(i),
      amount: String(i + 1),
    }));
    expect(
      sortTableRows(rows, { key: "amount", order: "descending" }, schema)
        .slice(0, 10)
        .map((r) => r.amount),
    ).toEqual(["25", "24", "23", "22", "21", "20", "19", "18", "17", "16"]);
    const r = [
      { id: 1, amount: "—" },
      { id: 2, amount: "2" },
      { id: 3, amount: "2" },
      { id: 4, amount: null },
    ];
    expect(
      sortTableRows(r, { key: "amount", order: "descending" }, schema).map(
        (x) => x.id,
      ),
    ).toEqual([2, 3, 1, 4]);
  });
});
