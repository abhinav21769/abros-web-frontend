import { describe, expect, it } from "vitest";
import {
  billedByMonth,
  buysMost,
  CUSTOMER_SORTS,
  daysAgo,
  describeCustomers,
  matchesCustomer,
  yearLine,
} from "../../utils/customerList";

const NOW = new Date("2026-12-23T12:00:00+05:30");
const day = (days) => new Date(NOW.getTime() + days * 86400000).toISOString();

const customers = [
  { _id: "a", name: "Apollo", address: "12 MG Road", contact: "9800000010", gstin: "06AAAAA0000A1Z5", dlNo: "20B-1, 21B-2" },
  { _id: "b", name: "Balaji", address: "4 Station Road", dlNo: "" },
  { _id: "c", name: "Care", address: "9 Sample Bazaar", dlNo: "20B-9" },
];
let next = 0;
const bill = (customer, days, total, extra = {}) => ({
  _id: `bill${(next += 1)}`,
  customer: customer && { _id: customer },
  invoiceDate: day(days),
  createdAt: day(days),
  status: "paid",
  total,
  items: [],
  ...extra,
});
const describeAll = (bills) => describeCustomers(customers, bills, NOW);
const sorted = (rows, id) =>
  [...rows].sort(CUSTOMER_SORTS.find((sort) => sort.id === id).compare).map((row) => row.id);

describe("yearLine", () => {
  it("runs from the first day of the month eleven months ago to the end of this one", () => {
    const line = yearLine(NOW);
    expect(line.months.map((month) => month.key)).toEqual([
      "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06",
      "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12",
    ]);
    expect(line.from).toBe(-356);
    expect(line.at(line.from)).toBe(0);
    expect(line.at(0)).toBeCloseTo((356 / 365) * 100);
    expect(line.months.reduce((total, month) => total + month.width, 0)).toBeCloseTo(100);
    expect(line.at(-900)).toBe(0);
    expect(line.at(40)).toBe(100);
  });

  it("goes by the day in India, not by the computer's clock", () => {
    // Still 31 December in UTC.
    const line = yearLine(new Date("2026-12-31T20:00:00Z"));
    expect(line.months.at(-1).key).toBe("2027-01");
    expect(line.at(0)).toBeCloseTo(line.months.at(-1).at);
  });

  it("labels every third month, and leaves room for the quiet days", () => {
    expect(yearLine(NOW).labels.map(({ text, isClose }) => [text, isClose])).toEqual([
      ["2026", false],
      ["Apr", false],
      ["Jul", false],
      ["Oct", true],
    ]);
    const november = yearLine(new Date("2026-11-10T12:00:00+05:30"));
    expect(november.labels.map(({ text }) => text)).toEqual(["2026", "Apr", "Jul"]);
  });
});

describe("describeCustomers", () => {
  it("adds up what was billed in the year and everything still unpaid", () => {
    const { rows } = describeAll([
      bill("a", -10, 100),
      bill("a", -400, 900),
      bill("a", -500, 50, { status: "pending" }),
      bill("a", -3, 70, { status: "pending" }),
      bill("a", -2, 5000, { status: "cancelled" }),
      // The customer of this one was deleted.
      bill(null, -2, 5000),
    ]);
    const apollo = rows[0];
    expect(apollo.billed).toBe(170);
    expect(apollo.owed).toBe(120);
    expect(apollo.last).toBe(3);
    expect(apollo.bills).toHaveLength(4);
    expect(apollo.unpaid.map((item) => [item.age, item.band])).toEqual([[500, "over"], [3, "30"]]);
    expect(apollo.is).toEqual({ owing: true, quiet: false, unlicensed: false });
  });

  it("calls a customer quiet after sixty days without a bill, or with none at all", () => {
    const quiet = (days) => describeAll([bill("a", -days, 10)]).rows[0].is.quiet;
    expect(quiet(60)).toBe(false);
    expect(quiet(61)).toBe(true);
    const { rows } = describeAll([]);
    expect(rows[1]).toMatchObject({ last: null, is: { quiet: true, owing: false, unlicensed: true } });
  });

  it("claims nothing about bills that have not loaded", () => {
    const { rows } = describeAll(undefined);
    expect(rows[0]).toMatchObject({ known: false, bills: [], is: { owing: false, quiet: false } });
    expect(rows[1].is.unlicensed).toBe(true);
    expect(describeCustomers(undefined, undefined, NOW).rows).toEqual([]);
  });

  it("does not let one huge bill flatten the others", () => {
    const bills = Array.from({ length: 50 }, () => bill("a", -5, 100));
    expect(describeAll([...bills, bill("a", -5, 90000)]).fullBar).toBe(100);
    expect(describeAll([]).fullBar).toBe(1);
  });
});

