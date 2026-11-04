import { test, expect, type Page } from "@playwright/test";
import { readFileSync, writeFileSync, unlinkSync, mkdirSync } from "node:fs";
const password = JSON.parse(
  readFileSync(
    new URL("../../.runtime/backend-secrets.json", import.meta.url),
    "utf8",
  ).replace(/^\uFEFF/, ""),
).bootstrapPassword;
async function login(page: Page, username = "admin") {
  await page.goto("/projects");
  await expect(page).toHaveURL(/\/login/);
  await page.getByRole("textbox", { name: "账号", exact: true }).fill(username);
  await page.getByRole("textbox", { name: "密码", exact: true }).fill(password);
  const initialRows = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/projects" &&
      r.request().method() === "GET" &&
      r.status() === 200,
  );
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page).toHaveURL((u) => u.pathname === "/projects");
  await initialRows;
  await expect(page.locator(".business-data-table")).toBeVisible();
  await expect(page.locator(".el-loading-mask:visible")).toHaveCount(0);
}
test.beforeEach(async ({ request }) => {
  const health = await request.get("/api/health").then((r) => r.json());
  expect(health).toMatchObject({ profile: "test", database: "lingfei_test" });
});
test("real login, project create/reload, logo and server header persistence across browsers", async ({
  page,
  browser,
}) => {
  test.setTimeout(60000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page);
  // The original supplied PNG is shown expanded; the compact view uses its wing mark.
  await expect(page.locator("img.brand-lockup")).toHaveJSProperty(
    "naturalWidth",
    289,
  );
  await page.locator(".shell-menu-toggle").click();
  await expect(page.locator("img.brand-symbol")).toHaveJSProperty(
    "complete",
    true,
  );
  await expect
    .poll(() =>
      page
        .locator("img.brand-symbol")
        .evaluate((e: HTMLImageElement) => e.naturalWidth),
    )
    .toBeGreaterThan(0);
  await page.locator(".shell-menu-toggle").click();
  const name = `浏览器验证-${Date.now()}`;
  await page.getByRole("button", { name: "新建立项", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "新建立项", exact: true });
  await dialog
    .getByRole("textbox", { name: "项目名称", exact: true })
    .fill(name);
  await dialog
    .getByRole("textbox", { name: "客户", exact: true })
    .fill("本地测试客户");
  await dialog
    .getByRole("textbox", { name: "立项预算", exact: true })
    .fill("12345.67");
  await dialog.getByRole("button", { name: "保存草稿", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  async function find(p: Page) {
    await p.getByPlaceholder("项目名称、编号").fill(name);
    await p.getByRole("button", { name: "查询", exact: true }).click();
    await expect(p.locator(".el-table__body tr")).toHaveCount(1);
    await expect(p.locator(".el-table__body tr")).toContainText(name);
  }
  await find(page);
  await page.reload();
  await find(page);
  const table = page.locator(".business-data-table");
  await table.getByRole("button", { name: "表头设置", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "表头设置", exact: true });
  await settings
    .getByRole("spinbutton", { name: "项目 / 客户列宽", exact: true })
    .fill("266");
  const period = settings
    .locator(".column-setting-row")
    .filter({ hasText: "项目周期" });
  if (await period.getByRole("checkbox").isChecked())
    await period.locator(".el-checkbox").click();
  await settings.getByRole("button", { name: "保存设置", exact: true }).click();
  await expect(settings).not.toBeVisible();
  await expect(table.locator("th").filter({ hasText: "项目周期" })).toHaveCount(
    0,
  );
  const fresh = await browser.newContext({
    baseURL: "http://127.0.0.1:5175",
    viewport: { width: 1440, height: 1000 },
  });
  const p = await fresh.newPage();
  await login(p);
  await expect(p.locator("th").filter({ hasText: "项目 / 客户" })).toHaveCSS(
    "width",
    "266px",
  );
  await expect(p.locator("th").filter({ hasText: "项目周期" })).toHaveCount(0);
  await find(p);
  await p.screenshot({
    path: "../docs/screenshots/25-backend-project.png",
    animations: "disabled",
  });
  await fresh.close();
  await page.getByRole("tab", { name: "我的工作台", exact: true }).click();
  await expect(page.locator(".personal-metrics .metric-card")).toHaveCount(4);
  await expect(page.locator(".reminder-module")).toBeVisible();
  await page.screenshot({
    path: "../docs/screenshots/26-backend-home.png",
    animations: "disabled",
  });
  expect(errors).toEqual([]);
});
test("personal table columns stay isolated and unimplemented modules cannot open", async ({
  page,
}) => {
  await login(page, "member");
  await expect(page.locator("th").filter({ hasText: "项目周期" })).toHaveCount(
    1,
  );
  await expect(page.locator("th").filter({ hasText: "项目 / 客户" })).toHaveCSS(
    "width",
    "240px",
  );
  await page.goto("/expenses");
  await expect(page).toHaveURL(/\/forbidden$/);
  await page.goto("/projects");
  await page.locator(".user-profile").click();
  await page.getByRole("button", { name: "退出登录", exact: true }).click();
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  await page.goto("/projects");
  await expect(page).toHaveURL(/\/login/);
});
test("expired server session returns the user to login", async ({ page }) => {
  await login(page);
  await page.evaluate(async () => {
    const token = await fetch("/api/auth/csrf").then((r) => r.json());
    await fetch("/api/auth/logout", {
      method: "POST",
      headers: { [token.headerName]: token.token },
    });
  });
  await page.getByRole("button", { name: "查询", exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
});

test("generated reports do not reload an open page", async ({ page }) => {
  await page.goto("/login");
  await expect(
    page.getByRole("button", { name: "登录", exact: true }),
  ).toBeVisible();
  await page.evaluate(() => {
    (window as any).__reportWatchProbe = "unchanged";
  });
  const artifact = new URL(
    "../test-results-backend/watch-probe.html",
    import.meta.url,
  );
  mkdirSync(new URL("../test-results-backend/", import.meta.url), {
    recursive: true,
  });
  const navigation = page
    .waitForEvent("framenavigated", {
      predicate: (frame) => frame === page.mainFrame(),
      timeout: 1500,
    })
    .then(
      () => true,
      () => false,
    );
  try {
    writeFileSync(
      artifact,
      "<!doctype html><title>Temporary report watch probe</title>",
    );
    expect(await navigation).toBe(false);
    expect(await page.evaluate(() => (window as any).__reportWatchProbe)).toBe(
      "unchanged",
    );
  } finally {
    unlinkSync(artifact);
  }
});
