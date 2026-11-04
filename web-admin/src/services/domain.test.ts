import { describe, expect, it } from "vitest";
import { createSeed } from "../data/seed";
import {
  cents,
  decimal,
  money,
  multiplyMoney,
  sumMoney,
  wan,
} from "../utils/money";
import {
  adoptApproval,
  confirmPayment,
  moveStock,
  reviewExpense,
  settleLedger,
} from "./domain";

describe("decimal money", () => {
  it("preserves cents and values above Number.MAX_SAFE_INTEGER", () => {
    expect(sumMoney(["0.10", "0.20"])).toBe("0.30");
    expect(decimal(cents("9007199254740993.99"))).toBe("9007199254740993.99");
    expect(money("9007199254740993.99")).toBe("¥ 9,007,199,254,740,993.99");
    expect(wan("-12345.67")).toBe("-1.23");
  });
  it("rejects scientific notation, excess precision and non-integral counts", () => {
    expect(() => cents("1e3")).toThrow();
    expect(() => cents("1.005")).toThrow();
    expect(() => multiplyMoney("1.00", 1.2)).toThrow();
  });
});
describe("financial and stock boundaries", () => {
  it("adopts an approved instance once and requires separate review and payment", () => {
    const state = createSeed();
    const result = adoptApproval(state, "OA-202611-006");
    expect(result.created).toBe(true);
    expect(adoptApproval(state, "OA-202611-006")).toEqual({
      id: result.id,
      created: false,
    });
    expect(
      state.expenses.filter((e) => e.externalId === "OA-202611-006"),
    ).toHaveLength(1);
    expect(
      state.payments.filter((p) => p.expenseId === result.id),
    ).toHaveLength(0);
    reviewExpense(state, result.id, true);
    const payment = state.payments.find((p) => p.expenseId === result.id)!;
    expect(payment.status).toBe("待确认");
    expect(() => reviewExpense(state, result.id, true)).toThrow();
    const cashCount = state.cash.length;
    confirmPayment(state, payment.id, "演示付款凭证 BANK-TEST-001");
    expect(state.cash).toHaveLength(cashCount + 1);
    expect(() => confirmPayment(state, payment.id, "演示付款凭证")).toThrow();
    expect(state.expenses.find((e) => e.id === result.id)!.status).toBe(
      "已完成",
    );
  });
  it("blocks refused approvals and unmapped templates without creating records", () => {
    const state = createSeed();
    const count = state.expenses.length;
    expect(() => adoptApproval(state, "OA-202611-005")).toThrow();
    expect(() => adoptApproval(state, "OA-202611-007")).toThrow();
    expect(state.expenses).toHaveLength(count);
  });
  it("moves stock between warehouses without adding project cost or changing inventory value", () => {
    const state = createSeed();
    const inventoryValue = () =>
      sumMoney(state.stock.map((s) => multiplyMoney(s.unitCost, s.quantity)));
    const value = inventoryValue();
    const projectCost = state.projects[0]!.cost;
    moveStock(state, {
      stockId: "s3",
      quantity: 2,
      projectId: "p1",
      type: "transfer",
      remark: "演示项目备料",
    });
    expect(state.stock.find((s) => s.id === "s3")!.quantity).toBe(16);
    expect(state.stock.find((s) => s.id === "s6")!.quantity).toBe(8);
    expect(state.projects[0]!.cost).toBe(projectCost);
    expect(inventoryValue()).toBe(value);
  });
  it("consumption reduces inventory and allocates the same cost to its project", () => {
    const state = createSeed();
    const previous = cents(state.projects[0]!.cost);
    moveStock(state, {
      stockId: "s6",
      quantity: 2,
      projectId: "p1",
      type: "consume",
      remark: "演示现场实际安装",
    });
    expect(state.stock.find((s) => s.id === "s6")!.quantity).toBe(4);
    expect(cents(state.projects[0]!.cost) - previous).toBe(256000n);
    expect(state.movements[0]!.cost).toBe("2560.00");
  });
  it("blocks reservations, cross-entity/project use and closed projects before mutation", () => {
    const state = createSeed();
    const snapshot = JSON.stringify(state);
    expect(() =>
      moveStock(state, {
        stockId: "s3",
        quantity: 16,
        projectId: "p1",
        type: "transfer",
        remark: "超可用库存",
      }),
    ).toThrow();
    expect(() =>
      moveStock(state, {
        stockId: "s3",
        quantity: 1,
        projectId: "p4",
        type: "consume",
        remark: "跨法人测试",
      }),
    ).toThrow();
    expect(() =>
      moveStock(state, {
        stockId: "s6",
        quantity: 1,
        projectId: "p2",
        type: "consume",
        remark: "跨项目测试",
      }),
    ).toThrow();
    expect(() =>
      moveStock(state, {
        stockId: "s3",
        quantity: 1,
        projectId: "p6",
        type: "consume",
        remark: "已结项项目",
      }),
    ).toThrow();
    expect(JSON.stringify(state)).toBe(snapshot);
  });
  it("keeps movement quantity consistent with stock balance", () => {
    const state = createSeed();
    moveStock(state, {
      stockId: "s1",
      quantity: 2,
      projectId: "p1",
      type: "transfer",
      remark: "演示礼品调拨",
    });
    const target = state.stock.find(
      (s) => s.sku === "MAT-GFT-001" && s.projectId === "p1",
    )!;
    moveStock(state, {
      stockId: target.id,
      quantity: 1,
      projectId: "p1",
      type: "consume",
      remark: "演示已批准用途",
    });
    for (const row of state.stock)
      expect(
        state.movements
          .filter((m) => m.stockId === row.id)
          .reduce((v, m) => v + m.quantity, 0),
      ).toBe(row.quantity);
  });
  it("prevents excess settlement and updates cash with the exact amount", () => {
    const state = createSeed();
    const row = state.ledger[0]!;
    expect(() =>
      settleLedger(state, row.id, "200000.01", "演示银行回单"),
    ).toThrow();
    expect(() =>
      settleLedger(state, row.id, "-1.00", "演示银行回单"),
    ).toThrow();
    settleLedger(state, row.id, "10000.10", "演示银行回单 BANK-TEST");
    expect(row.settled).toBe("190000.10");
    expect(state.cash[0]!.amount).toBe("10000.10");
  });
});
