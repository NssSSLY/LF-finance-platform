import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { randomUUID } from "node:crypto";
const root = fileURLToPath(new URL("../", import.meta.url)),
  base = "http://127.0.0.1:18080",
  secrets = JSON.parse(
    readFileSync(
      path.join(root, ".runtime/backend-secrets.json"),
      "utf8",
    ).replace(/^\uFEFF/, ""),
  );
const health = await fetch(base + "/api/health").then((r) => r.json());
assert.equal(health.profile, "test");
assert.equal(health.database, "lingfei_test");
const run = "inv" + randomUUID().replaceAll("-", "").slice(0, 10);
let checks = 0;
const check = (yes, why) => {
  assert.ok(yes, why);
  checks++;
};
function sql(q) {
  return execFileSync(
    path.join(root, ".tools/postgresql18/pgsql/bin/psql.exe"),
    [
      "-X",
      "-h",
      "127.0.0.1",
      "-p",
      "55432",
      "-U",
      "lingfei_app",
      "-d",
      "lingfei_test",
      "-v",
      "ON_ERROR_STOP=1",
      "-tA",
      "-f",
      "-",
    ],
    {
      input: q,
      encoding: "utf8",
      env: {
        ...process.env,
        PGPASSWORD: secrets.dbPassword,
        PGCLIENTENCODING: "UTF8",
      },
    },
  ).trim();
}
check(
  sql("SELECT current_database()") === "lingfei_test",
  "isolated database guard",
);
class Client {
  cookies = new Map();
  csrf;
  async call(url, method = "GET", body, expected = 200, headers = {}) {
    if (!["GET", "HEAD"].includes(method) && !this.csrf)
      this.csrf = await this.call("/api/auth/csrf");
    const h = {
      Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
      ...headers,
    };
    if (this.csrf) h[this.csrf.headerName] = this.csrf.token;
    let data;
    if (body instanceof URLSearchParams) {
      h["Content-Type"] = "application/x-www-form-urlencoded";
      data = body.toString();
    } else if (body !== undefined) {
      h["Content-Type"] = "application/json";
      data = JSON.stringify(body);
    }
    const r = await fetch(base + url, {
      method,
      headers: h,
      body: data,
      redirect: "manual",
    });
    for (const c of r.headers.getSetCookie()) {
      const p = c.split(";")[0],
        i = p.indexOf("=");
      this.cookies.set(p.slice(0, i), p.slice(i + 1));
    }
    const payload = await r.json().catch(() => ({}));
    check(
      (Array.isArray(expected) ? expected : [expected]).includes(r.status),
      `${method} ${url}: ${r.status} ${JSON.stringify(payload)}`,
    );
    return Array.isArray(expected)
      ? { status: r.status, body: payload }
      : payload;
  }
  async login(username) {
    await this.call(
      "/api/auth/login",
      "POST",
      new URLSearchParams({ username, password: secrets.bootstrapPassword }),
    );
    this.csrf = undefined;
    this.csrf = await this.call("/api/auth/csrf");
    return this;
  }
}
const admin = await new Client().login("admin"),
  member = await new Client().login("member"),
  reviewer = await new Client().login("reviewer");
