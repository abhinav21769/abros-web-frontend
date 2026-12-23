import { describe, expect, it } from "vitest";
import { gstCsvFilename } from "../../utils/gstReport";
import { salesYear } from "../../utils/salesList";
import {
  currentQuarter,
  describeNumbers,
  describeTaxBills,
  groupBills,
  matchesTaxBill,
  periodLabel,
  roundOffOf,
  sumBills,
  taxByRate,
  taxSorts,
} from "../../utils/taxReturn";

const now = new Date("2026-12-23T10:00:00+05:30");
const year = salesYear(2026, now);
const quarter = (index) => ({ title: "", months: [0, 1, 2].map((i) => index * 3 + i) });

const bill = (number, invoiceDate, rest = {}) => ({
  _id: number,
  invoiceNumber: number,
  invoiceDate,
  customerName: "City Care",
  customerGstin: "",
  registrationType: "non-gst",
  status: "paid",
  subtotal: "100.10",
  cgst: "2.50",
  sgst: "2.50",
  gst: "5.00",
  total: "105.00",
  ...rest,
});
const describeAll = (bills) => describeTaxBills({ invoices: bills }, year);
const numbered = (...numbers) => numbers.map((invoiceNumber) => ({ invoiceNumber }));

describe("describeTaxBills", () => {
  it("reads the figures as numbers and finds the month in India", () => {
    const [first, second] = describeAll([
      bill("A1", "2026-04-30T18:29:00Z", { registrationType: "gst", customerGstin: "06AAAAA1000A1Z0" }),
      bill("A2", "2026-04-30T18:31:00Z", { status: "pending" }),
    ]);
    expect(first).toMatchObject({ id: "A1", month: 0, subtotal: 100.1, gst: 5, total: 105 });
    expect(first.is).toEqual({ registered: true, unregistered: false, unpaid: false });
    expect(second.month).toBe(1);
    expect(second.is).toEqual({ registered: false, unregistered: true, unpaid: true });
  });
});

describe("the sums", () => {
  it("adds up to the paisa", () => {
    const bills = describeAll(
      Array.from({ length: 30 }, (_, i) => bill(`A${i}`, "2026-05-01", { subtotal: "0.10", gst: "0.20" })),
    );
    expect(sumBills(bills)).toEqual({ count: 30, subtotal: 3, cgst: 75, sgst: 75, gst: 6, total: 3150 });
    expect(sumBills([])).toEqual({ count: 0, subtotal: 0, cgst: 0, sgst: 0, gst: 0, total: 0 });
  });

  it("works out what rounding added", () => {
    const [down, none] = describeAll([
      bill("A1", "2026-05-01"),
      bill("A2", "2026-05-01", { subtotal: "100.10", gst: "4.90" }),
    ]);
    expect(roundOffOf(down)).toBe(-0.1);
    // Not minus zero, which would be written as -₹0.00.
    expect(Object.is(roundOffOf(none), 0)).toBe(true);
  });

  it("groups in the order the bills come in", () => {
    const groups = groupBills([{ of: "b", n: 1 }, { of: "a", n: 2 }, { of: "b", n: 3 }], ({ of }) => of);
    expect([...groups]).toEqual([
      ["b", [{ of: "b", n: 1 }, { of: "b", n: 3 }]],
      ["a", [{ of: "a", n: 2 }]],
    ]);
  });
});

describe("the period", () => {
  it("starts as the quarter that is running, and as the whole of a past year", () => {
    expect(currentQuarter(year)).toEqual({ title: "Oct to Dec 2026", months: [6, 7, 8] });
    expect(currentQuarter(salesYear(2025, now))).toBeNull();
  });

  it("names the CSV as the server names the period", () => {
    const file = (picked) => gstCsvFilename({ label: periodLabel(year, picked) });
    expect(periodLabel(year, quarter(2))).toBe("Q3 (Oct – Dec), FY 2026-27");
    expect(file(quarter(2))).toBe("gstr1-q3-oct-dec-fy-2026-27.csv");
    expect(file({ months: [9] })).toBe("gstr1-january-fy-2026-27.csv");
    expect(file(null)).toBe("gstr1-full-year-fy-2026-27.csv");
  });
});

