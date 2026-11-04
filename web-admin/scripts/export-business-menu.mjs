import { createServer } from "vite";
import { writeFile } from "node:fs/promises";

// Load the actual menu source so documentation cannot maintain a second route list.
const server = await createServer({ server: { middlewareMode: true } });
try {
  const { menuTree, systemPages } = await server.ssrLoadModule(
    "/src/navigation/catalogue.ts",
  );
  const manifest = { menus: menuTree, pages: systemPages };
  await writeFile(
    new URL("../../docs/business-menu.json", import.meta.url),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  const rows = systemPages.map(
    (p) =>
      `| ${p.parents.map((x) => x.title).join(" / ")} | ${p.title} | ${p.path} | ${p.id} |`,
  );
  const text = [
    "# 系统菜单与业务页面",
    "",
    `当前菜单分为 ${menuTree.length} 个大类、${systemPages.length} 个业务页面。字段、查询条件和操作从 V1.3 规范整理；页面数据与操作目前在浏览器本地保存，服务端接入尚未开始。`,
    "",
    "| 菜单层级 | 页面 | 地址 | 规范编号 |",
    "| --- | --- | --- | --- |",
    ...rows,
    "",
    "菜单源：web-admin/src/navigation/catalogue.ts。运行 node scripts/export-business-menu.mjs 可重新生成本清单。",
    "",
  ].join("\n");
  await writeFile(
    new URL("../../docs/系统菜单与业务页面.md", import.meta.url),
    text,
  );
  console.log(
    `Exported ${menuTree.length} menu groups and ${systemPages.length} business pages.`,
  );
} finally {
  await server.close();
}
