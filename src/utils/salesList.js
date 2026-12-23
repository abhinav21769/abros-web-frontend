// Pure helpers behind the Product sales page: what each medicine sold in every
// month of a financial year, how long its stock lasts, and how the list is sorted.

import { plural } from "./billList";
import {
  addMonths,
  financialYearLabel,
  financialYearOf,
  monthKey,
  monthName,
  monthTitle,
} from "./dashboardData";
import { daysUntil } from "./dashboardMetrics";
import { findBatch, getSellableQuantity, isBatchExpired } from "./invoiceStock";

/** Stock that is gone sooner than this, as it sells now, is running out. */
export const LOW_DAYS = 30;
/** How many full months tell how fast a medicine sells. */
const PACE_MONTHS = 3;
const MONTH_DAYS = 30.44;

const firstDay = (key) => new Date(`${key}-01T00:00:00+05:30`);
const daysBetween = (from, to) => daysUntil(firstDay(to), firstDay(from));
/** April is 0 and March is 11, as in the report. */
export const placeInYear = (key) => (Number(key.slice(5)) + 8) % 12;
export const shortMonth = (key) => monthName(key).slice(0, 3);

/** The twelve months of a financial year, in quarters, and which of them have begun. */
export function salesYear(fy, now = new Date()) {
  const today = monthKey(now);
  const months = Array.from({ length: 12 }, (_, index) => {
    const key = addMonths(`${fy}-04`, index);
    return {
      key,
      index,
      name: monthName(key),
      short: shortMonth(key),
      title: monthTitle(key),
      begun: key <= today,
      current: key === today,
    };
  });
  return {
    fy,
    label: financialYearLabel(fy),
    isNow: fy === financialYearOf(now),
    months,
    quarters: [0, 3, 6, 9].map((from) => {
      const own = months.slice(from, from + 3);
      return {
        key: own[0].key,
        months: own,
        short: `${own[0].short} to ${own[2].short}`,
        title: `${own[0].short} to ${own[2].short} ${own[2].key.slice(0, 4)}`,
        begun: own[0].begun,
      };
    }),
  };
}

/**
 * Whether the last `reach` full months go back into the year before. The three
 * that tell how fast something sells do so until July.
 */
export const needsYearBefore = (fy, now = new Date(), reach = PACE_MONTHS) =>
  fy === financialYearOf(now) && placeInYear(monthKey(now)) < reach;

const unitsOf = (month) => (month?.quantity || 0) + (month?.free || 0);

/** One month as a report has it. The units include the free ones. */
export const readMonth = (month) => ({
  units: unitsOf(month),
  quantity: month?.quantity || 0,
  free: month?.free || 0,
  value: month?.revenue || 0,
  bills: month?.orderCount || 0,
});

// How fast a medicine sells, how long its stock lasts at that, and when it last sold.
// `soldIn` gives the units of a month; the report reaches back to the month `first`.
function describePace(medicine, inStock, soldIn, first, now) {
  const today = monthKey(now);
  const lastMonth = addMonths(today, -1);
  const added = monthKey(medicine.createdAt || null);

  // The months before a new medicine was there say nothing about it.
  const full = Array.from({ length: PACE_MONTHS }, (_, i) => addMonths(today, i - PACE_MONTHS));
  const from = full.findIndex((key) => key >= added || soldIn(key) > 0);
  const counted = from < 0 ? [] : full.slice(from);
  const sold = counted.reduce((total, key) => total + soldIn(key), 0);
  const pace = sold > 0 ? sold / daysBetween(counted[0], today) : 0;

  let lastSold = today;
  while (lastSold >= first && soldIn(lastSold) === 0) lastSold = addMonths(lastSold, -1);
  if (lastSold < first) lastSold = "";

  // One that was only just added has not had its chance yet, unless it sold before.
  const quiet = inStock > 0 && lastSold < lastMonth && (lastSold !== "" || added < lastMonth);
  const lasts = pace > 0 && !quiet ? inStock / pace : null;
  return {
    lastSold,
    lasts,
    /** Units in an average month, and the months that was worked out from. */
    monthly: pace * MONTH_DAYS,
    counted,
    is: { low: lasts != null && lasts < LOW_DAYS, quiet },
  };
}

/**
 * One row per medicine that sold in the year of `report`. In the current year the
 * ones in stock that nobody bought are there too. Without `medicines`, while they
 * are still loading, nothing is said about the stock. `before` is the report of
 * the year before, needed as long as `needsYearBefore` says so.
 */
