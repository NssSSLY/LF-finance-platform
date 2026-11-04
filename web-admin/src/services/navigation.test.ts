import { describe, it, expect } from "vitest";
import { closeWorkspaceTabs, homeTab, type WorkspaceTab } from "./tab-policy";
import { systemPages, menuTree, pageById } from "../navigation/catalogue";
import { migrateState } from "../data/migrate";
import { createSeed } from "../data/seed";
import { assertRoleSeparation, hasPermission } from "./access";
import {
  seedModuleRecords,
  transitionRecord,
  validateModuleValues,
  rowValue,
} from "./module-pages";
import { businessDefinition } from "../navigation/catalogue";
const tabs = (): WorkspaceTab[] => [
  homeTab(),
  ...["/projects", "/contracts/sales", "/inventory"].map((path, i) => ({
    path,
    fullPath: path,
    title: String(i),
    id: String(i),
    pinned: false,
  })),
];
describe("workspace navigation", () => {
  it("maps all 95 pages to unique normal business routes", () => {
    expect(systemPages).toHaveLength(95);
    expect(new Set(systemPages.map((p) => p.path)).size).toBe(95);
    expect(new Set(systemPages.map((p) => p.id)).size).toBe(95);
    for (const p of systemPages) {
      expect(p.parents.length).toBeGreaterThan(0);
      expect(p.path).not.toContain("requirements");
      expect(p.title).not.toMatch(/UI-\d|需求|定义|预览/);
    }
    expect(menuTree.length).toBeGreaterThan(10);
    expect(pageById("UI-023")!.path).toBe("/contracts/sales");
  });
  it("closes an active middle tab and selects a remaining neighbour", () => {
    const result = closeWorkspaceTabs(
      tabs(),
      "/contracts/sales",
      "/contracts/sales",
      "current",
    );
    expect(result.tabs.map((t) => t.path)).toEqual([
      "/",
      "/projects",
      "/inventory",
    ]);
    expect(result.active).toBe("/inventory");
  });
  it("closing a background tab leaves the active page unchanged", () => {
    expect(
      closeWorkspaceTabs(tabs(), "/projects", "/inventory", "current").active,
    ).toBe("/projects");
  });
  it("closes all tabs except the pinned workbench", () => {
    const result = closeWorkspaceTabs(
      tabs(),
      "/inventory",
      "/inventory",
      "all",
    );
    expect(result.tabs).toEqual([homeTab()]);
    expect(result.active).toBe("/");
  });
  it("closes other, left and right tabs while preserving the correct context", () => {
    expect(
      closeWorkspaceTabs(
        tabs(),
        "/inventory",
        "/contracts/sales",
        "others",
      ).tabs.map((t) => t.path),
    ).toEqual(["/", "/contracts/sales"]);
    expect(
      closeWorkspaceTabs(
        tabs(),
        "/inventory",
        "/contracts/sales",
        "left",
      ).tabs.map((t) => t.path),
    ).toEqual(["/", "/contracts/sales", "/inventory"]);
    expect(
      closeWorkspaceTabs(tabs(), "/projects", "/projects", "right").tabs.map(
        (t) => t.path,
      ),
    ).toEqual(["/", "/projects"]);
  });
  it("does not grant conflicting finance duties to the full menu account", () => {
    const s = migrateState(createSeed());
    const user = s.users.find((u) => u.id === "u-platform")!;
    expect(() => assertRoleSeparation(s, user.roleIds)).not.toThrow();
    expect(hasPermission(s, user, "dashboard.company")).toBe(true);
    expect(hasPermission(s, user, "access.manage")).toBe(true);
    expect(hasPermission(s, user, "treasury.confirm")).toBe(false);
  });
});
describe("local business pages", () => {
  it("keeps a submitted record immutable until it is returned", () => {
    const row = seedModuleRecords("UI-023")[0]!;
    transitionRecord(row, "submit", "林一");
    expect(row.status).toBe("待审核");
    expect(() => transitionRecord(row, "submit", "林一")).toThrow();
    expect(() => transitionRecord(row, "review", "周敏", "")).toThrow("意见");
    transitionRecord(row, "reject", "周敏", "合同信息需补充");
    expect(row.status).toBe("已退回");
    expect(row.audit).toHaveLength(2);
  });
  it("blocks invalid monetary and date values and shows proper document identifiers", () => {
    const p = businessDefinition("UI-023")!;
    const monetary = p.form.findIndex((f) => /金额|总额/.test(f.label));
    if (monetary >= 0)
      expect(() =>
        validateModuleValues(p, { [`field-${monetary}`]: "1.001" }),
      ).toThrow();
    const row = seedModuleRecords(p.id)[0]!;
    expect(rowValue(row, "合同号", p)).toBe(row.code);
    expect(row.audit).toHaveLength(0);
  });
});
