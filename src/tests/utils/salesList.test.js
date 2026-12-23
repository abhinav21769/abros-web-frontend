import { describe, expect, it } from "vitest";
import {
  batchesSold,
  buyersOf,
  describeSales,
  halfOf,
  matchesSales,
  needsYearBefore,
  roughly,
  salesSorts,
  salesYear,
  stockNote,
  sumMonths,
} from "../../utils/salesList";

// 23 December 2026: December is the ninth month of the financial year.
const NOW = new Date("2026-12-23T10:00:00+05:30");
const APRIL = new Date("2026-04-10T10:00:00+05:30");

// `sold` gives the units of a month by its place in the year, April being 0.
const product = (id, sold, extra = {}) => ({
  id,
  medicineName: id.toUpperCase(),
  customerNames: [],
  batchBreakdown: [],
  monthlyData: Array.from({ length: 12 }, (_, i) => ({
    quantity: sold[i] || 0,
    free: 0,
    revenue: (sold[i] || 0) * 10,
    orderCount: sold[i] ? 1 : 0,
  })),
  ...extra,
});
const medicine = (_id, quantity, extra = {}) => ({
  _id,
  name: _id.toUpperCase(),
  createdAt: "2025-01-01T00:00:00Z",
  batches: [{ batchNumber: "B1", quantity, expiryDate: "2028-01-01T00:00:00Z" }],
  ...extra,
});
const report = (products, financialYear = 2026) => ({ financialYear, products });
const only = (parts, now = NOW) => describeSales(parts, now)[0];

describe("salesYear", () => {
  it("runs from April to March and knows which months have begun", () => {
    const year = salesYear(2026, NOW);
    expect(year.months[0]).toMatchObject({ key: "2026-04", short: "Apr", begun: true });
    expect(year.months[8]).toMatchObject({ key: "2026-12", current: true });
    expect(year.months[9]).toMatchObject({ key: "2027-01", begun: false });
    expect(year.quarters.map(({ short }) => short)).toEqual([
      "Apr to Jun",
      "Jul to Sep",
      "Oct to Dec",
      "Jan to Mar",
    ]);
    expect(year.quarters[3]).toMatchObject({ title: "Jan to Mar 2027", begun: false });
    expect(year).toMatchObject({ isNow: true, label: "2026-27" });
    expect(salesYear(2025, NOW).isNow).toBe(false);
  });

  it("goes by Indian dates", () => {
    // Still 31 March in London, already 1 April in India.
    expect(salesYear(2026, new Date("2026-03-31T20:00:00Z")).isNow).toBe(true);
  });
});

