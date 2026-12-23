// Pure helpers behind the bills list: how long money has been waiting, which
// month a bill belongs to, and who owes what else.

import { billParty, monthKey, monthTitle } from "./dashboardData";
import { daysUntil } from "./dashboardMetrics";

export const AGE_BANDS = [
  { id: "30", label: "Up to 30 days", max: 30 },
  { id: "60", label: "31 to 60 days", max: 60 },
  { id: "90", label: "61 to 90 days", max: 90 },
  { id: "over", label: "Over 90 days", max: Infinity },
];

export const plural = (n, one, many = `${one}s`) =>
  `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

export const sumTotals = (bills) =>
  bills.reduce((total, bill) => total + (Number(bill.total) || 0), 0);

/** Whole days since the bill's date, in IST. Bills carry no due date. */
export const billAge = (bill, now) => Math.max(0, -(daysUntil(bill.invoiceDate, now) ?? 0));

export const ageBand = (age) => AGE_BANDS.find((band) => age <= band.max).id;

export const ageBandOf = (bill, now) => ageBand(billAge(bill, now));

/** The unpaid bills added up by age. `share` is out of the largest band. */
export function sumByAge(unpaid, now) {
  const bands = AGE_BANDS.map((band) => {
    const bills = unpaid.filter((bill) => ageBandOf(bill, now) === band.id);
    return { ...band, count: bills.length, amount: sumTotals(bills) };
  });
  const most = Math.max(...bands.map((band) => band.amount));
  return bands.map((band) => ({ ...band, share: most > 0 ? band.amount / most : 0 }));
}

const byDate = (a, b) => new Date(a.invoiceDate) - new Date(b.invoiceDate);

export const oldestFirst = (bills) =>
  [...bills].sort((a, b) => byDate(a, b) || new Date(a.createdAt) - new Date(b.createdAt));

/**
 * One page of bills under a heading per month, newest first. The server pages
 * through bills in the order they were entered: many share a bill date, and
 * paging by that date alone repeats some bills and skips others. A bill entered
 * late is therefore on the page it was entered on, under its own month.
 */
export function groupByMonth(bills, { oldest = false } = {}) {
  const sorted = oldest ? oldestFirst(bills) : [...bills].sort((a, b) => byDate(b, a));
  const months = [];
  sorted.forEach((bill) => {
    const key = monthKey(bill.invoiceDate ?? null);
    if (months.at(-1)?.key !== key) {
      months.push({ key, title: key ? monthTitle(key) : "No date", bills: [] });
    }
    months.at(-1).bills.push(bill);
  });
  return months;
}

/** The same fields the server searches, for the unpaid bills already loaded. */
export function matchesBill(bill, { search = "", paymentType = "" } = {}) {
  if (paymentType && (bill.paymentType || "credit") !== paymentType) return false;
  const text = search.trim().toLowerCase();
  if (!text) return true;
  return [
    bill.invoiceNumber,
    bill.customer?.name,
    bill.customer?.contact,
    bill.supplier,
    bill.supplierContact,
  ].some((value) => String(value || "").toLowerCase().includes(text));
}

const partyKey = (bill) => bill.customer?._id || billParty(bill);

export const otherUnpaid = (bill, unpaid) =>
  unpaid.filter((other) => other._id !== bill._id && partyKey(other) === partyKey(bill));