describe("billedByMonth", () => {
  it("splits each month into paid and unpaid, the longest unpaid first", () => {
    const { rows, line } = describeAll([
      bill("a", -5, 100),
      bill("b", -5, 40, { status: "pending" }),
      bill("a", -100, 60, { status: "pending" }),
      bill("a", -85, 30, { status: "pending" }),
      bill("a", -84, 5),
    ]);
    const months = billedByMonth(rows, line);
    expect(months.at(-1)).toMatchObject({ total: 140, paid: 100, unpaid: [{ id: "30", amount: 40 }] });
    expect(months.find((month) => month.key === "2026-09")).toMatchObject({
      total: 95,
      paid: 5,
      unpaid: [
        { id: "over", amount: 60 },
        { id: "90", amount: 30 },
      ],
    });
    expect(months.reduce((total, month) => total + month.total, 0)).toBe(235);
  });

  it("puts the first of a month in that month", () => {
    const { rows, line } = describeAll([
      { ...bill("a", 0, 10), invoiceDate: "2026-12-01T00:00:00+05:30" },
      { ...bill("a", 0, 7), invoiceDate: "2026-01-01T00:00:00+05:30" },
    ]);
    const months = billedByMonth(rows, line);
    expect(months.at(-1).total).toBe(10);
    expect(months[0].total).toBe(7);
  });
});

describe("buysMost", () => {
  const line = (medicine, quantity, rate, extra) => ({ medicine, medicineName: `Name ${medicine}`, quantity, rate, discount: 0, ...extra });

  it("counts units and bills, and keeps the newest price", () => {
    const { rows } = describeAll([
      bill("a", -50, 1, { items: [line("m1", 10, 8), line("m2", 90, 5)] }),
      bill("a", -5, 1, {
        // Two batches of one medicine are still one bill.
        items: [line("m1", 30, 9, { discount: 5, free: 100 }), line("m1", 80, 9.5)],
      }),
    ]);
    expect(buysMost(rows[0].bills)).toEqual([
      { id: "m1", name: "Name m1", units: 120, bills: 2, rate: 9, discount: 5 },
      { id: "m2", name: "Name m2", units: 90, bills: 1, rate: 5, discount: 0 },
    ]);
  });

  it("stops at five", () => {
    const items = Array.from({ length: 8 }, (_, i) => line(`m${i}`, i + 1, 1));
    expect(buysMost([{ _id: "x", items }]).map((item) => item.units)).toEqual([8, 7, 6, 5, 4]);
  });
});

describe("finding and sorting", () => {
  const { rows } = describeAll([
    bill("a", -10, 100, { status: "pending" }),
    bill("b", -90, 900),
    bill("b", -95, 40, { status: "pending" }),
  ]);

  it("searches the name, address, phone, GSTIN and licences, word by word", () => {
    const found = (search) => rows.filter((row) => matchesCustomer(row, search)).map((row) => row.id);
    expect(found("")).toEqual(["a", "b", "c"]);
    expect(found("road")).toEqual(["a", "b"]);
    expect(found("road apollo")).toEqual(["a"]);
    expect(found("98000 mg")).toEqual(["a"]);
    expect(found("06aaaaa")).toEqual(["a"]);
    expect(found("21b-2")).toEqual(["a"]);
    expect(found("undefined")).toEqual([]);
  });

  it("sorts by name, debt, sales and silence", () => {
    expect(sorted(rows, "name")).toEqual(["a", "b", "c"]);
    expect(sorted(rows, "owes")).toEqual(["a", "b", "c"]);
    expect(sorted(rows, "buys")).toEqual(["b", "a", "c"]);
    expect(sorted(rows, "quiet")).toEqual(["c", "b", "a"]);
  });

  it("says how long ago", () => {
    expect([0, 1, 78].map(daysAgo)).toEqual(["Today", "1 day ago", "78 days ago"]);
  });
});