if (
  process.argv.includes("--checkpoint") ||
  process.argv.includes("--verify-persistence")
) {
  const reportFile = path.join(root, ".runtime/inventory-test-result.json"),
    report = JSON.parse(readFileSync(reportFile, "utf8")),
    checkpoint = path.join(root, ".runtime/inventory-persistence.json");
  async function capture() {
    return {
      balances: await member.call(
        `/api/inventory/balances?warehouseId=${report.warehouseId}&pageSize=100`,
      ),
      movements: await member.call(
        `/api/inventory/movements?warehouseId=${report.warehouseId}&pageSize=100`,
      ),
      costs: await member.call(
        `/api/inventory/costs?warehouseId=${report.warehouseId}&pageSize=100`,
      ),
      document: await member.call(`/api/inventory/documents/${report.issueId}`),
      project: await member.call(`/api/projects/${report.projectId}`),
      preferences: await member.call(
        "/api/me/table-preferences/UI-073.inventory.balances",
      ),
    };
  }
  if (process.argv.includes("--checkpoint")) {
    writeFileSync(checkpoint, JSON.stringify(await capture(), null, 2));
    console.log("Inventory persistence checkpoint saved.");
  } else {
    assert.deepEqual(
      await capture(),
      JSON.parse(readFileSync(checkpoint, "utf8")),
    );
    report.serverRestartPersistenceVerifiedAt = new Date().toISOString();
    writeFileSync(reportFile, JSON.stringify(report, null, 2));
    console.log(
      "Inventory balances, movements, cost events, original document and account header survived server restart.",
    );
  }
  for (const client of [admin, member, reviewer])
    await client.call("/api/auth/logout", "POST");
  process.exit(0);
}
await new Client().call("/api/inventory/balances", "GET", undefined, 401);
const day = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());
async function project(owner = "u-member") {
  let p = await member.call(
    "/api/projects",
    "POST",
    {
      code: run + "-" + randomUUID().slice(0, 8),
      name: run + " 测试项目",
      entityId: "lf-tech",
      ownerId: owner,
      customer: "仓储测试",
      category: "设备交付",
      description: "独立测试库",
      startDate: day,
      endDate: "2027-12-31",
      budget: "100000.00",
      estimatedRevenue: "100000.00",
      estimatedCost: "0.00",
      members: ["u-member"],
    },
    200,
    { "Idempotency-Key": randomUUID() },
  );
  p = await member.call(`/api/projects/${p.id}/actions`, "POST", {
    action: "submit",
    expectedRevision: p.revision,
  });
  return reviewer.call(`/api/projects/${p.id}/actions`, "POST", {
    action: "approve",
    expectedRevision: p.revision,
    note: "测试同意",
  });
}
const prj = await project();
const warehouseBody = (extra = {}) => ({
  code: run + "-" + randomUUID().slice(0, 8),
  name: run + " 仓库",
  entityId: "lf-tech",
  warehouseType: "COMPANY",
  projectId: null,
  managerId: "u-member",
  userIds: ["u-member"],
  enabled: true,
  frozen: false,
  ...extra,
});
let wh = (
  await admin.call("/api/inventory/warehouses", "POST", warehouseBody())
).warehouse;
const projectWh = (
  await admin.call(
    "/api/inventory/warehouses",
    "POST",
    warehouseBody({ warehouseType: "PROJECT", projectId: prj.id }),
  )
).warehouse;
const privateWh = (
  await admin.call(
    "/api/inventory/warehouses",
    "POST",
    warehouseBody({ managerId: "u-platform", userIds: [] }),
  )
).warehouse;
await member.call(
  `/api/inventory/warehouses/${privateWh.id}`,
  "GET",
  undefined,
  404,
);
const otherEntityWh = (
  await admin.call(
    "/api/inventory/warehouses",
    "POST",
    warehouseBody({
      entityId: "lf-engineering",
      managerId: "u-platform",
      userIds: [],
    }),
  )
).warehouse;
await member.call(
  `/api/inventory/warehouses/${otherEntityWh.id}`,
  "GET",
  undefined,
  404,
);
await admin.call(
  "/api/inventory/warehouses",
  "POST",
  warehouseBody({
    entityId: "lf-engineering",
    managerId: "u-platform",
    userIds: [],
    warehouseType: "PROJECT",
    projectId: prj.id,
  }),
  400,
);
sql(
  `INSERT INTO tenant(id,name) VALUES('${run}','foreign');INSERT INTO legal_entity(id,tenant_id,name) VALUES('${run}','${run}','foreign');INSERT INTO app_user(id,tenant_id,username,password_hash,name,department,all_projects) SELECT '${run}','${run}','${run}',password_hash,'foreign','test',true FROM app_user WHERE id='u-platform';INSERT INTO user_entity VALUES('${run}','${run}','${run}');INSERT INTO user_permission VALUES('${run}','inventory.read'),('${run}','inventory.all');`,
);
const outsider = await new Client().login(run);
await outsider.call(
  `/api/inventory/warehouses/${wh.id}`,
  "GET",
  undefined,
  404,
);
check(
  (await outsider.call("/api/inventory/materials")).total === 0,
  "cross-tenant material isolation",
);
const materialBody = (extra = {}) => ({
  code: run + "-" + randomUUID().slice(0, 8),
  name: run + " 礼品",
  category: "礼品",
  unit: "盒",
  kind: "CONSUMABLE",
  enabled: true,
  ...extra,
});
const mat = await admin.call(
  "/api/inventory/materials",
  "POST",
  materialBody(),
);
const mat2 = await admin.call(
  "/api/inventory/materials",
  "POST",
  materialBody({ category: "办公耗材" }),
);
const equipment = await admin.call(
  "/api/inventory/materials",
  "POST",
  materialBody({ name: run + " 设备", kind: "EQUIPMENT", unit: "台" }),
);
await member.call("/api/inventory/materials", "POST", materialBody(), 403);
await admin.call(
  `/api/inventory/materials/${mat.id}`,
  "PUT",
  {
    ...materialBody(),
    code: mat.code,
    name: mat.name,
    unit: "瓶",
    expectedRevision: mat.revision,
  },
  400,
);
const line = (qty, price = "100", m = mat, batch = "B1") => ({
  materialId: m.id,
  batch,
  quantity: String(qty),
  unitPrice: String(price),
});
const body = (extra = {}) => ({
  documentType: "PURCHASE_IN",
  warehouseId: wh.id,
  projectId: null,
  originalDocumentId: null,
  businessDate: day,
  sourceReference: run + "-" + randomUUID().slice(0, 8),
  recipient: "",
  purpose: "项目实际耗用测试",
  lines: [line(10)],
  ...extra,
});
async function create(b, client = member, expected = 200, key = randomUUID()) {
  return client.call("/api/inventory/documents", "POST", b, expected, {
    "Idempotency-Key": key,
  });
}
async function act(doc, action, client, expected = 200, note = "独立审核通过") {
  return client.call(
    `/api/inventory/documents/${doc.document.id}/actions`,
    "POST",
    { action, expectedRevision: doc.document.revision, note },
    expected,
  );
}
async function approve(doc) {
  doc = await act(doc, "submit", member);
  return act(doc, "approve", reviewer);
}
async function post(doc) {
  return act(await approve(doc), "post", admin);
}
async function balances(warehouse = wh.id) {
  return (
    await member.call(
      `/api/inventory/balances?warehouseId=${warehouse}&pageSize=100`,
    )
  ).items;
}
const find = (rows, m = mat, b = "B1") =>
  rows.find((r) => r.materialId === m.id && r.batch === b);
