import { describe, expect, it } from "vitest";
import {
  describeMovement,
  describeStock,
  lineScale,
  matchesStock,
  placeOnLine,
  STOCK_SORTS,
  stockValue,
  yearMarks,
} from "../../utils/stockList";

// 12:00 IST on 23 Dec 2026
const NOW = new Date("2026-12-23T06:30:00Z");
const on = (date) => `${date}T00:00:00+05:30`;
const batch = (batchNumber, expiryDate, quantity, rate = 10) => ({
  _id: batchNumber,
  batchNumber,
  expiryDate: on(expiryDate),
  quantity,
  rate,
  mrp: rate * 2,
  ptr: rate * 1.5,
});
const medicine = (name, batches, extra = {}) => ({ _id: name, name, batches, ...extra });
const row = (...args) => describeStock(medicine(...args), NOW);

describe("describeStock", () => {
  it("counts what can be sold apart from what has expired", () => {
    const { sellable, expiredUnits, is } = row("A", [
      batch("OLD", "2026-11-01", 40),
      batch("NOW", "2026-12-23", 5),
      batch("NEW", "2028-01-01", 300),
    ]);
    expect(sellable).toBe(305);
    expect(expiredUnits).toBe(40);
    expect(is).toEqual({ expired: true, near: true, low: false, out: false });
  });

  it("calls a batch near its expiry up to 180 days before it", () => {
    expect(row("A", [batch("X", "2027-06-21", 1)]).is.near).toBe(true);
    expect(row("A", [batch("X", "2027-06-22", 1)]).is.near).toBe(false);
  });

  it("ignores an empty batch, however old", () => {
    const { held, is, sellable } = row("A", [batch("X", "2026-01-01", 0)]);
    expect(held).toEqual([]);
    expect(sellable).toBe(0);
    expect(is).toEqual({ expired: false, near: false, low: false, out: true });
  });

  it("prices a medicine by the batch that sells first", () => {
    const { mrp, ptr } = row("A", [
      batch("LATER", "2028-01-01", 10, 50),
      batch("FIRST", "2027-08-01", 10, 30),
      batch("GONE", "2026-01-01", 10, 90),
    ]);
    expect([mrp, ptr]).toEqual([60, 45]);
  });

  it("reads a medicine saved before batches existed", () => {
    const old = describeStock(
      { _id: "o", name: "OLD", batchNumber: "B-1", quantity: 250, expiryDate: on("2027-03-01"), rate: 4, mrp: 9 },
      NOW,
    );
    expect(old.sellable).toBe(250);
    expect(old.held).toHaveLength(1);
    expect(old.mrp).toBe(9);
    expect(old.is.near).toBe(true);
  });
});

describe("matchesStock", () => {
  const found = (search) =>
    matchesStock(
      row("PARACETAMOL 500", [batch("PCM-7", "2028-01-01", 1)], {
        manufacturer: "Example Pharma",
        packagingType: "10x10",
      }),
      search,
    );

  it("looks in the name, maker, pack and batch numbers, in any order", () => {
    expect(found("")).toBe(true);
    expect(found("para")).toBe(true);
    expect(found("example 500")).toBe(true);
    expect(found(" pcm-7 ")).toBe(true);
    expect(found("para other")).toBe(false);
  });
});

describe("STOCK_SORTS", () => {
  const rows = [
    row("B 10", [batch("b", "2027-02-01", 5)]),
    row("a", [batch("a", "2026-01-01", 7), batch("a2", "2029-01-01", 9)]),
    row("B 2", []),
  ];
  const order = (id) =>
    [...rows].sort(STOCK_SORTS.find((sort) => sort.id === id).compare).map((r) => r.id);

  it("orders by name as people read numbers", () => {
    expect(order("name")).toEqual(["a", "B 2", "B 10"]);
  });

  it("puts expired stock first and medicines without stock last", () => {
    expect(order("expiry")).toEqual(["a", "B 10", "B 2"]);
  });

  it("orders by the units that can be sold", () => {
    expect(order("least")).toEqual(["B 2", "B 10", "a"]);
    expect(order("most")).toEqual(["a", "B 10", "B 2"]);
  });

  it("falls back to the name when two are equal", () => {
    const tie = [row("Z", []), row("C", [])];
    expect(tie.sort(STOCK_SORTS[1].compare).map((r) => r.id)).toEqual(["C", "Z"]);
  });
});

describe("the line", () => {
  it("runs to the furthest expiry in half years, within limits", () => {
    const months = (date) => lineScale([row("A", [batch("X", date, 1)])]).months;
    expect(months("2027-01-10")).toBe(18);
    expect(months("2028-12-01")).toBe(24);
    expect(months("2035-01-01")).toBe(36);
    expect(lineScale([])).toEqual({ months: 18, fullBar: 1 });
  });

  it("does not let one huge batch flatten the others", () => {
    const rows = Array.from({ length: 19 }, (_, i) => row(`M${i}`, [batch("X", "2028-01-01", 100)]));
    expect(lineScale([...rows, row("BIG", [batch("X", "2028-01-01", 90000)])]).fullBar).toBe(100);
  });

  it("keeps every place on it", () => {
    expect(placeOnLine(0, 18)).toBe(0);
    expect(placeOnLine(-5, 18)).toBe(0);
    expect(placeOnLine(9999, 18)).toBe(100);
    expect(placeOnLine(274, 18)).toBeCloseTo(50, 0);
  });

  it("marks each January by its year and each July", () => {
    expect(yearMarks(24, NOW).map((mark) => mark.label)).toEqual(["2027", "Jul", "2028", "Jul"]);
  });
});

describe("stockValue", () => {
  const rows = [
    row("A", [batch("OLD", "2026-12-01", 10, 5), batch("SOON", "2027-02-10", 20, 5)]),
    row("B", [batch("LATE", "2027-02-20", 10, 5), batch("FAR", "2040-01-01", 2, 100)]),
    row("C", [{ ...batch("NONE", "2027-01-01", 3, 1), expiryDate: undefined }]),
  ];
  const value = stockValue(rows, 18, NOW);

  it("adds up all of it, what has expired and what expires soon", () => {
    expect(value.total).toBe(50 + 100 + 50 + 200 + 3);
    expect(value.expired).toBe(50);
    expect(value.near).toBe(150);
  });

  it("puts each batch in its month, and the far ones in the last", () => {
    expect(value.months).toHaveLength(18);
    expect(value.months.find((month) => month.key === "2027-02").value).toBe(150);
    expect(value.months.at(-1)).toMatchObject({ key: "2028-05", value: 200, near: 0 });
  });
});

describe("describeMovement", () => {
  const say = (type, quantityChange, extra = { referenceType: "invoice", referenceLabel: "AH-1" }) =>
    describeMovement({ type, quantityChange, ...extra });

  it("tells a sale from one that was taken back", () => {
    expect(say("sale", -5)).toEqual({ what: "Sold", bill: "AH-1" });
    expect(say("sale", 5)).toEqual({ what: "Deleted", bill: "AH-1" });
    expect(say("purchase", 5)).toEqual({ what: "Bought", bill: "AH-1" });
    expect(say("purchase", -5)).toEqual({ what: "Deleted", bill: "AH-1" });
    expect(say("adjustment", 5)).toEqual({ what: "Edited", bill: "AH-1" });
  });

  it("names no bill for a change made here", () => {
    expect(say("adjustment", 5, { referenceType: "medicine", referenceLabel: "PARACETAMOL" })).toEqual({
      what: "Changed by hand",
    });
    expect(say("opening", 5, {})).toEqual({ what: "Opening stock" });
  });
});
