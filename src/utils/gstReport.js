// Money as the whole app writes it, and the CSV of the GST returns page. Kept free
// of React so they can be unit-tested.

import { financialYearLabel, financialYearOf } from "./dashboardData";

export function buildFinancialYearOptions(date = new Date(), count = 6) {
  const current = financialYearOf(date);
  return Array.from({ length: count }, (_, index) => {
    const year = current - index;
    return { value: year, label: `FY ${financialYearLabel(year)}` };
  });
}

// Building a formatter is slow, and long lists show hundreds of amounts.
const rupees = (digits, sign) =>
  new Intl.NumberFormat("en-IN", {
    ...(sign && { style: "currency", currency: "INR" }),
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
const wholeRupees = rupees(0, true);
const exactRupees = rupees(2, true);
const exactAmount = rupees(2, false);

export function formatCurrency(value) {
  return wholeRupees.format(Number(value) || 0);
}

export function formatCurrencyExact(value) {
  return exactRupees.format(Number(value) || 0);
}

/** Exact as well, for a column that says once that it is in rupees. */
export function formatAmount(value) {
  return exactAmount.format(Number(value) || 0);
}

export function buildGstCsv(invoices, formatDate) {
  const headers = [
    "Invoice #",
    "Date",
    "Customer",
    "GSTIN",
    "Type",
    "Status",
    "Taxable Value",
    "CGST",
    "SGST",
    "Total GST",
    "Invoice Total",
  ];

  const rows = invoices.map((invoice) => [
    invoice.invoiceNumber,
    formatDate(invoice.invoiceDate),
    invoice.customerName,
    invoice.customerGstin || "",
    invoice.registrationType === "gst" ? "B2B" : "B2C",
    invoice.status || "",
    Number(invoice.subtotal) || 0,
    Number(invoice.cgst) || 0,
    Number(invoice.sgst) || 0,
    Number(invoice.gst) || 0,
    Number(invoice.total) || 0,
  ]);

  return { headers, rows };
}

export function gstCsvFilename(period) {
  const slug = String(period?.label || "gst-report")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `gstr1-${slug}.csv`;
}