let receipt = await create(body());
const receiptKey = randomUUID();
const sameBody = body({
  sourceReference: run + "-idempotent",
  lines: [line(1, "100", mat, "OTHER")],
});
const repeated = await Promise.all(
  [0, 1].map(() => create(sameBody, member, 200, receiptKey)),
);
check(
  repeated[0].document.id === repeated[1].document.id,
  "concurrent create replay",
);
await create({ ...sameBody, purpose: "changed" }, member, 409, receiptKey);
await create({ ...body(), tenantId: "forged" }, member, 400);
await create(body({ lines: [line("1.00001")] }), member, 400);
await create(body({ lines: [line("0")] }), member, 400);
await create(body({ lines: [line("1.1", "100", equipment)] }), member, 400);
await create(
  body({
    documentType: "CONSUME_OUT",
    projectId: prj.id,
    recipient: "领用人",
    lines: [line(1, "0", equipment)],
  }),
  member,
  400,
);
await act(receipt, "post", admin, 409);
receipt = await act(receipt, "submit", member);
sql(
  "INSERT INTO user_permission VALUES('u-member','inventory.approve') ON CONFLICT DO NOTHING",
);
try {
  await act(receipt, "approve", member, 403);
} finally {
  sql(
    "DELETE FROM user_permission WHERE user_id='u-member' AND permission='inventory.approve'",
  );
}
await act(receipt, "approve", admin, 200); // admin is independent of the member creator.
receipt = await member.call(`/api/inventory/documents/${receipt.document.id}`);
check((await balances()).length === 0, "approval does not add inventory");
await act(receipt, "post", member, 403);
const posts = await Promise.all(
  [0, 1].map(() =>
    act(receipt, "post", admin, 200, "过账备注不得覆盖审核意见"),
  ),
);
receipt = posts[0];
check(
  receipt.document.reviewNote === "独立审核通过",
  "posting retains independent approval opinion",
);
check(
  posts[0].document.revision === posts[1].document.revision,
  "post replay is idempotent",
);
check(
  sql(
    `SELECT count(*) FROM inventory_movement WHERE document_id='${receipt.document.id}'`,
  ) === "1",
  "one movement per line",
);
let stock = find(await balances());
check(
  stock.quantity === "10.0000" && stock.amount === "1000.00",
  "receipt posted",
);
check(
  (await member.call(`/api/projects/${prj.id}`)).materialCost === "0.00",
  "receipts do not become project expense",
);
await create(
  body({ sourceReference: receipt.document.sourceReference }),
  member,
  409,
);
await member.call(
  `/api/inventory/documents/${receipt.document.id}`,
  "PUT",
  { ...body(), expectedRevision: receipt.document.revision },
  409,
);
await post(await create(body({ lines: [line(10, "200")] })));
stock = find(await balances());
check(
  stock.quantity === "20.0000" &&
    stock.amount === "3000.00" &&
    stock.unitCost === "150.000000",
  "batch moving average valuation",
);
const issueBody = (qty, extra = {}) =>
  body({
    documentType: "CONSUME_OUT",
    projectId: prj.id,
    recipient: "张三",
    sourceReference: "",
    lines: [line(qty, "0")],
    ...extra,
  });
