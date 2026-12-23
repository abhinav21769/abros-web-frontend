// Pure helpers behind the Customer services page: what was given to customers
// outside of a bill, by month, by year and by customer.

import {
  addMonths,
  financialYearLabel,
  financialYearOf,
  monthKey,
  monthTitle,
} from "./dashboardData";
import { daysUntil } from "./dashboardMetrics";
import { formatCurrency, formatCurrencyExact } from "./gstReport";
import { shortMonth } from "./salesList";

const YEARS_SHOWN = 3;

/** Names are typed by hand, so two that only differ in spaces or capitals are one customer. */
export const nameKey = (name) => String(name ?? "").trim().replace(/\s+/g, " ").toLowerCase();

export const sumGiven = (rows) =>
  Math.round(rows.reduce((sum, row) => sum + row.amount, 0) * 100) / 100;

/** The paise are only written when there are any. */
export const formatGiven = (value) =>
  Number.isInteger(value) ? formatCurrency(value) : formatCurrencyExact(value);

const newest = (a, b) =>
  new Date(b.date) - new Date(a.date) || new Date(b.createdAt) - new Date(a.createdAt);

/** One row per entry, the newest first. */
export const describeGiven = (entries = []) =>
  entries
    .map((entry) => ({
      ...entry,
      id: entry._id,
      amount: Number(entry.amount) || 0,
      remarks: entry.remarks || "",
      month: monthKey(entry.date),
      customer: nameKey(entry.customerName),
    }))
    .sort(newest);

/** The rows under what `keyOf` says of them, in the order they come in. */
export function groupRows(rows, keyOf) {
  const groups = new Map();
  rows.forEach((row) => {
    const key = keyOf(row);
    if (groups.has(key)) groups.get(key).push(row);
    else groups.set(key, [row]);
  });
  return groups;
}

/**
 * The rows of the picked months, or all of them. Each knows what its customer was
 * given in that time, as the list by customer begins with who was given most.
 */
export function givenIn(rows, picked) {
  const inPeriod = picked ? rows.filter((row) => picked.months.includes(row.month)) : rows;
  const sums = new Map(
    [...groupRows(inPeriod, (row) => row.customer)].map(([customer, own]) => [customer, sumGiven(own)]),
  );
  return inPeriod.map((row) => ({ ...row, given: sums.get(row.customer) }));
}

/**
 * The financial years with entries, and the one that is running, the newest first.
 * Under each other they let a festival be compared with the last one. `every`
 * decides which years there are, and only `rows` are added up.
 */
export function givenYears(every, rows, now = new Date()) {
  const years = new Set([financialYearOf(now), ...every.map((row) => financialYearOf(row.date))]);
  const byMonth = groupRows(rows, (row) => row.month);
  return [...years]
    .sort((a, b) => b - a)
    .slice(0, YEARS_SHOWN)
    .map((fy) => {
      const months = Array.from({ length: 12 }, (_, index) => {
        const key = addMonths(`${fy}-04`, index);
        const own = byMonth.get(key) || [];
        return {
          key,
          short: shortMonth(key),
          title: monthTitle(key),
          count: own.length,
          amount: sumGiven(own),
        };
      });
      return {
        fy,
        label: financialYearLabel(fy),
        title: `FY ${financialYearLabel(fy)}`,
        months,
        count: months.reduce((sum, month) => sum + month.count, 0),
        amount: sumGiven(months),
      };
    });
}

/** What was given in the months that `line`, of the customer's bills, begins with. */
export const givenSince = (rows, line, now = new Date()) =>
  sumGiven(rows.filter((row) => daysUntil(row.date, now) >= line.from));

/** Every word has to be found in the name or the remarks. */
export function matchesGiven(row, search) {
  const text = `${row.customerName} ${row.remarks}`.toLowerCase();
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

export const GIVEN_SORTS = [
  { id: "newest", label: "Newest first", compare: newest },
  { id: "oldest", label: "Oldest first", compare: (a, b) => newest(b, a) },
  {
    id: "customer",
    label: "By customer",
    compare: (a, b) =>
      b.given - a.given || a.customer.localeCompare(b.customer, "en") || newest(a, b),
  },
];

/** When a password that the server says is good for "30m" runs out; null if it does not say. */
export function runsOutAt(expiresIn, now = Date.now()) {
  const minutes = /^(\d+)m$/.exec(expiresIn)?.[1];
  return minutes ? now + Number(minutes) * 60_000 : null;
}
