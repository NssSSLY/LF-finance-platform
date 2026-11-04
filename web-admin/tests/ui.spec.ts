import { test, expect, type Page } from "@playwright/test";
import ExcelJS from "exceljs";
import { migrateState } from "../src/data/migrate";
import { createSeed } from "../src/data/seed";
import { importSchemas } from "../src/services/import-schema";
const KEY = "lingfei-finance-demo-v1",
  SESSION = "lingfei-finance-session-user";
async function login(page: Page, id = "u-linyi") {
  const state = migrateState(createSeed());
  await page.addInitScript(
    ({ state, id, KEY, SESSION }) => {
      if (!localStorage.getItem(KEY))
        localStorage.setItem(KEY, JSON.stringify(state));
      localStorage.setItem(SESSION, id);
    },
    { state, id, KEY, SESSION },
  );
}
async function state(page: Page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), KEY);
}
const now = () => new Date().toLocaleDateString("sv-SE");
test("unknown or disabled accounts cannot fall back to another employee", async ({
  browser,
}) => {
  for (const disabled of [false, true]) {
    const context = await browser.newContext();
    const page = await context.newPage();
    const initial = migrateState(createSeed());
    if (disabled)
      initial.users.find((u) => u.id === "u-linyi")!.enabled = false;
    await page.addInitScript(
      ({ initial, KEY, SESSION, disabled }) => {
        localStorage.setItem(KEY, JSON.stringify(initial));
        localStorage.setItem(SESSION, disabled ? "u-linyi" : "missing-user");
      },
      { initial, KEY, SESSION, disabled },
    );
    await page.goto("/");
    await expect(page).toHaveURL(/forbidden/);
    await expect(
      page.getByRole("heading", { name: "无访问权限", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("园区现场交通费用", { exact: true }),
    ).toHaveCount(0);
    await context.close();
  }
});
test("personal workspace hides privileged pages and blocks direct navigation", async ({
  page,
}) => {
  await login(page);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "我的工作台", exact: true }),
  ).toBeVisible();
  await expect(
    page
      .locator("nav")
      .getByRole("link", { name: "经营总览看板", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.locator("nav").getByRole("link", { name: "项目看板", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText("园区现场交通费用").first()).toBeVisible();
  await expect(page.locator(".environment-badge")).toHaveCount(0);
  await page.screenshot({
    path: "../docs/screenshots/07-personal-workspace.png",
    fullPage: true,
  });
  for (const path of [
    "/boards/overview",
    "/boards/projects",
    "/treasury",
    "/settings",
    "/access",
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL(/forbidden/);
  }
  expect(errors).toEqual([]);
});
test("date and keyword queries apply on search and reset restores records", async ({
  page,
}) => {
  await login(page);
  await page.goto("/expenses");
  const table = page.locator(".page-main .el-table").first();
  await expect(table.getByText("园区现场交通费用")).toBeVisible();
  await page
    .locator(".query-field")
    .filter({ hasText: "单据 / 申请人" })
    .locator("input")
    .fill("园区现场");
  await expect(table.getByText("需求调研差旅费用")).toBeVisible();
  await page.getByRole("button", { name: "查询", exact: true }).click();
  await expect(table.getByText("需求调研差旅费用")).toHaveCount(0);
  await page.getByRole("button", { name: "重置", exact: true }).click();
  await expect(table.getByText("需求调研差旅费用")).toBeVisible();
  const start = page.getByPlaceholder("开始日期"),
    end = page.getByPlaceholder("结束日期");
  await start.fill("2025-01-01");
  await end.fill("2025-12-31");
  await end.press("Tab");
  await page.getByRole("button", { name: "查询", exact: true }).click();
  await expect(table.getByText("园区现场交通费用")).toHaveCount(0);
  await page.getByRole("button", { name: "重置", exact: true }).click();
  await expect(table.getByText("园区现场交通费用")).toBeVisible();
});
test("new expense supports business lines, file attachments and persisted drafts", async ({
  page,
}) => {
  await login(page);
  await page.goto("/expenses?new=1");
  const dialog = page.getByRole("dialog", { name: "新建报销单" });
  await expect(dialog).toBeVisible();
  await dialog
    .locator(".el-form-item")
    .filter({ hasText: "费用事由 *" })
    .locator("input")
    .fill("现场设备验收交通费");
  await dialog.locator(".editable-table .el-select").first().click();
  await page
    .getByRole("option", { name: "智慧园区数字化升级", exact: true })
    .click();
  await dialog
    .locator('.editable-table input[placeholder="0.00"]')
    .fill("88.50");
  await dialog.locator("input[type=file]").setInputFiles({
    name: "业务附件.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("日期,用途\n2026-11-03,验收交通"),
  });
  await expect(
    dialog.getByText("业务附件.csv", { exact: false }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "保存草稿", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  const saved = (await state(page)).expenses.find(
    (e: any) => e.title === "现场设备验收交通费",
  );
  expect(saved.status).toBe("草稿");
  expect(saved.lines[0].amount).toBe("88.50");
  expect(saved.attachments).toHaveLength(1);
  await page.reload();
  await expect(page.getByText("现场设备验收交通费").first()).toBeVisible();
});
test("XLSX template, validation, import, original download and repeat prevention work", async ({
  page,
}) => {
  await login(page);
  await page.goto("/expenses");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "下载模板", exact: true }).click();
  const download = await downloadPromise;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile((await download.path())!);
  const sheet = workbook.getWorksheet("数据")!;
  expect(sheet.getCell("A1").value).toBe("报销单号");
  expect(sheet.getCell("A2").value).toBeNull();
  const values: Record<string, string> = {
    code: "BX-E2E-001",
    employee: "EMP-006",
    project: "PRJ-2026-001",
    title: "导入的现场费用",
    date: now(),
    expenseType: "差旅报销",
    category: "差旅交通",
    payer: "员工垫付",
    amount: "123.45",
    tax: "0.00",
    payee: "林一",
    payeeAccount: "000012345678",
    payeeBank: "工商银行",
  };
  importSchemas.expenses.columns.forEach(
    (c, i) => (sheet.getCell(2, i + 1).value = values[c.key] || ""),
  );
  await page.getByRole("button", { name: "导入", exact: true }).click();
  const dialog = page.getByRole("dialog", {
    name: "费用报销导入",
    exact: true,
  });
  sheet.getCell(2, 5).value = "2026-02-30";
  let bytes = await workbook.xlsx.writeBuffer();
  await dialog.locator("input[type=file]").setInputFiles({
    name: "错误费用.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from(bytes),
  });
  await expect(
    dialog.getByText("须为有效的YYYY-MM-DD日期", { exact: false }),
  ).toBeVisible();
  await expect(dialog.getByRole("button", { name: /确认导入/ })).toBeDisabled();
  expect(
    (await state(page)).expenses.some((e: any) => e.code === values.code),
  ).toBe(false);
  sheet.getCell(2, 5).value = now();
  bytes = await workbook.xlsx.writeBuffer();
  const payload = {
    name: "费用数据.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from(bytes),
  };
  await dialog.locator("input[type=file]").setInputFiles(payload);
  await expect(dialog.getByRole("button", { name: /确认导入/ })).toBeEnabled();
  await expect(dialog.locator(".el-loading-mask:visible")).toHaveCount(0);
  await page.screenshot({
    path: "../docs/screenshots/08-import-validation.png",
    fullPage: true,
  });
  await dialog.getByRole("button", { name: /确认导入/ }).click();
  await expect(dialog.getByRole("heading", { name: "导入完成" })).toBeVisible();
  expect(
    (await state(page)).expenses.find((e: any) => e.code === values.code)
      .payeeAccount,
  ).toBe("000012345678");
  await dialog.getByRole("tab", { name: "导入记录", exact: true }).click();
  const originalPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "下载原文件" }).click();
  expect((await originalPromise).suggestedFilename()).toBe("费用数据.xlsx");
  await dialog.getByRole("button", { name: "完成", exact: true }).click();
  await page.getByRole("button", { name: "导入", exact: true }).click();
  await dialog.locator("input[type=file]").setInputFiles(payload);
  await expect(
    dialog.getByText("该文件已成功导入，不能重复提交"),
  ).toBeVisible();
  await expect(dialog.getByRole("button", { name: /确认导入/ })).toBeDisabled();
});
test("all authorized pages render by role without runtime errors", async ({
  browser,
}) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  for (const [id, paths] of [
    [
      "u-manager",
      [
        "/",
        "/boards/overview",
        "/boards/projects",
        "/projects",
        "/expenses",
        "/ledger",
        "/treasury",
        "/inventory",
        "/reports",
        "/settings",
      ],
    ],
    ["u-warehouse", ["/inventory"]],
    ["u-treasurer", ["/treasury", "/ledger"]],
    ["u-admin", ["/integrations/dingtalk", "/access", "/settings"]],
  ] as const) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1050 },
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(`${id} ${e.message}`));
    await login(page, id);
    for (const path of paths) {
      await page.goto(path, { waitUntil: "domcontentloaded" });
      await expect(page.locator(".page-heading h1")).toBeVisible();
      await expect(page).not.toHaveURL(/forbidden/);
      await expect(
        page.locator(path === "/" ? ".workbench-grid" : ".query-panel").first(),
      ).toBeVisible();
      if (id === "u-manager" && path === "/boards/overview")
        await page.screenshot({
          path: "../docs/screenshots/09-management-overview.png",
          fullPage: true,
        });
      if (id === "u-manager" && path === "/expenses")
        await page.screenshot({
          path: "../docs/screenshots/10-expense-query.png",
          fullPage: true,
        });
    }
    await context.close();
  }
  expect(errors).toEqual([]);
});
test("project and warehouse actions follow separate permissions", async ({
  page,
}) => {
  await login(page, "u-manager");
  await page.goto("/projects");
  await page.getByRole("button", { name: "新建立项", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "新建立项", exact: true });
  await expect(
    dialog.getByText("预算申请（元）*", { exact: true }),
  ).toBeVisible();
  await expect(dialog.getByText("协作成员", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await page.goto("/inventory");
  await expect(
    page.getByRole("button", { name: "出库申请", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("tab", { name: "库存盘点", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "新建盘点", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText("盘点日期", { exact: true })).toBeVisible();
});
test("bank receipt matching confirms one payment once", async ({ page }) => {
  await login(page, "u-treasurer");
  await page.goto("/treasury");
  const row = page
    .locator(".el-table__body tr")
    .filter({ hasText: "王晨" })
    .first();
  await row.getByRole("button", { name: "关联流水确认", exact: true }).click();
  const dialog = page.getByRole("dialog", {
    name: "认领银行流水",
    exact: true,
  });
  await dialog.locator(".el-select").first().click();
  await page.getByRole("option").filter({ hasText: "ICBC20261103001" }).click();
  await expect(
    dialog.getByRole("button", { name: "确认认领", exact: true }),
  ).toBeEnabled();
  await dialog.getByRole("button", { name: "确认认领", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  const s = await state(page);
  expect(
    s.bankTransactions.find((t: any) => t.id === "bank-tx-001").allocated,
  ).toBe("4280.00");
  expect(s.payments.find((p: any) => p.payee === "王晨").status).toBe("已确认");
  expect(
    s.cash.filter((c: any) => c.bankTransactionId === "bank-tx-001"),
  ).toHaveLength(1);
});
test("warehouse count freezes stock and submits actual quantities for separate review", async ({
  page,
}) => {
  await login(page, "u-warehouse");
  await page.goto("/inventory");
  await page.getByRole("tab", { name: "库存盘点", exact: true }).click();
  await page.getByRole("button", { name: "新建盘点", exact: true }).click();
  const create = page.getByRole("dialog", {
    name: "新建库存盘点",
    exact: true,
  });
  await create.locator(".el-select").click();
  await page.getByRole("option").first().click();
  await create
    .getByRole("button", { name: "生成盘点任务", exact: true })
    .click();
  const detail = page.getByRole("dialog", {
    name: "库存盘点详情",
    exact: true,
  });
  await expect(detail).toBeVisible();
  await expect(
    detail.getByRole("button", { name: "复核并调整库存", exact: true }),
  ).toHaveCount(0);
  const first = detail.locator(".el-table__body tr").first();
  const qty = first.locator(".el-input-number input");
  const old = Number(await qty.inputValue());
  await qty.fill(String(old - 1));
  await qty.press("Tab");
  await first.getByPlaceholder("有差异时必填").fill("实盘复核少一件");
  await detail.getByRole("button", { name: "提交复核", exact: true }).click();
  await expect(detail).not.toBeVisible();
  expect((await state(page)).counts[0].status).toBe("待复核");
});
test("DingTalk external actions require a backend connection", async ({
  page,
}) => {
  await login(page, "u-admin");
  await page.goto("/integrations/dingtalk");
  await expect(
    page.getByRole("button", { name: "获取最新数据", exact: true }),
  ).toBeDisabled();
  await page.getByRole("tab", { name: "考勤记录", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "查询钉钉考勤", exact: true }),
  ).toBeDisabled();
  await expect(page.getByText("暂无考勤记录", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "审批事件", exact: true }).click();
  const replay = page.getByRole("button", { name: "重放", exact: true });
  for (let i = 0; i < (await replay.count()); i++)
    await expect(replay.nth(i)).toBeDisabled();
  await expect(page.getByRole("button", { name: /演示|重置演示/ })).toHaveCount(
    0,
  );
});
test("mobile navigation and date queries fit the viewport", async ({
  page,
}) => {
  await login(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "打开导航", exact: true }).click();
  await page.getByRole("menuitem", { name: "费用管理", exact: true }).click();
  await page
    .locator("nav")
    .getByRole("menuitem", { name: "费用报销", exact: true })
    .click();
  await expect(page.locator(".page-heading h1")).toHaveText("报销与费用");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await expect(page.getByPlaceholder("开始日期")).toBeVisible();
  await page.screenshot({
    path: "../docs/screenshots/11-personal-mobile.png",
    fullPage: true,
  });
});