let issue = await create(issueBody(7));
issue = await approve(issue);
stock = find(await balances());
check(
  stock.reserved === "7.0000" &&
    stock.available === "13.0000" &&
    stock.quantity === "20.0000",
  "approved issue reserves without deducting book stock",
);
issue = await act(issue, "post", admin);
stock = find(await balances());
check(
  stock.quantity === "13.0000" &&
    stock.reserved === "0.0000" &&
    stock.amount === "1950.00",
  "issue post atomically releases reservation and deducts stock",
);
check(
  (await member.call(`/api/projects/${prj.id}`)).materialCost === "1050.00",
  "actual material expense reaches project",
);
const returnBody = (qty, original = issue) =>
  body({
    documentType: "RETURN_IN",
    warehouseId: original.document.warehouseId,
    projectId: prj.id,
    originalDocumentId: original.document.id,
    sourceReference: "",
    lines: [{ sourceLineId: original.lines[0].id, quantity: String(qty) }],
  });
const ret = await post(await create(returnBody(2)));
check(ret.document.totalAmount === "300.00", "return uses original issue cost");
check(
  (await member.call(`/api/projects/${prj.id}`)).materialCost === "750.00",
  "return reverses project material expense",
);
let r1 = await approve(await create(returnBody(3)));
await create(returnBody(3), member, 409);
r1 = await act(r1, "revoke", reviewer);
check(
  r1.document.status === "RETURNED",
  "revoke releases reserved return allowance",
);
await post(await create(returnBody(5)));
stock = find(await balances());
check(
  stock.quantity === "20.0000" && stock.amount === "3000.00",
  "full return restores exact original amount",
);
check(
  (await member.call(`/api/projects/${prj.id}`)).materialCost === "0.00",
  "full return leaves no project cost residue",
);
await create(returnBody(1), member, 409);
// Approval race for more than available stock: precisely one succeeds.
let c1 = await act(await create(issueBody(15)), "submit", member),
  c2 = await act(await create(issueBody(15)), "submit", member);
const raced = await Promise.all(
  [c1, c2].map((d) =>
    reviewer.call(
      `/api/inventory/documents/${d.document.id}/actions`,
      "POST",
      {
        action: "approve",
        expectedRevision: d.document.revision,
        note: "并发审核",
      },
      [200, 409],
    ),
  ),
);
check(
  raced.filter((r) => r.status === 200).length === 1 &&
    raced.filter((r) => r.status === 409).length === 1,
  "concurrent approvals cannot over-reserve",
);
const approved = raced.find((r) => r.status === 200).body;
await act(approved, "post", admin);
stock = find(await balances());
check(
  stock.quantity === "5.0000" && stock.reserved === "0.0000",
  "concurrent issue does not overdraw",
);
// Frozen warehouses block posting, while revoking approval still releases stock.
let frozenDoc = await approve(await create(issueBody(1)));
const whCmd = (w, extra = {}) => ({
  ...warehouseBody(),
  code: w.code,
  name: w.name,
  warehouseType: w.warehouseType,
  projectId: w.projectId,
  managerId: w.managerId,
  expectedRevision: w.revision,
  ...extra,
});
wh = (
  await admin.call(
    `/api/inventory/warehouses/${wh.id}`,
    "PUT",
    whCmd(wh, { frozen: true }),
  )
).warehouse;
await act(frozenDoc, "post", admin, 409);
stock = find(await balances());
check(
  stock.frozen === "5.0000" && stock.available === "0",
  "frozen stock cannot be available",
);
await act(frozenDoc, "revoke", reviewer);
wh = (
  await admin.call(
    `/api/inventory/warehouses/${wh.id}`,
    "PUT",
    whCmd(wh, { frozen: false }),
  )
).warehouse;
await admin.call(
  `/api/inventory/warehouses/${wh.id}`,
  "PUT",
  whCmd(wh, { enabled: false }),
  409,
);
await admin.call(
  `/api/inventory/materials/${mat.id}`,
  "PUT",
  {
    code: mat.code,
    name: mat.name,
    category: mat.category,
    unit: mat.unit,
    kind: mat.kind,
    enabled: false,
    expectedRevision: mat.revision,
  },
  409,
);
const historical = await member.call(
  `/api/inventory/balances?warehouseId=${wh.id}&asOf=2000-01-01`,
);
check(
  historical.items.every(
    (r) =>
      Number(r.quantity) === 0 &&
      Number(r.amount) === 0 &&
      r.available == null &&
      r.reserved == null,
  ),
  "historical stock from dated movements; no fabricated old reservations",
);
let backdated = await approve(
  await create(body({ businessDate: "2000-01-01" })),
);
await act(backdated, "post", admin, 409);
await post(
  await create(
    body({
      warehouseId: projectWh.id,
      projectId: prj.id,
      lines: [line(3, "0.333333", mat, "ROUND")],
    }),
  ),
);
let round = await post(
  await create(
    issueBody(3, {
      warehouseId: projectWh.id,
      lines: [line(3, "0", mat, "ROUND")],
    }),
  ),
);
check(
  round.document.totalAmount === "1.00",
  "full stock issue clears valuation cents",
);
const returnAmounts = [];
for (let i = 0; i < 3; i++)
  returnAmounts.push(
    (await post(await create(returnBody(1, round)))).document.totalAmount,
  );
