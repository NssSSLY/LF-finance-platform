import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
const canonicalPages = JSON.parse(
  readFileSync(
    new URL("../../docs/page-catalog.json", import.meta.url),
    "utf8",
  ),
).pages as { id: string; businessRoute: string }[];
const specifications = JSON.parse(
  readFileSync(
    new URL("../src/data/page-specifications.json", import.meta.url),
    "utf8",
  ),
) as { pages: { id: string; reviewRoute: string }[] };
async function group(page: Page, key: string) {
  const node = page.locator(`.sidebar [data-menu="${key}"]`);
  const title = node.locator(">.el-sub-menu__title");
  if ((await node.getAttribute("aria-expanded")) !== "true")
    await title.click();
}
async function menu(page: Page, name: string) {
  await page.getByRole("menuitem", { name, exact: true }).click();
}
async function tabAction(page: Page, name: string) {
  await page.getByRole("button", { name: "页面标签操作", exact: true }).click();
  await page.getByRole("menuitem", { name, exact: true }).click();
}
test("normal menu hierarchy, clickable breadcrumbs and collapsed icons", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "我的工作台", exact: true }),
  ).toBeVisible();
  await group(page, "contracts");
  await menu(page, "销售合同");
  await expect(page.locator(".page-heading h1")).toHaveText("销售合同");
  await expect(page.locator("main")).not.toContainText("需求确认");
  await expect(page.locator("main")).not.toContainText("字段与操作定义");
  await page.locator(".shell-menu-toggle").click();
  await expect(page.locator(".business-shell")).toHaveClass(
    /sidebar-collapsed/,
  );
  expect(
    await page
      .locator(".sidebar")
      .evaluate((e) => Math.round(e.getBoundingClientRect().width)),
  ).toBe(72);
  await page
    .locator('.sidebar [data-menu="projects"]>.el-sub-menu__title')
    .hover();
  await page.getByRole("menuitem", { name: "项目预算", exact: true }).click();
  await expect(page.locator(".page-heading h1")).toHaveText("项目预算");
  await expect(
    page
      .locator('.sidebar [data-menu="projects"]>.el-sub-menu__title>.el-icon')
      .first(),
  ).toBeVisible();
  await page.screenshot({
    path: "../docs/screenshots/18-collapsed-menu.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.locator(".shell-menu-toggle").click();
  await page
    .locator(".system-breadcrumb")
    .getByText("项目管理", { exact: true })
    .click();
  await expect(page).toHaveURL(/\/projects$/);
  await page
    .locator(".system-breadcrumb")
    .getByText("首页", { exact: true })
    .click();
  await expect(page).toHaveURL("http://127.0.0.1:5173/");
  await page.screenshot({
    path: "../docs/screenshots/15-business-shell.png",
    fullPage: true,
    animations: "disabled",
  });
});
test("tab switching caches filters and closing and reopening releases them", async ({
  page,
}) => {
  await page.goto("/contracts/sales");
  const customer = page
    .locator(".query-field")
    .filter({ hasText: "客户" })
    .first()
    .locator(".el-select");
  await customer.click();
  await page
    .getByRole("option", { name: "远景城市运营有限公司", exact: true })
    .click();
  await page.getByRole("button", { name: "查询", exact: true }).click();
  await expect(page.locator(".table-footer")).toContainText("共 1 条");
  await group(page, "projects");
  await menu(page, "项目台账");
  await expect(
    page.locator('[role=tablist][aria-label="已打开页面"]'),
  ).toContainText("项目台账");
  await page.getByRole("tab", { name: "销售合同", exact: true }).click();
  await expect(customer).toContainText("远景城市运营有限公司");
  await expect(page.locator(".table-footer")).toContainText("共 1 条");
  await page.getByRole("button", { name: "关闭销售合同", exact: true }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await group(page, "contracts");
  await menu(page, "销售合同");
  await expect(customer).not.toContainText("远景城市运营有限公司");
  await expect(page.locator(".table-footer")).toContainText("共 2 条");
});
test("tab actions close other, left, right and all pages and refresh the current page", async ({
  page,
}) => {
  await page.goto("/contracts/sales");
  await group(page, "projects");
  await menu(page, "项目预算");
  await menu(page, "项目台账");
  await tabAction(page, "关闭左侧页");
  await expect(
    page.getByRole("tab", { name: "销售合同", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("tab", { name: "项目预算", exact: true }),
  ).toHaveCount(0);
  await group(page, "contracts");
  await menu(page, "销售合同");
  await group(page, "projects");
  await menu(page, "项目预算");
  await page.getByRole("tab", { name: "项目台账", exact: true }).click();
  await tabAction(page, "关闭右侧页");
  await expect(
    page.getByRole("tab", { name: "销售合同", exact: true }),
  ).toHaveCount(0);
  await group(page, "contracts");
  await menu(page, "销售合同");
  await tabAction(page, "关闭其他页");
  await expect(
    page.getByRole("tablist", { name: "已打开页面" }).getByRole("tab"),
  ).toHaveCount(2);
  const customer = page
    .locator(".query-field")
    .filter({ hasText: "客户" })
    .first()
    .locator(".el-select");
  await customer.click();
  await page
    .getByRole("option", { name: "远景城市运营有限公司", exact: true })
    .click();
  await tabAction(page, "刷新当前页");
  await expect(customer).not.toContainText("远景城市运营有限公司");
  await page.reload();
  await expect(
    page.getByRole("tab", { name: "销售合同", exact: true }),
  ).toBeVisible();
  await tabAction(page, "关闭所有页");
  await expect(
    page.getByRole("tablist", { name: "已打开页面" }).getByRole("tab"),
  ).toHaveCount(1);
  await expect(page.locator("main h1")).toHaveText("我的工作台");
});
test("context menu targets the clicked background tab", async ({ page }) => {
  await page.goto("/contracts/sales");
  await group(page, "projects");
  await menu(page, "项目台账");
  await page
    .getByRole("tab", { name: "销售合同", exact: true })
    .click({ button: "right" });
  await page.getByRole("menuitem", { name: "关闭其他页", exact: true }).click();
  await expect(page).toHaveURL(/\/contracts\/sales$/);
  await expect(
    page.getByRole("tab", { name: "项目台账", exact: true }),
  ).toHaveCount(0);
});
test("business form saves a local draft, opens details and uses a real state transition", async ({
  page,
}) => {
  await page.goto("/contracts/sales");
  await page.getByRole("button", { name: "新建", exact: true }).click();
  const form = page.getByRole("dialog", { name: "新建销售合同", exact: true });
  await expect(form).toBeVisible();
  await form
    .getByRole("textbox", { name: "编号", exact: true })
    .fill("HT-LOCAL-001");
  await form
    .getByRole("textbox", { name: "标的", exact: true })
    .fill("园区设备采购及安装");
  await form.getByRole("button", { name: "保存草稿", exact: true }).click();
  await expect(form).not.toBeVisible();
  const row = page
    .locator(".el-table__body tr")
    .filter({ hasText: "HT-LOCAL-001" });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "详情", exact: true }).click();
  const detail = page.getByRole("dialog", {
    name: "销售合同详情",
    exact: true,
  });
  await expect(detail).toContainText("园区设备采购及安装");
  await detail.getByRole("button", { name: "关闭", exact: true }).click();
  await row.getByRole("button", { name: "提交", exact: true }).click();
  await page.getByRole("button", { name: "确认", exact: true }).click();
  await expect(row).toContainText("待审核");
  await page.reload();
  await expect(
    page.locator(".el-table__body tr").filter({ hasText: "HT-LOCAL-001" }),
  ).toContainText("待审核");
  await page.screenshot({
    path: "../docs/screenshots/16-sales-contract.png",
    fullPage: true,
  });
});
test("all 95 canonical business pages load without review interfaces", async ({
  page,
}) => {
  test.setTimeout(240000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  for (const p of specifications.pages) {
    await page.goto(`/requirements/${p.id}`, { waitUntil: "domcontentloaded" });
    await page.waitForURL(
      (u) =>
        u.pathname ===
        canonicalPages.find((row) => row.id === p.id)?.businessRoute,
    );
    await expect(page.locator("main h1")).toBeVisible();
    await expect(page.locator("main .el-pagination").first()).toBeAttached();
    await expect(page).not.toHaveURL(/requirements|forbidden/);
    await expect(page.locator("main")).not.toContainText("需求确认视图");
    await expect(
      page.getByRole("tab", { name: "字段与操作定义", exact: true }),
    ).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});
test("mobile menu navigation and document forms remain usable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "打开导航", exact: true }).click();
  await group(page, "warehouse");
  await group(page, "warehouse-inbound");
  await menu(page, "到货与质检");
  await expect(page.locator(".page-heading h1")).toHaveText("到货与质检");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "创建到货单", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "../docs/screenshots/17-mobile-business-form.png",
    fullPage: false,
    animations: "disabled",
  });
});
