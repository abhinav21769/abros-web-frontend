// Pure helpers behind the Dashboard: what was sold each month, what stock
// expires when, what needs attention and who owes what. Nothing here is
// estimated; every figure is a sum over records the API returned.

import { daysUntil } from "./dashboardMetrics";
import { getCalendarParts } from "./dateUtils";
import { isBatchExpired } from "./invoiceStock";
import { stockLevel } from "./inventoryView";

export const NEAR_EXPIRY_DAYS = 180;
const MONTHS_AHEAD = 12;

/** The class that colours an expiry date: already past, close, or neither. */
export function expiryTone(expiryDate) {
  if (isBatchExpired({ expiryDate })) return "is-expired";
  const days = daysUntil(expiryDate);
  return days != null && days <= NEAR_EXPIRY_DAYS ? "is-near" : "is-fine";
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const sum = (list, value) => list.reduce((total, item) => total + (Number(value(item)) || 0), 0);

// "2026-12", in IST.
export function monthKey(value = new Date()) {
  const parts = getCalendarParts(value);
  return parts ? `${parts.year}-${parts.month}` : "";
}

export function addMonths(key, count) {
  const [year, month] = key.split("-").map(Number);
  const index = year * 12 + month - 1 + count;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export const monthName = (key) => MONTH_NAMES[Number(key.slice(5)) - 1];
export const monthTitle = (key) => `${monthName(key)} ${key.slice(0, 4)}`;
const monthShort = (key) => monthName(key).slice(0, 3);

// The year the current financial year (April to March) started in, in IST.
export function financialYearOf(now = new Date()) {
  const [year, month] = monthKey(now).split("-").map(Number);
  return month >= 4 ? year : year - 1;
}

export const financialYearLabel = (year) => `${year}-${String(year + 1).slice(-2)}`;

export const billParty = (bill) =>
  (bill.invoiceType === "purchase" ? bill.supplier : bill.customer?.name) || "Name not saved";

export const billPath = (bill) =>
  `/invoices/${bill._id}/preview${bill.invoiceType === "purchase" ? "?type=purchase" : ""}`;

// One bar per month of the financial year so far.
export function salesMonths(monthlyTotals, now = new Date()) {
  const start = `${financialYearOf(now)}-04`;
  const current = monthKey(now);
  const revenue = new Map((monthlyTotals || []).map((m) => [Number(m.monthNumber), m.revenue]));
  const months = [];

  for (let key = start; key <= current; key = addMonths(key, 1)) {
    months.push({
      id: key,
      kind: "sold",
      label: monthShort(key),
      title: monthTitle(key),
      value: Number(revenue.get(Number(key.slice(5)))) || 0,
      current: key === current,
    });
  }
  return months;
}

// Every batch that still holds stock, with its value at cost.
export function stockedBatches(medicines, now = new Date()) {
  return (medicines || []).flatMap((medicine) => {
    // Medicines saved before batches existed keep one batch's fields on themselves.
    const batches = medicine.batches?.length > 0 ? medicine.batches : [medicine];
    return batches
      .filter((batch) => Number(batch.quantity) > 0)
      .map((batch, index) => ({
        id: `${medicine._id}-${batch._id || index}`,
        medicineId: medicine._id,
        name: medicine.name,
        batchNumber: batch.batchNumber,
        expiryDate: batch.expiryDate,
        quantity: Number(batch.quantity),
        value: Number(batch.quantity) * (Number(batch.rate) || 0),
        days: daysUntil(batch.expiryDate, now),
        expired: isBatchExpired(batch, now),
      }));
  });
}

// What has already expired, then one bar per month for what will.
export function expiryMonths(batches, now = new Date()) {
  const expired = batches.filter((b) => b.expired).sort((a, b) => b.value - a.value);
  const live = batches
    .filter((b) => !b.expired && b.days != null)
    .sort((a, b) => a.days - b.days);
  const current = monthKey(now);
  // The rest of this month gets a bar only when something expires in it.
  const first = live.some((b) => monthKey(b.expiryDate) === current) ? 0 : 1;
  const ahead = [];

  for (let i = first; i <= MONTHS_AHEAD; i += 1) {
    const key = addMonths(current, i);
    const list = live.filter((b) => monthKey(b.expiryDate) === key);
    ahead.push({
      id: key,
      kind: "expires",
      label: monthShort(key),
      title: monthTitle(key),
      value: sum(list, (b) => b.value),
      near: sum(
        list.filter((b) => b.days <= NEAR_EXPIRY_DAYS),
        (b) => b.value,
      ),
      batches: list,
    });
  }

  return {
    expired: {
      id: "all",
      kind: "expired",
      label: "Today",
      title: "Already expired",
      value: sum(expired, (b) => b.value),
      batches: expired,
    },
    ahead,
  };
}

// Things to act on, most urgent kind first. `kind` is what the page filters by.
export function attentionItems(medicines, batches) {
  const batchRow = (kind) => (b) => ({
    id: `${kind}-${b.id}`,
    kind,
    medicineId: b.medicineId,
    name: b.name,
    batchNumber: b.batchNumber,
    quantity: b.quantity,
    expiryDate: b.expiryDate,
    value: b.value,
  });
  const quantity = (medicine) =>
    medicine.batches?.length > 0
      ? sum(medicine.batches, (b) => b.quantity)
      : Number(medicine.quantity) || 0;
  const medicineRow = (kind) => (m) => ({
    id: `${kind}-${m._id}`,
    kind,
    medicineId: m._id,
    name: m.name,
    manufacturer: m.manufacturer,
    quantity: quantity(m),
  });
  const atLevel = (level) => (medicines || []).filter((m) => stockLevel(quantity(m)) === level);

  return [
    ...batches
      .filter((b) => b.expired)
      .sort((a, b) => b.value - a.value)
      .map(batchRow("expired")),
    ...batches
      .filter((b) => !b.expired && b.days != null && b.days <= NEAR_EXPIRY_DAYS)
      .sort((a, b) => a.days - b.days)
      .map(batchRow("expiring")),
    ...atLevel("out").map(medicineRow("out")),
    ...atLevel("low")
      .map(medicineRow("low"))
      .sort((a, b) => a.quantity - b.quantity),
  ];
}

// Unpaid bills grouped by who has to pay them, largest amount first.
export function groupUnpaid(bills) {
  const groups = new Map();
  [...(bills || [])]
    .sort((a, b) => new Date(a.invoiceDate) - new Date(b.invoiceDate))
    .forEach((bill) => {
      const name = billParty(bill);
      const customerId = bill.customer?._id || "";
      // A bill outlives its customer: it keeps their name, but has no id to open.
      const id = customerId || name;
      const group = groups.get(id) || { id, customerId, name, bills: [], total: 0 };
      group.bills.push(bill);
      group.total += Number(bill.total) || 0;
      groups.set(id, group);
    });
  return [...groups.values()].sort((a, b) => b.total - a.total);
}

export function buildDashboard({
  stats,
  monthlyTotals,
  medicines,
  unpaidSales,
  unpaidPurchases,
  latest,
  now = new Date(),
}) {
  const months = salesMonths(monthlyTotals, now);
  const batches = stockedBatches(medicines, now);
  const { expired, ahead } = expiryMonths(batches, now);
  const sales = stats?.invoices?.sales?.stats || {};

  return {
    months,
    expired,
    ahead,
    sold: sum(months, (m) => m.value),
    expiring: sum(ahead, (m) => m.value),
    attention: attentionItems(medicines, batches),
    latest: latest || [],
    owed: sum(unpaidSales || [], (b) => b.total),
    owedBills: (unpaidSales || []).length,
    // Paid and unpaid sales together, with GST.
    billed: (Number(sales.totalRevenue) || 0) + (Number(sales.pendingAmount) || 0),
    owes: groupUnpaid(unpaidSales),
    toPay: sum(unpaidPurchases || [], (b) => b.total),
    toPayBills: [...(unpaidPurchases || [])].sort((a, b) => b.total - a.total),
  };
}