export function describeSales({ report, before, medicines }, now = new Date()) {
  const year = salesYear(report.financialYear, now);
  const products = new Map(report.products.map((product) => [product.id, product]));
  const earlier = new Map((before?.products || []).map((product) => [product.id, product]));
  const kept = new Map((medicines || []).map((medicine) => [medicine._id, medicine]));
  const first = before ? addMonths(year.months[0].key, -12) : year.months[0].key;

  const ids = new Set([...products.keys(), ...(year.isNow ? kept.keys() : [])]);
  return [...ids]
    .map((id) => {
      const product = products.get(id);
      const medicine = kept.get(id);
      const months = year.months.map(({ index }) => readMonth(product?.monthlyData[index]));
      const inStock = medicine ? getSellableQuantity(medicine, now) : null;
      const soldIn = (key) => {
        const source = key < year.months[0].key ? earlier.get(id) : product;
        return unitsOf(source?.monthlyData[placeInYear(key)]);
      };

      return {
        id,
        name: product?.medicineName || medicine.name,
        product,
        medicine,
        /** Sold once, but no longer in the inventory. */
        deleted: Boolean(medicines) && !medicine,
        months,
        total: sumMonths(months),
        customers: product?.customerNames || [],
        inStock,
        lasts: null,
        is: { low: false, quiet: false },
        ...(year.isNow && medicine && describePace(medicine, inStock, soldIn, first, now)),
      };
    })
    .filter((row) => row.product || row.inStock > 0 || row.is.low);
}

/** What was sold in the months whose places are in `period`, or in all of them. */
export function sumMonths(months, period) {
  const sum = { units: 0, quantity: 0, free: 0, value: 0, bills: 0 };
  months.forEach((month, index) => {
    if (period && !period.has(index)) return;
    Object.keys(sum).forEach((field) => (sum[field] += month[field]));
  });
  return sum;
}

/** "3 weeks", for a number of days that is only an estimate. */
export function roughly(days) {
  if (days < 14) return plural(Math.max(1, Math.round(days)), "day");
  if (days < 84) return plural(Math.round(days / 7), "week");
  if (days < 365) return plural(Math.round(days / MONTH_DAYS), "month");
  return "over a year";
}

/** What the list says under the stock of a medicine. */
export function stockNote({ deleted, inStock, lasts, lastSold, is }) {
  if (deleted) return "Deleted";
  if (inStock === 0) return "none left";
  if (is.quiet) return lastSold ? `last sold ${shortMonth(lastSold)}` : "none sold";
  if (lasts == null) return "";
  return lasts < 365 ? `lasts ${roughly(lasts)}` : roughly(lasts);
}

/** How much of `whole` something is, in words that fit a line. */
export function shareOf(value, whole) {
  const share = whole > 0 ? (value / whole) * 100 : 0;
  return share < 1 ? "under 1%" : `${Math.round(share)}%`;
}

/** The fewest medicines or customers that together make half of the sales. */
export function halfOf(values) {
  const half = values.reduce((total, value) => total + value, 0) / 2;
  let sum = 0;
  return half > 0 ? [...values].sort((a, b) => b - a).findIndex((value) => (sum += value) >= half) + 1 : 0;
}

/** Whether a customer of the report was deleted since: it has their sales, but not who they were. */
export const wasDeleted = ({ customerId, customerName, contact, address, gstin }) =>
  !customerId || (customerName === "Walk-in Customer" && !contact && !address && !gstin);

/** Who bought a medicine, the best customer first. */
export function buyersOf(customers, id) {
  return customers
    .flatMap((customer) => {
      const sold = customer.products.find((product) => product.id === id);
      if (!sold) return [];
      return {
        id: customer.customerId,
        name: customer.customerName,
        deleted: wasDeleted(customer),
        units: sold.totalQuantity + sold.totalFree,
        value: sold.totalRevenue,
      };
    })
    .sort((a, b) => b.value - a.value || b.units - a.units);
}

/** The batches a medicine was sold from in the year, and what is left of each now. */
export const batchesSold = ({ product, medicine }) =>
  (product?.batchBreakdown || [])
    .filter((batch) => batch.totalQuantity + batch.totalFree > 0 || batch.currentStock > 0)
    .map(({ batchNumber, totalQuantity, totalFree, totalRevenue, currentStock }) => ({
      number: batchNumber === "Unspecified" ? "" : batchNumber,
      units: totalQuantity + totalFree,
      value: totalRevenue,
      left: currentStock || 0,
      expired: isBatchExpired(findBatch(medicine, batchNumber)),
    }));

/** Every word has to be found in the name, the maker, the pack or a customer. */
export function matchesSales({ name, medicine, customers }, search) {
  const text = [name, medicine?.manufacturer, medicine?.packagingType, ...customers]
    .join(" ")
    .toLowerCase();
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

export const byName = (a, b) =>
  a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" });
/** Sorts by a number, and what has the same one by name. */
export const by = (value) => (a, b) => {
  const [x, y] = [value(a), value(b)];
  return x === y ? byName(a, b) : x < y ? -1 : 1;
};

/** `measure` is "value" or "units"; what counts is what sold in the chosen `period`. */
export function salesSorts(measure, period) {
  const sold = (row) => sumMonths(row.months, period)[measure];
  return [
    { id: "most", label: "Sold most", compare: by((row) => -sold(row)) },
    { id: "least", label: "Sold least", compare: by(sold) },
    { id: "lasts", label: "Runs out first", compare: by((row) => row.lasts ?? Infinity) },
    { id: "name", label: "Name", compare: byName },
  ];
}