check(
  returnAmounts.join(",") === "0.33,0.34,0.33",
  "partial returns use cumulative original cost rounding",
);
// Deliberately invalidate the second line in the test database: the entire post must roll back.
await post(
  await create(
    body({ lines: [line(3, "10", mat, "TX"), line(3, "20", mat2, "TX")] }),
  ),
);
let atomic = await approve(
  await create(
    issueBody(1, {
      lines: [line(1, "0", mat, "TX"), line(1, "0", mat2, "TX")],
    }),
  ),
);
const failing = atomic.lines.at(-1).materialId;
const before = sql(
  `SELECT sum(quantity)||':'||sum(amount)||':'||sum(reserved) FROM inventory_balance WHERE warehouse_id='${wh.id}'`,
);
sql(`UPDATE inventory_material SET enabled=false WHERE id='${failing}'`);
try {
  await act(atomic, "post", admin, 409);
} finally {
  sql(`UPDATE inventory_material SET enabled=true WHERE id='${failing}'`);
}
check(
  sql(
    `SELECT sum(quantity)||':'||sum(amount)||':'||sum(reserved) FROM inventory_balance WHERE warehouse_id='${wh.id}'`,
  ) === before,
  "multi-line stock mutation rollback",
);
check(
  sql(
    `SELECT count(*) FROM inventory_movement WHERE document_id='${atomic.document.id}'`,
  ) === "0",
  "failed post leaves no movement or cost event",
);
await act(atomic, "post", admin);
// Exact large decimal amounts stay strings throughout the HTTP boundary.
const large = await post(
  await create(
    body({ lines: [line("999999999999.1234", "999999.123456", mat, "LARGE")] }),
  ),
);
check(
  typeof large.document.totalAmount === "string" &&
    large.document.totalAmount === "999999123455123400.77",
  "large decimal precision",
);
const precise = await post(
  await create(body({ lines: [line("0.0001", "1.123456", mat, "PRECISE")] })),
);
check(
  precise.lines[0].unitPrice === "1.123456",
  "posted receipt preserves original six-decimal input price",
);
// Full-result sorting and paging are verified with isolated material fixtures.
sql(
  `INSERT INTO inventory_material(id,tenant_id,code,name,category,unit,kind) SELECT '${run}-page-'||i,'lingfei','${run}-PAGE-'||lpad(i::text,3,'0'),'${run} 分页物料 '||i,'测试','件','CONSUMABLE' FROM generate_series(1,125)i`,
);
const pageQuery = `/api/inventory/materials?keyword=${run}-PAGE-&sortField=code&sortOrder=desc`;
const first = await member.call(pageQuery);
check(
  first.total === 125 &&
    first.items.length === 10 &&
    first.items[0].code.endsWith("125"),
  "server sorting before pagination",
);
for (const size of [20, 50, 100])
  check(
    (await member.call(pageQuery + `&pageSize=${size}`)).items.length === size,
    `page size ${size}`,
  );
