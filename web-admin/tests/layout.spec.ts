import { test, expect } from "@playwright/test";
import { migrateState } from "../src/data/migrate";
import { createSeed } from "../src/data/seed";

test("list pagination, fixed header, density and the unified toolbar work with 125 records", async ({
  page,
}) => {
  const state = migrateState(createSeed());
  const first = state.projects[0]!;
  state.projects = Array.from({ length: 125 }, (_, i) => ({
    ...first,
    id: `layout-project-${i}`,
    code: `PRJ-LAYOUT-${i}`,
    name: `分页验证项目${String(i + 1).padStart(3, "0")}`,
  }));
  await page.addInitScript(
    (s) => localStorage.setItem("lingfei-finance-demo-v1", JSON.stringify(s)),
    state,
  );
  await page.goto("/projects");
  const table = page.locator("main .business-data-table");
  await expect(table.locator(".el-table__body tr")).toHaveCount(10);
  for (const name of ["查询", "重置", "下载模板", "导入", "导出", "新建立项"])
    await expect(
      page.locator(".query-panel").getByRole("button", { name, exact: true }),
    ).toBeVisible();
  await expect(page.locator(".page-heading")).toHaveCSS("position", "absolute");
  for (const count of [20, 50, 100]) {
    await table.locator(".el-pagination .el-select").click();
    await page
      .getByRole("option", { name: `${count}条/页`, exact: true })
      .click();
    await expect(table.locator(".el-table__body tr")).toHaveCount(count);
  }
  const header = table.locator(".el-table__header-wrapper");
  const y = (await header.boundingBox())!.y;
  const scroller = table.locator(".el-table__body-wrapper .el-scrollbar__wrap");
  await scroller.evaluate((e) => (e.scrollTop = 600));
  expect(await scroller.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  expect((await header.boundingBox())!.y).toBe(y);
  await expect(table.locator(".data-table-footer")).toBeInViewport();
  const standard = (await table
    .locator(".el-table__body tr")
    .first()
    .boundingBox())!.height;
  await table.getByRole("button", { name: "表格行间距" }).click();
  await page.getByRole("menuitem", { name: "紧凑", exact: true }).click();
  await expect
    .poll(
      async () =>
        (await table.locator(".el-table__body tr").first().boundingBox())!
          .height,
    )
    .toBeLessThan(standard);
  await table.locator(".btn-next").click();
  await expect(table.locator(".el-table__body tr")).toHaveCount(25);
  await page.getByPlaceholder("项目名称、编号").fill("分页验证项目001");
  await page.getByRole("button", { name: "查询", exact: true }).click();
  await expect(table.locator(".el-table__body tr")).toHaveCount(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollHeight === innerHeight,
    ),
  ).toBe(true);
});

test("long forms scroll independently while their title and action footer remain visible", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 850 });
  await page.goto("/expenses?new=1");
  const dialog = page.getByRole("dialog", { name: "新建报销单", exact: true });
  await expect(dialog).toBeVisible();
  const body = dialog.locator(".el-dialog__body"),
    header = dialog.locator(".el-dialog__header"),
    footer = dialog.locator(".el-dialog__footer");
  expect(await body.evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(
    true,
  );
  const y = (await header.boundingBox())!.y;
  await body.evaluate((e) => (e.scrollTop = e.scrollHeight));
  expect((await header.boundingBox())!.y).toBe(y);
  await expect(
    footer.getByRole("button", { name: "保存草稿", exact: true }),
  ).toBeInViewport();
  expect(await page.locator("main").evaluate((e) => e.scrollTop)).toBe(0);
  await page.screenshot({
    path: "../docs/screenshots/21-scrollable-form.png",
    animations: "disabled",
  });
});

test("modular workbench links reminders and ranks shortcuts by actual menu use", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".personal-metrics .metric-card")).toHaveCount(4);
  await expect(page.locator("main .el-table")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "待办提醒" })).toBeVisible();
  const reminders = page.locator(".reminder-module");
  await expect(reminders.locator(".reminder-item").first()).toBeVisible();
  await reminders.locator(".reminder-item").first().click();
  await expect(page).toHaveURL(/\/expenses\?detail=/);
  const detail = page.getByRole("dialog").first();
  await expect(detail).toBeVisible();
  await detail.getByRole("button", { name: "关闭", exact: true }).click();
  await page.getByRole("tab", { name: "我的工作台", exact: true }).click();
  const contracts = page.locator('.sidebar [data-menu="contracts"]');
  await contracts.locator(">.el-sub-menu__title").click();
  for (let i = 0; i < 3; i++) {
    await page.getByRole("menuitem", { name: "销售合同", exact: true }).click();
    await page.getByRole("tab", { name: "我的工作台", exact: true }).click();
  }
  await expect(page.locator(".shortcut-item").first()).toContainText(
    "销售合同",
  );
  await page.reload();
  await expect(page.locator(".shortcut-item").first()).toContainText(
    "销售合同",
  );
  await expect(page.locator(".recent-menu-list")).toContainText("销售合同");
  await page.screenshot({
    path: "../docs/screenshots/20-modular-workbench.png",
    animations: "disabled",
  });
});

test("mobile tables and forms fit the viewport and use the content scroll area", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/projects");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  for (const path of ["/projects", "/expenses", "/inventory"]) {
    await page.goto(path);
    const table = page.locator("main .business-data-table").first();
    await table.locator(".data-table-footer").scrollIntoViewIfNeeded();
    await expect(table.locator(".el-pagination .el-select")).toBeInViewport({
      ratio: 1,
    });
    await expect
      .poll(() =>
        table.evaluate(
          (e) =>
            e.querySelector(".data-table-footer")!.getBoundingClientRect()
              .bottom - e.getBoundingClientRect().bottom,
        ),
      )
      .toBeLessThanOrEqual(1);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollHeight === innerHeight,
    ),
  ).toBe(true);
  await page.goto("/expenses?new=1");
  const dialog = page.getByRole("dialog", { name: "新建报销单", exact: true });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "保存草稿", exact: true }),
  ).toBeInViewport();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "../docs/screenshots/22-mobile-form.png",
    animations: "disabled",
  });
});
