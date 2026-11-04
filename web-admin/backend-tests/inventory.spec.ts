import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
const password = JSON.parse(
  readFileSync(
    new URL("../../.runtime/backend-secrets.json", import.meta.url),
    "utf8",
  ).replace(/^\uFEFF/, ""),
).bootstrapPassword;
const fixture = JSON.parse(
  readFileSync(
    new URL("../../.runtime/inventory-test-result.json", import.meta.url),
    "utf8",
  ),
);
async function login(page: Page, username = "admin") {
  await page.goto("/login");
  await page.getByRole("textbox", { name: "账号", exact: true }).fill(username);
  await page.getByRole("textbox", { name: "密码", exact: true }).fill(password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await page.waitForURL((u) => u.pathname === "/projects");
  await expect(page.locator(".business-data-table")).toBeVisible();
}
async function ready(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator("main .business-data-table th")).not.toHaveCount(0);
  await expect(page.locator(".el-loading-mask:visible")).toHaveCount(0);
}
test.beforeEach(async ({ request }) => {
  expect(await request.get("/api/health").then((r) => r.json())).toMatchObject({
    profile: "test",
    database: "lingfei_test",
  });
});
test("all nine warehouse pages expose real lists, fixed pagination and personal headers", async ({
  page,
}) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page);
  for (const path of [
    "/warehouse/master/warehouses",
    "/warehouse/master/materials",
    "/warehouse/inbound/purchase",
    "/inventory",
    "/warehouse/issues/company",
    "/warehouse/issues/consumption",
    "/warehouse/issues/returns",
    "/warehouse/stock/movements",
    "/warehouse/costs",
  ]) {
    await ready(page, path);
    const table = page.locator(".business-data-table");
    await expect(table.locator(".el-pagination .el-select")).toContainText(
      "10条/页",
    );
    await expect(table.locator(".data-table-footer")).toBeInViewport();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await ready(
    page,
    `/inventory?warehouseId=${fixture.warehouseId}&materialId=${fixture.materialId}`,
  );
  await page.locator(".shell-menu-toggle").click();
  await expect(
    page.locator(".business-data-table .data-table-footer"),
  ).toBeInViewport();
  await page.locator(".shell-menu-toggle").click();
  await page
    .locator(".business-data-table")
    .getByRole("button", { name: "表头设置", exact: true })
    .click();
  const settings = page.getByRole("dialog", { name: "表头设置", exact: true });
  await settings
    .getByRole("spinbutton", { name: "物料名称列宽", exact: true })
    .fill("260");
  await settings.getByRole("button", { name: "保存设置", exact: true }).click();
  await expect(settings).not.toBeVisible();
  await page.reload();
  await expect(page.locator("th").filter({ hasText: "物料名称" })).toHaveCSS(
    "width",
    "260px",
  );
  await page.screenshot({
    path: "../docs/screenshots/27-inventory-balances.png",
    animations: "disabled",
  });
  expect(errors).toEqual([]);
});