await member.call(
  "/api/inventory/balances?sortField=quantity;drop",
  "GET",
  undefined,
  400,
);
await member.call(
  "/api/inventory/materials?pageSize=11",
  "GET",
  undefined,
  400,
);
await member.call(
  "/api/inventory/movements?from=2027-01-01&to=2026-01-01",
  "GET",
  undefined,
  400,
);
check(
  (
    await member.call(
      `/api/inventory/documents?warehouseType=PROJECT&pageSize=100`,
    )
  ).items.every((d) => d.warehouseType === "PROJECT"),
  "company/project query isolation",
);
for (const key of [
  "UI-065.inventory.warehouses",
  "UI-067.inventory.materials",
  "UI-071.inventory.documents",
  "UI-073.inventory.balances",
  "UI-077.inventory.documents",
  "UI-078.inventory.documents",
  "UI-082.inventory.documents",
  "UI-089.inventory.movements",
  "UI-090.inventory.costs",
])
  check(
    (await member.call("/api/ui/tables/" + key)).columns.length > 5,
    "table metadata " + key,
  );
const prefUrl = "/api/me/table-preferences/UI-073.inventory.balances";
let pref = await member.call(prefUrl);
const saved = await member.call(prefUrl, "PUT", {
  schemaVersion: 1,
  expectedRevision: pref.revision,
  columns: pref.columns.map((c) => ({
    ...c,
    widthPx: c.columnKey === "materialName" ? 246 : c.widthPx,
  })),
  sort: { columnKey: "amount", direction: "desc" },
});
check(
  (await member.call(prefUrl)).revision === saved.revision,
  "inventory personal header persisted",
);
await outsider.call(
  `/api/inventory/documents/${receipt.document.id}`,
  "GET",
  undefined,
  404,
);
await outsider.call(
  `/api/inventory/materials/${mat.id}`,
  "GET",
  undefined,
  400,
);
check(
  !(await member.call("/api/inventory/warehouses?pageSize=100")).items.some(
    (w) => w.id === privateWh.id || w.id === otherEntityWh.id,
  ),
  "warehouse list does not reveal unauthorized warehouses",
);
check(
  sql(
    `SELECT count(*) FROM inventory_balance b WHERE b.warehouse_id IN('${wh.id}','${projectWh.id}') AND (b.quantity<0 OR b.reserved<0 OR b.reserved>b.quantity OR b.amount<0)`,
  ) === "0",
  "stock nonnegative invariants",
);
check(
  sql(
    `SELECT count(*) FROM inventory_balance b WHERE b.warehouse_id IN('${wh.id}','${projectWh.id}') AND (b.quantity<>(SELECT coalesce(sum(v.quantity_delta),0) FROM inventory_movement v WHERE v.balance_id=b.id) OR b.amount<>(SELECT coalesce(sum(v.amount_delta),0) FROM inventory_movement v WHERE v.balance_id=b.id))`,
  ) === "0",
  "stock equals immutable movement sums",
);
const report = {
  verifiedAt: new Date().toISOString(),
  checks,
  database: "lingfei_test",
  warehouseId: wh.id,
  projectWarehouseId: projectWh.id,
  materialId: mat.id,
  projectId: prj.id,
  receiptId: receipt.document.id,
  issueId: issue.document.id,
  returnId: ret.document.id,
  run,
  coverage: [
    "permissions and warehouse scope",
    "draft/independent approval/post",
    "idempotent create and post",
    "available/reserved/frozen stock",
    "concurrent issue reservations",
    "batch weighted average and decimal precision",
    "original-cost partial returns",
    "transactional stock/movement/cost rollback",
    "project material costs",
    "historical inventory",
    "server pagination and sorting",
    "all warehouse page metadata and personal headers",
    "ledger-to-balance equality",
  ],
  limitations: [
    "No DingTalk",
    "No transfers, loans, counts, equipment delivery or general ledger posting",
  ],
};
for (const client of [admin, member, reviewer])
  await client.call("/api/auth/logout", "POST");
report.checks = checks;
writeFileSync(
  path.join(root, ".runtime/inventory-test-result.json"),
  JSON.stringify(report, null, 2),
);
console.log(
  JSON.stringify({
    result: "passed",
    checks,
    database: "lingfei_test",
    report: ".runtime/inventory-test-result.json",
  }),
);