describe("describeSales", () => {
  it("counts free units, and adds up the year", () => {
    const row = only({
      report: report([
        product("a", { 0: 10, 7: 5 }, {
          monthlyData: [{ quantity: 10, free: 2, revenue: 100, orderCount: 2 }],
        }),
      ]),
    });
    expect(row.total).toEqual({ units: 12, quantity: 10, free: 2, value: 100, bills: 2 });
    expect(row.months).toHaveLength(12);
  });

  it("says how long the stock lasts, by the last three full months", () => {
    // 91 days, and December does not count yet.
    const row = only({
      report: report([product("a", { 5: 60, 6: 61, 7: 61, 8: 500 })]),
      medicines: [medicine("a", 20)],
    });
    expect(row.lasts).toBeCloseTo(10);
    expect(row.monthly).toBeCloseTo(60.88);
    expect(row.counted).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(row.is).toEqual({ low: true, quiet: false });
    expect(stockNote(row)).toBe("lasts 10 days");
  });

  it("only counts the months a new medicine was there", () => {
    const row = only({
      report: report([product("a", { 7: 60 })]),
      medicines: [medicine("a", 90, { createdAt: "2026-11-05T00:00:00Z" })],
    });
    expect(row.counted).toEqual(["2026-11"]);
    expect(row.lasts).toBeCloseTo(45);
  });

  it("counts an older bill entered for a medicine that was added later", () => {
    const row = only({
      report: report([product("a", { 6: 61 })]),
      medicines: [medicine("a", 10, { createdAt: "2026-12-05T00:00:00Z" })],
    });
    expect(row.counted).toEqual(["2026-10", "2026-11"]);
  });

  it("tells what is in stock and does not sell", () => {
    const row = only({
      report: report([product("a", { 5: 40, 6: 9 })]),
      medicines: [medicine("a", 50)],
    });
    expect(row).toMatchObject({ lastSold: "2026-10", lasts: null, is: { low: false, quiet: true } });
    expect(stockNote(row)).toBe("last sold Oct");
  });

  it("does not blame a medicine that was only just added, or is out of stock", () => {
    const parts = { report: report([]), medicines: [medicine("a", 5, { createdAt: "2026-11-20T00:00:00Z" })] };
    expect(only(parts).is.quiet).toBe(false);
    const empty = only({ report: report([product("a", { 5: 40 })]), medicines: [medicine("a", 0)] });
    expect(empty.is).toEqual({ low: true, quiet: false });
    expect(stockNote(empty)).toBe("none left");
  });

  it("goes by its sales when a medicine was entered again later", () => {
    const row = only({
      report: report([product("a", { 5: 40 })]),
      medicines: [medicine("a", 5, { createdAt: "2026-12-20T00:00:00Z" })],
    });
    expect(row).toMatchObject({ lastSold: "2026-09", is: { quiet: true } });
  });

  it("leaves expired batches out of the stock", () => {
    const old = { batchNumber: "OLD", quantity: 100, expiryDate: "2026-01-01T00:00:00Z" };
    const row = only({ report: report([product("a", { 7: 1 })]), medicines: [medicine("a", 0, { batches: [old] })] });
    expect(row.inStock).toBe(0);
  });

  it("adds what is in stock and nobody bought, but only this year", () => {
    const medicines = [medicine("a", 5), medicine("b", 0)];
    const [row, ...rest] = describeSales({ report: report([]), medicines }, NOW);
    expect(rest).toEqual([]);
    expect(row).toMatchObject({ id: "a", name: "A", lastSold: "", is: { quiet: true } });
    expect(stockNote(row)).toBe("none sold");
    expect(describeSales({ report: report([], 2025), medicines }, NOW)).toEqual([]);
  });

  it("says nothing about the stock before it is known, or of another year", () => {
    const products = [product("a", { 7: 60 })];
    expect(only({ report: report(products) })).toMatchObject({ inStock: null, lasts: null, deleted: false });
    const past = only({ report: report(products, 2025), medicines: [medicine("a", 1)] });
    expect(past).toMatchObject({ lasts: null, is: { low: false, quiet: false } });
  });

  it("knows a medicine that was deleted since", () => {
    const row = only({ report: report([product("a", { 7: 60 })]), medicines: [] });
    expect(row).toMatchObject({ deleted: true, is: { low: false, quiet: false } });
    expect(stockNote(row)).toBe("Deleted");
  });

  it("looks into the year before while this one is young", () => {
    expect(needsYearBefore(2026, APRIL)).toBe(true);
    expect(needsYearBefore(2026, new Date("2026-07-01T00:00:00+05:30"))).toBe(false);
    expect(needsYearBefore(2025, APRIL)).toBe(false);
    const parts = {
      report: report([]),
      before: report([product("a", { 9: 30, 10: 30, 11: 30 }), product("b", { 5: 8, 9: 1 })], 2025),
      medicines: [medicine("a", 10), medicine("b", 5), medicine("c", 0)],
    };
    const [a, b, ...rest] = describeSales(parts, APRIL);
    expect(a).toMatchObject({ lastSold: "2026-03", is: { low: true, quiet: false } });
    expect(a.lasts).toBeCloseTo(10);
    expect(a.total.units).toBe(0);
    expect(b).toMatchObject({ lastSold: "2026-01", is: { quiet: true } });
    expect(rest).toEqual([]);
  });
});

