import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  pageSpecifications,
  specificationSource,
  requirementModules,
  restoreReview,
} from "./requirements";
describe("full requirements review", () => {
  it("covers every accepted page and verifies the definitions against the original document hash", () => {
    expect(pageSpecifications.map((p) => p.id)).toEqual(
      Array.from(
        { length: 95 },
        (_, i) => `UI-${String(i + 1).padStart(3, "0")}`,
      ),
    );
    const doc = readFileSync(
      new URL(
        "../../../docs/公司财务业务一体化系统_开发与前端页面流程完整规范_V1.3.docx",
        import.meta.url,
      ),
    );
    expect(createHash("sha256").update(doc).digest("hex")).toBe(
      specificationSource.hash,
    );
    expect(requirementModules).toHaveLength(19);
    for (const p of pageSpecifications) {
      expect(p.filters.length, p.id).toBeGreaterThan(0);
      expect(p.columns.length, p.id).toBeGreaterThan(0);
      expect(p.form.length, p.id).toBeGreaterThan(0);
      expect(p.actions.length, p.id).toBeGreaterThan(0);
      expect(p.rules, p.id).toBeTruthy();
      expect(p.reviewRoute).toBe(`/requirements/${p.id}`);
    }
  });
  it("does not treat undocumented required fields as confirmed", () => {
    for (const p of pageSpecifications)
      for (const field of p.form) expect(field.required).toBeNull();
  });
  it("preserves review notes but revokes confirmation when the source changes", () => {
    const record = {
      pageId: "UI-023",
      status: "已确认",
      note: "金额需要含税和不含税",
      reviewer: "需求负责人",
      updatedAt: "2026-11-04",
    };
    const old = restoreReview(
      JSON.stringify({
        version: 1,
        sourceHash: "old-hash",
        records: { "UI-023": record },
      }),
    );
    expect(old.records["UI-023"]!.status).toBe("待确认");
    expect(old.records["UI-023"]!.note).toBe(record.note);
    const current = restoreReview(
      JSON.stringify({
        version: 1,
        sourceHash: specificationSource.hash,
        records: { "UI-023": record },
      }),
    );
    expect(current.records["UI-023"]!.status).toBe("已确认");
  });
  it("recovers safely from malformed review storage and excludes unknown page records", () => {
    expect(restoreReview("broken json").records).toEqual({});
    expect(
      restoreReview(
        JSON.stringify({
          version: 1,
          records: { "UI-999": { status: "已确认" } },
        }),
      ).records,
    ).toEqual({});
  });
  it("keeps the Windows launcher in CRLF and opens the workbench", () => {
    const cmd = readFileSync(
      new URL("../../../启动前端.cmd", import.meta.url),
      "utf8",
    );
    expect(cmd).not.toMatch(/(?<!\r)\n/);
    expect(cmd).toContain("npm run dev -- --open /");
  });
});
