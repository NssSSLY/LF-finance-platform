import { Fragment, isVNode, cloneVNode, type VNode } from "vue";
import {
  normalizeLayout,
  type TableColumn,
  type TableLayout,
} from "./table-layout";
export function columnNodes(nodes: VNode[]): VNode[] {
  return nodes.flatMap((n) => {
    if (!isVNode(n)) return [];
    if (n.type === Fragment) return columnNodes((n.children || []) as VNode[]);
    return (n.type as any)?.name === "ElTableColumn" ? [n] : [];
  });
}
const prop = (p: Record<string, any>, name: string) =>
  p[name] ?? p[name.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())];
export function columnSchema(nodes: VNode[]): TableColumn[] {
  return nodes.map((node, i) => {
    const p = node.props || {},
      type = p.type;
    const locked =
      type === "selection" || type === "index"
        ? "start"
        : p.label === "操作"
          ? "end"
          : undefined;
    const field = p.prop || p.property;
    const value =
      prop(p, "sortValue") ||
      (field
        ? (row: any) =>
            field.split(".").reduce((v: any, k: string) => v?.[k], row)
        : undefined);
    return {
      key: String(prop(p, "columnKey") || field || `column-${i}`),
      label: String(p.label || (type === "selection" ? "选择" : "序号")),
      width: Number(p.width || prop(p, "minWidth") || 150),
      fixed:
        locked === "start"
          ? "left"
          : locked === "end"
            ? "right"
            : p.fixed === true
              ? "left"
              : p.fixed || "",
      sortable: !locked && !!value && p.sortable !== false,
      locked,
      value,
    };
  });
}
export function configuredColumns(nodes: VNode[], saved?: TableLayout) {
  const schema = columnSchema(nodes),
    layout = normalizeLayout(schema, saved);
  return layout.columns
    .filter((c) => c.visible)
    .map((c, index) => {
      const i = schema.findIndex((d) => d.key === c.key),
        d = schema[i]!,
        node = nodes[i]!;
      return cloneVNode(node, {
        key: `${c.key}:${index}`,
        columnKey: c.key,
        prop: node.props?.prop || node.props?.property || c.key,
        width: c.width,
        minWidth: undefined,
        fixed: c.fixed || false,
        resizable: !d.locked,
        sortable: d.sortable ? "custom" : false,
      });
    });
}
