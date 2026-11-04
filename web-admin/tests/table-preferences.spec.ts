import { test, expect } from "@playwright/test";
import { migrateState } from "../src/data/migrate";
import { createSeed } from "../src/data/seed";
test("compact query controls keep their widths and put search/reset last through sidebar changes", async ({
  page,
}) => {
  await page.goto("/projects/budgets");
  const form = page.locator(".query-panel"),
    query = form.getByRole("button", { name: "查询", exact: true }),
    reset = form.getByRole("button", { name: "重置", exact: true });
  const width = await form
    .locator(".query-field")
    .first()
    .evaluate((e) => e.getBoundingClientRect().width);
  expect(width).toBeLessThanOrEqual(190);
  for (const collapsed of [true, false]) {
    await page.locator(".shell-menu-toggle").click();
    await expect(page.locator(".business-shell")).toHaveClass(
      collapsed ? /sidebar-collapsed/ : /business-shell/,
    );
    await expect
      .poll(() =>
        form
          .locator(".query-field")
          .first()
          .evaluate((e) => e.getBoundingClientRect().width),
      )
      .toBe(width);
    expect((await reset.boundingBox())!.x).toBeGreaterThan(
      (await query.boundingBox())!.x,
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect(form).not.toHaveClass(/operations-wrapped/);
  const searchBox = (await query.boundingBox())!;
  for (const b of await form
    .locator(".query-operation-buttons .el-button")
    .all())
    expect((await b.boundingBox())!.x).toBeLessThan(searchBox.x);
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(form).toHaveClass(/operations-wrapped/);
  expect(
    (await form.locator(".query-operations").boundingBox())!.y,
  ).toBeGreaterThan((await query.boundingBox())!.y);
  await page.goto("/ledger");
  for (const d of await page.locator(".query-panel .el-range-editor").all())
    expect((await d.boundingBox())!.width).toBeLessThanOrEqual(285);
  await page.screenshot({
    path: "../docs/screenshots/24-compact-query.png",
    animations: "disabled",
  });
});
test("sorting uses the full result and remembers the account default after refresh", async ({
  page,
}) => {
  const state = migrateState(createSeed()),
    first = state.projects[0]!;
  state.projects = Array.from({ length: 25 }, (_, i) => ({
    ...first,
    id: `sort-${i}`,
    name: `项目${i + 1}`,
    code: `SORT-${i + 1}`,
    budget: String(i + 1),
  }));
  await page.addInitScript((s) => {
    if (!localStorage.getItem("lingfei-finance-demo-v1"))
      localStorage.setItem("lingfei-finance-demo-v1", JSON.stringify(s));
  }, state);
  await page.goto("/projects");
  const table = page.locator("main .business-data-table");
  await table
    .locator("th")
    .filter({ hasText: "预算（元）" })
    .locator(".sort-caret.descending")
    .click();
  await expect(table.locator(".el-table__body tr").first()).toContainText(
    "项目25",
  );
  await table.locator(".btn-next").click();
  await expect(table.locator(".el-table__body tr").first()).toContainText(
    "项目15",
  );
  await page.reload();
  await expect(table.locator(".el-table__body tr").first()).toContainText(
    "项目25",
  );
});
test("column resize, ordering, visibility and pinning persist per account and table", async ({
  page,
}) => {
  await page.goto("/projects");
  const table = page.locator("main .business-data-table");
  const name = table.locator("th").filter({ hasText: "项目 / 客户" });
  const bounds = (await name.boundingBox())!;
  await page.mouse.move(
    bounds.x + bounds.width - 2,
    bounds.y + bounds.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    bounds.x + bounds.width + 68,
    bounds.y + bounds.height / 2,
    { steps: 10 },
  );
  await page.mouse.up();
  await expect
    .poll(() => name.evaluate((e) => e.getBoundingClientRect().width))
    .toBeGreaterThan(bounds.width + 30);
  await table.getByRole("button", { name: "表头设置", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "表头设置", exact: true });
  await dialog.getByRole("button", { name: "上移负责人", exact: true }).click();
  await dialog
    .locator(".column-setting-row")
    .filter({ hasText: "项目周期" })
    .locator(".el-checkbox")
    .click();
  await dialog
    .locator(".column-setting-row")
    .filter({ hasText: "预算（元）" })
    .locator(".el-select")
    .click();
  await page.getByRole("option", { name: "左侧固定", exact: true }).click();
  await dialog.getByRole("button", { name: "保存设置", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(table.locator("th").first()).toContainText("预算（元）");
  await expect(table.locator("th").filter({ hasText: "项目周期" })).toHaveCount(
    0,
  );
  await page.reload();
  await expect(table.locator("th").first()).toContainText("预算（元）");
  await expect(name).toHaveCSS("width", `${bounds.width + 70}px`);
  await table.getByRole("button", { name: "表头设置", exact: true }).click();
  await page.screenshot({
    path: "../docs/screenshots/23-column-settings.png",
    animations: "disabled",
  });
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await page.goto("/contracts/sales");
  await expect(
    page.locator("main th").filter({ hasText: "合同号" }),
  ).toHaveCount(1);
  await page.evaluate(() =>
    localStorage.setItem("lingfei-finance-session-user", "u-manager"),
  );
  await page.goto("/projects");
  await expect(table.locator("th").first()).toContainText("项目 / 客户");
  await expect(table.locator("th").filter({ hasText: "项目周期" })).toHaveCount(
    1,
  );
});