describe("words", () => {
  it("rounds an estimate to days, weeks or months", () => {
    expect([0.2, 1, 13, 21, 60, 100, 400].map(roughly)).toEqual([
      "1 day",
      "1 day",
      "13 days",
      "3 weeks",
      "9 weeks",
      "3 months",
      "over a year",
    ]);
  });
});

describe("the list", () => {
  const rows = describeSales(
    {
      report: report([
        product("b", { 0: 5, 7: 30 }, { customerNames: ["City Care"] }),
        product("a", { 0: 50 }),
        product("c", { 7: 1 }),
      ]),
      medicines: [medicine("a", 0), medicine("b", 5, { manufacturer: "Demo Labs" }), medicine("c", 900)],
    },
    NOW,
  );
  const sorted = (id, measure = "value", period) =>
    [...rows].sort(salesSorts(measure, period).find((sort) => sort.id === id).compare).map((row) => row.id);

  it("sorts by the year, or by the months picked", () => {
    expect(sorted("most")).toEqual(["a", "b", "c"]);
    expect(sorted("most", "units", new Set([7]))).toEqual(["b", "c", "a"]);
    expect(sorted("least")).toEqual(["c", "b", "a"]);
    expect(sorted("name")).toEqual(["a", "b", "c"]);
    expect(sorted("lasts")).toEqual(["b", "c", "a"]);
  });

  it("finds a medicine by its name, maker or a customer, word by word", () => {
    const found = (search) => rows.filter((row) => matchesSales(row, search)).map((row) => row.id);
    expect(found("")).toHaveLength(3);
    expect(found("CITY b")).toEqual(["b"]);
    expect(found("demo")).toEqual(["b"]);
    expect(found("zzz")).toEqual([]);
  });

  it("adds up only the months picked", () => {
    expect(sumMonths(rows[0].months, new Set([7])).value).toBe(300);
    expect(sumMonths(rows[0].months).value).toBe(350);
  });

  it("counts the fewest medicines that make half", () => {
    expect(halfOf([10, 50, 20, 20])).toBe(1);
    expect(halfOf([30, 30, 20, 20])).toBe(2);
    expect(halfOf([0, 0])).toBe(0);
  });
});

describe("one medicine", () => {
  it("lists who bought it, the best first", () => {
    const sold = (id, totalRevenue) => ({ id, totalQuantity: 4, totalFree: 1, totalRevenue });
    const customers = [
      { customerId: "c1", customerName: "One", products: [sold("a", 10)] },
      { customerId: "c2", customerName: "Two", products: [sold("b", 90)] },
      { customerId: "c3", customerName: "Walk-in Customer", products: [sold("a", 30)] },
    ];
    expect(buyersOf(customers, "a")).toEqual([
      { id: "c3", name: "Walk-in Customer", deleted: true, units: 5, value: 30 },
      { id: "c1", name: "One", deleted: false, units: 5, value: 10 },
    ]);
  });

  it("lists its batches, and what is left of each", () => {
    const batch = (batchNumber, totalQuantity, currentStock) => ({
      batchNumber,
      totalQuantity,
      totalFree: 0,
      totalRevenue: totalQuantity * 2,
      currentStock,
    });
    const row = only({
      report: report([
        product("a", { 7: 9 }, { batchBreakdown: [batch("Unspecified", 4), batch("b1", 5, 7), batch("B2", 0, 0)] }),
      ]),
      medicines: [medicine("a", 7, { batches: [{ batchNumber: "B1", quantity: 7, expiryDate: "2020-01-01" }] })],
    });
    expect(batchesSold(row)).toEqual([
      { number: "", units: 4, value: 8, left: 0, expired: false },
      { number: "b1", units: 5, value: 10, left: 7, expired: true },
    ]);
  });
});
