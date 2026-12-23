// Pure helpers behind the Customers page: what each customer was billed over the
// last twelve months, what they owe, and how the list is filtered and sorted.

import { AGE_BANDS, ageBand, plural, sumTotals } from "./billList";
import { addMonths, monthKey, monthName } from "./dashboardData";
import { daysUntil } from "./dashboardMetrics";
import { parseDlNumbers } from "./dlNumbers";

/** After this many days without a bill a customer counts as quiet. */
export const QUIET_DAYS = 60;

/**
 * The line all bills share: this month and the eleven before it. `at` places a
 * number of days from today on it, in percent; days in the past are negative.
 */
export function yearLine(now = new Date()) {
  const first = addMonths(monthKey(now), -11);
  const startOf = (key) => daysUntil(`${key}-01T00:00:00+05:30`, now);
  const from = startOf(first);
  const length = startOf(addMonths(first, 12)) - from;
  const at = (days) => Math.min(100, Math.max(0, ((days - from) / length) * 100));

  const months = Array.from({ length: 12 }, (_, index) => {
    const key = addMonths(first, index);
    const start = startOf(key);
    return { key, start, at: at(start), width: at(startOf(addMonths(key, 1))) - at(start) };
  });
  return {
    from,
    at,
    months,
    // Every third month. The last weeks belong to the label of the quiet days,
    // and where the line is short that one needs more room (`isClose`).
    labels: months
      .filter(({ key, start }) => /-(01|04|07|10)$/.test(key) && start < -QUIET_DAYS - 14)
      .map(({ key, start, at: place }) => ({
        key,
        at: place,
        text: key.endsWith("-01") ? key.slice(0, 4) : monthName(key).slice(0, 3),
        isClose: start > -QUIET_DAYS - 45,
      })),
  };
}

function describeBill(bill, now) {
  const days = daysUntil(bill.invoiceDate, now) ?? 0;
  const age = Math.max(0, -days);
  return { ...bill, days, age, band: bill.status === "pending" ? ageBand(age) : "" };
}

function describeCustomer(customer, bills, from) {
  const known = Boolean(bills);
  const newest = (bills || []).sort(
    (a, b) => b.days - a.days || new Date(b.createdAt) - new Date(a.createdAt),
  );
  const recent = newest.filter((bill) => bill.days >= from);
  const unpaid = newest.filter((bill) => bill.band).reverse();
  const licences = parseDlNumbers(customer.dlNo);
  const last = newest.length > 0 ? newest[0].age : null;

  return {
    id: customer._id,
    customer,
    licences,
    known,
    bills: newest,
    recent,
    unpaid,
    last,
    billed: sumTotals(recent),
    owed: sumTotals(unpaid),
    is: {
      owing: unpaid.length > 0,
      quiet: known && (last == null || last > QUIET_DAYS),
      unlicensed: licences.length === 0,
    },
  };
}

/**
 * One row per customer. Without `bills`, while they are still loading, a row only
 * has the customer's own details and `known` is false. Cancelled bills never count.
 */
export function describeCustomers(customers = [], bills, now = new Date()) {
  const line = yearLine(now);
  const byCustomer = new Map();
  bills?.forEach((bill) => {
    if (bill.status === "cancelled" || !bill.customer?._id) return;
    const list = byCustomer.get(bill.customer._id) || [];
    list.push(describeBill(bill, now));
    byCustomer.set(bill.customer._id, list);
  });
  const rows = customers.map((customer) =>
    describeCustomer(customer, bills && (byCustomer.get(customer._id) || []), line.from),
  );
  return { line, rows, fullBar: fullBarOf(rows) };
}

// The bill a full-height bar stands for. A few huge ones would flatten all the
// others, so the largest twenty-fifth share the full height.
function fullBarOf(rows) {
  const totals = rows.flatMap((row) => row.recent.map((bill) => bill.total)).sort((a, b) => a - b);
  return totals[Math.floor((totals.length - 1) * 0.96)] || 1;
}

/** What the customers shown were billed each month, and what is still unpaid of it. */
export function billedByMonth(rows, line) {
  const months = line.months.map((month) => ({ ...month, total: 0, paid: 0, unpaid: {} }));
  rows
    .flatMap((row) => row.recent)
    .forEach((bill) => {
      const month = months.findLast(({ start }) => start <= bill.days);
      const total = Number(bill.total) || 0;
      month.total += total;
      if (bill.band) month.unpaid[bill.band] = (month.unpaid[bill.band] || 0) + total;
      else month.paid += total;
    });
  return months.map((month) => ({
    ...month,
    // From the top of its bar down: the longest unpaid first.
    unpaid: AGE_BANDS.filter(({ id }) => month.unpaid[id] > 0)
      .map(({ id }) => ({ id, amount: month.unpaid[id] }))
      .reverse(),
  }));
}

/** The medicines a customer took most of. Free units are not counted. */
export function buysMost(bills, size = 5) {
  const found = new Map();
  // The newest bill comes first, so the first price met is the last one given.
  bills.forEach((bill) => {
    bill.items.forEach((line) => {
      const id = line.medicine?._id || line.medicine || line.medicineName;
      if (!found.has(id)) {
        const { medicineName: name, rate, discount } = line;
        found.set(id, { id, name, rate, discount, units: 0, bills: new Set() });
      }
      const item = found.get(id);
      item.units += Number(line.quantity) || 0;
      item.bills.add(bill._id);
    });
  });
  return [...found.values()]
    .map((item) => ({ ...item, bills: item.bills.size }))
    .sort((a, b) => b.units - a.units || b.bills - a.bills)
    .slice(0, size);
}

export const daysAgo = (days) => (days === 0 ? "Today" : `${plural(days, "day")} ago`);

/** Every word has to be found in the name, address, phone, GSTIN or a licence. */
export function matchesCustomer({ customer, licences }, search) {
  const { name, address, contact, gstin } = customer;
  const text = [name, address, contact, gstin, ...licences].join(" ").toLowerCase();
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

const byName = (a, b) =>
  a.customer.name.localeCompare(b.customer.name, "en", { numeric: true, sensitivity: "base" });
const most = (value) => (a, b) => {
  const [x, y] = [value(a), value(b)];
  return x === y ? byName(a, b) : x > y ? -1 : 1;
};

export const CUSTOMER_SORTS = [
  { id: "name", label: "Name", compare: byName },
  { id: "owes", label: "Owes most", compare: most((row) => row.owed) },
  { id: "buys", label: "Buys most", compare: most((row) => row.billed) },
  // Never billed is the longest of all.
  { id: "quiet", label: "Longest quiet", compare: most((row) => row.last ?? Infinity) },
];
