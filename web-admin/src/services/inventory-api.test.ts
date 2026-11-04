import { describe, it, expect } from "vitest";
import { lineAmount, quantity } from "./inventory-api";
describe("inventory quantity and cost display", () => {
  it("rounds fractional base-unit purchases to cents", () => {
    expect(lineAmount("3", "0.333333")).toBe("1.00");
    expect(lineAmount("0.5", "0.01")).toBe("0.01");
  });
  it("preserves large amounts beyond the JavaScript integer range", () => {
    expect(lineAmount("999999999999.1234", "999999.123456")).toBe(
      "999999123455123400.77",
    );
  });
  it("does not accept invalid precision or signed costs", () => {
    for (const [q, p] of [
      ["1.00001", "3"],
      ["1", "1.0000001"],
      ["-1", "3"],
      ["1", "-3"],
    ])
      expect(lineAmount(q!, p!)).toBe("0.00");
  });
  it("keeps quantities exact when formatting", () => {
    expect(quantity("999999999999.1234")).toBe("999999999999.1234");
    expect(quantity("1.2000")).toBe("1.2");
    expect(quantity("0.0000")).toBe("0");
    expect(quantity(null)).toBe("—");
  });
});
