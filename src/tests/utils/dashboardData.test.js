import { describe, expect, it } from "vitest";
import {
  attentionItems,
  billPath,
  buildDashboard,
  expiryMonths,
  financialYearOf,
  groupUnpaid,
  salesMonths,
  stockedBatches,
} from "../../utils/dashboardData";

// 12:00 IST on 23 Dec 2026
const NOW = new Date("2026-12-23T06:30:00Z");
const on = (day) => `${day}T00:00:00+05:30`;

const batch = (batchNumber, expiryDate, quantity, rate = 10) => ({
  _id: batchNumber,
  batchNumber,
  expiryDate: on(expiryDate),
  quantity,
  rate,
});

const medicines = [
  {
    _id: "m1",
    name: "Pantoprazole",
    manufacturer: "Sample Labs",
    batches: [
      batch("OLD", "2026-12-22", 100),
      batch("LAST-DAY", "2026-12-23", 50),
      batch("SOON", "2027-02-10", 200),
      batch("EMPTY", "2027-02-10", 0),
    ],
  },
  { _id: "m2", name: "Gel", manufacturer: "Sample Labs", batches: [batch("G", "2027-05-01", 0)] },
  { _id: "m3", name: "Drops", batches: [batch("D", "2027-10-05", 199, 2)] },
  // Saved before batches existed.
  { _id: "m4", name: "Legacy", batchNumber: "L1", expiryDate: on("2027-10-20"), quantity: 300, rate: 1 },
];

describe("financialYearOf", () => {
  it("turns over on 1 April, Indian time", () => {
    expect(financialYearOf(new Date("2027-03-31T18:00:00Z"))).toBe(2026); // 23:30 IST, 31 March
    expect(financialYearOf(new Date("2027-03-31T19:00:00Z"))).toBe(2027); // 00:30 IST, 1 April
  });
});

describe("salesMonths", () => {
  const totals = [
    { monthNumber: 4, revenue: 100 },
    { monthNumber: 12, revenue: 50.5 },
    { monthNumber: 1, revenue: 0 },
  ];

  it("runs from April to the current month and fills gaps with zero", () => {
    const months = salesMonths(totals, NOW);
    expect(months).toHaveLength(9);
    expect(months[0]).toMatchObject({ id: "2026-04", title: "April 2026", value: 100 });
    expect(months[1].value).toBe(0);
    expect(months.at(-1)).toMatchObject({ id: "2026-12", value: 50.5, current: true });
  });

  it("carries on into the next calendar year", () => {
    const months = salesMonths(totals, new Date("2027-02-10T06:30:00Z"));
    expect(months.at(-1).id).toBe("2027-02");
    expect(months).toHaveLength(11);
  });

  it("shows a single month in April", () => {
    expect(salesMonths([], new Date("2027-04-02T06:30:00Z")).map((m) => m.id)).toEqual(["2027-04"]);
  });
});

describe("expiryMonths", () => {
  const { expired, ahead } = expiryMonths(stockedBatches(medicines, NOW), NOW);

  it("counts a batch as expired only after its expiry day", () => {
    expect(expired.batches.map((b) => b.batchNumber)).toEqual(["OLD"]);
    expect(expired.value).toBe(1000);
  });

  it("includes the current month only when something still expires in it", () => {
    expect(ahead[0]).toMatchObject({ id: "2026-12", value: 500 });
    const later = medicines.map((m) => ({
      ...m,
      batches: m.batches?.filter((b) => b.batchNumber !== "LAST-DAY"),
    }));
    expect(expiryMonths(stockedBatches(later, NOW), NOW).ahead[0].id).toBe("2027-01");
  });

  it("values stock at cost, skips empty batches and splits off the next 180 days", () => {
    const february = ahead.find((m) => m.id === "2027-02");
    expect(february.batches).toHaveLength(1);
    expect(february).toMatchObject({ value: 2000, near: 2000 });
    // Two medicines, one without a batches list.
    expect(ahead.find((m) => m.id === "2027-10")).toMatchObject({ value: 398 + 300, near: 0 });
    expect(ahead.at(-1).id).toBe("2027-12");
  });
});

describe("attentionItems", () => {
  it("lists expired, expiring, empty and low stock in that order", () => {
    const items = attentionItems(medicines, stockedBatches(medicines, NOW));
    expect(items.map((i) => [i.kind, i.name, i.batchNumber])).toEqual([
      ["expired", "Pantoprazole", "OLD"],
      ["expiring", "Pantoprazole", "LAST-DAY"],
      ["expiring", "Pantoprazole", "SOON"],
      ["out", "Gel", undefined],
      ["low", "Drops", undefined],
    ]);
  });
});

describe("groupUnpaid", () => {
  const bill = (_id, customer, total, invoiceDate) => ({
    _id,
    invoiceType: "sale",
    customer,
    total,
    invoiceDate: on(invoiceDate),
  });

  it("puts the largest debt first and each customer's oldest bill first", () => {
    const groups = groupUnpaid([
      bill("b1", { _id: "c1", name: "City" }, 100, "2026-11-05"),
      bill("b2", { _id: "c2", name: "Metro" }, 900, "2026-10-01"),
      bill("b3", { _id: "c1", name: "City" }, 50, "2026-06-02"),
    ]);
    expect(groups.map((g) => [g.name, g.total])).toEqual([
      ["Metro", 900],
      ["City", 150],
    ]);
    expect(groups[1].bills.map((b) => b._id)).toEqual(["b3", "b1"]);
  });

  it("keeps bills of a deleted customer under the name saved on them", () => {
    const [group] = groupUnpaid([
      bill("b1", { name: "Closed Shop" }, 10, "2026-11-05"),
      bill("b2", { name: "Closed Shop" }, 20, "2026-11-06"),
    ]);
    expect(group).toMatchObject({ id: "Closed Shop", customerId: "", total: 30 });
  });
});

describe("billPath", () => {
  it("opens purchases on the purchase list", () => {
    expect(billPath({ _id: "x", invoiceType: "sale" })).toBe("/invoices/x/preview");
    expect(billPath({ _id: "x", invoiceType: "purchase" })).toBe("/invoices/x/preview?type=purchase");
  });
});

describe("buildDashboard", () => {
  it("is all zero, not broken, for an empty company", () => {
    const data = buildDashboard({ medicines: [], unpaidSales: [], unpaidPurchases: [], now: NOW });
    expect(data).toMatchObject({ sold: 0, expiring: 0, owed: 0, billed: 0, toPay: 0 });
    expect(data.attention).toEqual([]);
  });

  it("adds paid and unpaid sales for the billed total", () => {
    const stats = { invoices: { sales: { stats: { totalRevenue: "511184.00", pendingAmount: "305142.00" } } } };
    expect(buildDashboard({ stats, now: NOW }).billed).toBe(816326);
  });
});
