import { describe, expect, it } from "vitest";
import {
  buildFinancialYearOptions,
  buildGstCsv,
  formatAmount,
  gstCsvFilename,
} from "../../utils/gstReport";

const invoices = [
  {
    _id: "1",
    invoiceNumber: "AH-2026-0001",
    invoiceDate: "2026-04-10T00:00:00+05:30",
    customerName: "Sharma Medical",
    customerGstin: "07ABCDE1234F1Z5",
    registrationType: "gst",
    status: "paid",
    subtotal: "1000.00",
    cgst: "60.00",
    sgst: "60.00",
    gst: "120.00",
    total: "1120.00",
  },
  {
    _id: "2",
    invoiceNumber: "AH-2026-0002",
    invoiceDate: "2026-05-02T00:00:00+05:30",
    customerName: "Walk-in Customer",
    customerGstin: "",
    registrationType: "non-gst",
    status: "pending",
    subtotal: "500.00",
    cgst: "30.00",
    sgst: "30.00",
    gst: "60.00",
    total: "560.00",
  },
];

describe("the years on offer", () => {
  it("begins with the current one, by the date in India", () => {
    // Already 1 April in India.
    expect(buildFinancialYearOptions(new Date("2026-03-31T19:00:00Z"), 3)).toEqual([
      { value: 2026, label: "FY 2026-27" },
      { value: 2025, label: "FY 2025-26" },
      { value: 2024, label: "FY 2024-25" },
    ]);
  });
});

describe("formatAmount", () => {
  it("is exact and leaves out the rupee sign", () => {
    expect(formatAmount("1010080.7")).toBe("10,10,080.70");
    expect(formatAmount(undefined)).toBe("0.00");
  });
});

describe("CSV export", () => {
  it("emits numeric columns and B2B/B2C labels", () => {
    const { headers, rows } = buildGstCsv(invoices, () => "10-04-2026");
    expect(headers).toHaveLength(rows[0].length);
    expect(rows[0]).toEqual([
      "AH-2026-0001",
      "10-04-2026",
      "Sharma Medical",
      "07ABCDE1234F1Z5",
      "B2B",
      "paid",
      1000,
      60,
      60,
      120,
      1120,
    ]);
    expect(rows[1][4]).toBe("B2C");
  });

  it("derives a filesystem-safe filename from the period", () => {
    expect(gstCsvFilename({ label: "Q1 FY 2026-27 (Apr – Jun)" })).toBe(
      "gstr1-q1-fy-2026-27-apr-jun.csv",
    );
    expect(gstCsvFilename(undefined)).toBe("gstr1-gst-report.csv");
  });
});