test("warehouse/material setup and independently approved receipt, issue and original-cost return work in the browser", async ({
  page,
  browser,
}) => {
  test.setTimeout(150000);
  const name = "AUI仓储" + Date.now(),
    code = "UI" + Date.now();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page);
  await ready(page, "/warehouse/master/materials");
  await page.getByRole("button", { name: "新建物料", exact: true }).click();
  let dialog = page.getByRole("dialog", { name: "新建物料", exact: true });
  await dialog
    .getByRole("textbox", { name: "档案编码", exact: true })
    .fill(code);
  await dialog
    .getByRole("textbox", { name: "档案名称", exact: true })
    .fill(name);
  await dialog
    .getByRole("textbox", { name: "物料分类", exact: true })
    .fill("礼品");
  await dialog
    .getByRole("textbox", { name: "基本单位", exact: true })
    .fill("盒");
  const matResult = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/inventory/materials" &&
      r.request().method() === "POST",
  );
  await dialog.getByRole("button", { name: "保存", exact: true }).click();
  const material = await (await matResult).json();
  expect(material.id).toBeTruthy();
  await expect(dialog).not.toBeVisible();
  await ready(page, "/warehouse/master/warehouses");
  await page.getByRole("button", { name: "新建仓库", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "新建仓库", exact: true });
  await dialog
    .getByRole("textbox", { name: "档案编码", exact: true })
    .fill(code);
  await dialog
    .getByRole("textbox", { name: "档案名称", exact: true })
    .fill(name + "公司仓");
  await dialog
    .locator(".el-form-item")
    .filter({ hasText: "法人主体" })
    .locator(".el-select")
    .click();
  await page
    .getByRole("option", { name: "领飞科技有限公司", exact: true })
    .click();
  const whResult = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/inventory/warehouses" &&
      r.request().method() === "POST",
  );
  await dialog.getByRole("button", { name: "保存", exact: true }).click();
  const wh = (await (await whResult).json()).warehouse;
  expect(wh.id).toBeTruthy();
  await expect(dialog).not.toBeVisible();
  async function saveDocument() {
    const created = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/inventory/documents" &&
        r.request().method() === "POST",
    );
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "保存并提交", exact: true })
      .click();
    const doc = await (await created).json();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    return doc.document;
  }
  await ready(page, "/warehouse/inbound/purchase");
  await page.getByRole("button", { name: "新建入库单", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "新建入库单", exact: true });
  await dialog.getByRole("combobox", { name: "单据仓库", exact: true }).click();
  await page
    .getByRole("option", { name: name + "公司仓", exact: true })
    .click();
  await dialog
    .getByRole("textbox", { name: "采购来源号", exact: true })
    .fill(code + "-验收");
  await dialog
    .getByRole("textbox", { name: "用途事由", exact: true })
    .fill("现场项目礼品采购验收入库");
  await dialog.locator(".inventory-form-lines .el-select").first().click();
  await page
    .getByRole("option", { name: code + " · " + name, exact: true })
    .click();
  await dialog
    .getByRole("textbox", { name: "物料批次", exact: true })
    .fill("BROWSER");
  await dialog
    .getByRole("textbox", { name: "物料数量", exact: true })
    .fill("12");
  await dialog
    .getByRole("textbox", { name: "物料单位成本", exact: true })
    .fill("3.25");
  const receipt = await saveDocument();
  const context = await browser.newContext({
      baseURL: "http://127.0.0.1:5175",
      viewport: { width: 1440, height: 1000 },
    }),
    review = await context.newPage();
  await login(review, "reviewer");
  async function approve(doc: any, path: string) {
    await review.goto(`${path}?document=${doc.id}`);
    const drawer = review.getByRole("dialog", {
      name: "仓储单据详情",
      exact: true,
    });
    await expect(drawer).toBeVisible();
    await drawer.getByRole("button", { name: "批准", exact: true }).click();
    const prompt = review.locator(".el-message-box");
    await prompt.locator("input").fill("核对无误，同意办理");
    await prompt.getByRole("button", { name: "确定", exact: true }).click();
    await expect(drawer).toContainText("已批准");
  }
  async function post(doc: any, path: string) {
    await page.goto(`${path}?document=${doc.id}`);
    const drawer = page.getByRole("dialog", {
      name: "仓储单据详情",
      exact: true,
    });
    await drawer.getByRole("button", { name: "确认过账", exact: true }).click();
    await page
      .locator(".el-message-box")
      .getByRole("button", { name: "确定", exact: true })
      .click();
    await expect(drawer).toContainText("已过账");
    await expect(drawer).toContainText("核对无误，同意办理");
  }
  await approve(receipt, "/warehouse/inbound/purchase");
  expect(
    (
      await page.request
        .get(`/api/inventory/balances?warehouseId=${wh.id}`)
        .then((r) => r.json())
    ).total,
  ).toBe(0);
  await post(receipt, "/warehouse/inbound/purchase");
  let b = (
    await page.request
      .get(`/api/inventory/balances?warehouseId=${wh.id}`)
      .then((r) => r.json())
  ).items[0];
  expect(b.quantity).toBe("12.0000");
  expect(b.amount).toBe("39.00");
  await ready(page, "/warehouse/issues/company");
  await page.getByRole("button", { name: "新建出库单", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "新建出库单", exact: true });
  await dialog.getByRole("combobox", { name: "单据仓库", exact: true }).click();
  await page
    .getByRole("option", { name: name + "公司仓", exact: true })
    .click();
  await dialog
    .getByRole("combobox", { name: "成本归属项目", exact: true })
    .fill(fixture.run);
  await page
    .getByRole("option", { name: fixture.run + " 测试项目", exact: true })
    .click();
  await dialog
    .getByRole("textbox", { name: "实际领用人", exact: true })
    .fill("李明");
  await dialog
    .getByRole("textbox", { name: "用途事由", exact: true })
    .fill("项目现场礼品实际耗用");
  await dialog.locator(".inventory-form-lines .el-select").first().click();
  await page
    .getByRole("option", { name: code + " · " + name, exact: true })
    .click();
  await expect(
    dialog.locator(".inventory-form-lines .el-select").last(),
  ).toContainText("BROWSER");
  await dialog
    .getByRole("textbox", { name: "物料数量", exact: true })
    .fill("4");
  const issue = await saveDocument();
  await approve(issue, "/warehouse/issues/company");
  b = (
    await page.request
      .get(`/api/inventory/balances?warehouseId=${wh.id}`)
      .then((r) => r.json())
  ).items[0];
  expect(b.quantity).toBe("12.0000");
  expect(b.reserved).toBe("4.0000");
  await post(issue, "/warehouse/issues/company");
  b = (
    await page.request
      .get(`/api/inventory/balances?warehouseId=${wh.id}`)
      .then((r) => r.json())
  ).items[0];
  expect(b.quantity).toBe("8.0000");
  expect(b.amount).toBe("26.00");
  await page.screenshot({
    path: "../docs/screenshots/28-inventory-issue.png",
    animations: "disabled",
  });
  await page
    .getByRole("dialog", { name: "仓储单据详情", exact: true })
    .getByRole("button", { name: "按原单退料", exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: "新建退料单", exact: true });
  await expect(dialog).toBeVisible();
  await dialog
    .getByRole("textbox", { name: "用途事由", exact: true })
    .fill("一盒未使用礼品退回原仓");
  await dialog
    .getByRole("textbox", { name: "物料数量", exact: true })
    .fill("1");
  const returned = await saveDocument();
  await approve(returned, "/warehouse/issues/returns");
  await post(returned, "/warehouse/issues/returns");
  b = (
    await page.request
      .get(`/api/inventory/balances?warehouseId=${wh.id}`)
      .then((r) => r.json())
  ).items[0];
  expect(b.quantity).toBe("9.0000");
  expect(b.amount).toBe("29.25");
  const costs = (
    await page.request
      .get(`/api/inventory/costs?warehouseId=${wh.id}`)
      .then((r) => r.json())
  ).items;
  expect(costs.map((c: any) => c.amount).sort()).toEqual(["-3.25", "13.00"]);
  await page.screenshot({
    path: "../docs/screenshots/29-inventory-return.png",
    animations: "disabled",
  });
  await context.close();
  expect(errors).toEqual([]);
});
