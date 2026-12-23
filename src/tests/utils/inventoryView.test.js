import { describe, expect, it } from "vitest";
import { sellsFirst, stockLevel } from "../../utils/inventoryView";

// 12:00 IST on 4 Nov 2026
const NOW = new Date("2026-11-04T06:30:00Z");
const on = (date) => `${date}T00:00:00+05:30`;

describe("stockLevel", () => {
  it("separates out, low and healthy stock", () => {
    expect(stockLevel(0)).toBe("out");
    expect(stockLevel(-4)).toBe("out");
    expect(stockLevel(199)).toBe("low");
    expect(stockLevel(200)).toBe("ok");
    expect(stockLevel(undefined)).toBe("out");
  });
});

describe("sellsFirst", () => {
  const later = { quantity: 100, expiryDate: on("2027-06-01") };
  const sooner = { quantity: 50, expiryDate: on("2026-11-20") };
  const empty = { quantity: 0, expiryDate: on("2026-11-10") };
  const expired = { quantity: 5, expiryDate: on("2026-10-01") };

  it("is the earliest to expire that is in date and holds stock", () => {
    expect(sellsFirst([later, empty, expired, sooner], NOW)).toBe(3);
  });

  it("still sells a batch on its expiry day", () => {
    expect(sellsFirst([sooner, { quantity: 5, expiryDate: on("2026-11-04") }], NOW)).toBe(1);
  });

  it("is none when nothing can be sold", () => {
    expect(sellsFirst([empty, expired, { quantity: 5 }], NOW)).toBe(-1);
    expect(sellsFirst([], NOW)).toBe(-1);
  });
});