describe("the bill numbers", () => {
  it("names what is missing between the first and the last", () => {
    expect(describeNumbers(numbered("AH-2026-0012", "AH-2026-0009", "AH-2026-0010"))).toEqual({
      series: [{ from: "AH-2026-0009", to: "AH-2026-0012" }],
      missing: ["AH-2026-0011"],
      gaps: 1,
    });
  });

  it("does not miss a number that is dated in another month", () => {
    const ofYear = numbered("AH-2026-0001", "AH-2026-0002", "AH-2026-0004", "AH-2026-0006");
    expect(describeNumbers(numbered("AH-2026-0001", "AH-2026-0004"), ofYear)).toEqual({
      series: [{ from: "AH-2026-0001", to: "AH-2026-0004" }],
      missing: ["AH-2026-0003"],
      gaps: 1,
    });
  });

  it("keeps every series apart, as each calendar year starts again", () => {
    const { series, gaps } = describeNumbers(numbered("AH-2027-0001", "AH-2026-0477", "SPECIAL"));
    expect(series).toEqual([
      { from: "AH-2026-0477", to: "AH-2026-0477" },
      { from: "AH-2027-0001", to: "AH-2027-0001" },
      { from: "SPECIAL", to: "SPECIAL" },
    ]);
    expect(gaps).toBe(0);
  });

  it("only counts a wide gap, however wide", () => {
    const { missing, gaps } = describeNumbers(numbered("AH-1", "AH-9000000001"));
    expect(gaps).toBe(8999999999);
    expect(missing).toEqual(["AH-0000000002", "AH-0000000003", "AH-0000000004", "AH-0000000005"]);
  });

  it("has nothing to say without bills", () => {
    expect(describeNumbers([], numbered("AH-1"))).toEqual({ series: [], missing: [], gaps: 0 });
  });
});

describe("finding and sorting", () => {
  it("finds a bill by its number, customer or GSTIN", () => {
    const row = { invoiceNumber: "AH-2026-0009", customerName: "City Care", customerGstin: "06AAAAA1000A1Z0" };
    expect(["0009", " city ", "aaaaa1000", ""].every((text) => matchesTaxBill(row, text))).toBe(true);
    expect(matchesTaxBill(row, "apollo")).toBe(false);
  });

  it("puts the bills of one day in the order of their numbers", () => {
    const rows = ["AH-9", "AH-11", "AH-10"].map((invoiceNumber) => ({ invoiceNumber, invoiceDate: "2026-05-01" }));
    const sorted = (id) =>
      [...rows].sort(taxSorts.find((sort) => sort.id === id).compare).map((row) => row.invoiceNumber);
    expect(sorted("newest")).toEqual(["AH-11", "AH-10", "AH-9"]);
    expect(sorted("oldest")).toEqual(["AH-9", "AH-10", "AH-11"]);
  });

  it("keeps two customers with one name apart", () => {
    const rows = [
      ["City", "07", "2026-05-03"],
      ["City", "06", "2026-05-02"],
      ["Apollo", "", "2026-05-01"],
      ["City", "07", "2026-05-01"],
      ["City", "06", "2026-05-04"],
    ].map(([customerName, customerGstin, invoiceDate]) => ({ customerName, customerGstin, invoiceDate }));
    const { compare } = taxSorts.find(({ id }) => id === "customer");
    expect(rows.sort(compare).map((row) => `${row.customerName}${row.customerGstin} ${row.invoiceDate.slice(8)}`)).toEqual([
      "Apollo 01",
      "City06 04",
      "City06 02",
      "City07 03",
      "City07 01",
    ]);
  });
});

describe("taxByRate", () => {
  it("taxes line by line and rounds each half, as the bill does", () => {
    const rates = taxByRate([
      { medicineName: "CEFIXIME", hsn: "300490", gstRate: 12, amount: 503.64 },
      { medicineName: "IBUPROFEN", gstRate: 5, amount: 367.86 },
      { medicineName: "RABEPRAZOLE", gstRate: 5, amount: 3673.68 },
      { medicineName: "INSULIN", gstRate: 0, quantity: 2, rate: 50, discount: 10 },
    ]);
    expect(rates.map(({ rate, subtotal, gst }) => [rate, subtotal, gst])).toEqual([
      [0, 90, 0],
      [5, 4041.54, 202.08],
      [12, 503.64, 60.44],
    ]);
    expect(rates[1].lines).toEqual([
      { name: "IBUPROFEN", hsn: undefined, subtotal: 367.86, gst: 18.4 },
      { name: "RABEPRAZOLE", hsn: undefined, subtotal: 3673.68, gst: 183.68 },
    ]);
  });
});
