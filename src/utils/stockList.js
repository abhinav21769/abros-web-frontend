// Pure helpers behind the Inventory page: what a medicine holds, where each batch
// sits on the shared line of expiry dates, and how the list is filtered and sorted.

import { addMonths, monthKey, NEAR_EXPIRY_DAYS, stockedBatches } from "./dashboardData";
import { daysUntil } from "./dashboardMetrics";
import { getSellableQuantity } from "./invoiceStock";
import { sellsFirst, stockLevel } from "./inventoryView";

const MONTH_DAYS = 30.44;
const MIN_MONTHS = 18;
const MAX_MONTHS = 36;

const sum = (list, field) => list.reduce((total, item) => total + (Number(item[field]) || 0), 0);
const firstDay = (key) => `${key}-01T00:00:00+05:30`;

/** The batches as stored; a record from before batches existed is its own only one. */
export const batchesOf = (medicine) =>
  medicine.batches?.length > 0 ? medicine.batches : [medicine];

/** One row of the list. `is` says which filters it belongs to. */
export function describeStock(medicine, now = new Date()) {
  const batches = batchesOf(medicine);
  const held = stockedBatches([medicine], now);
  const expired = held.filter((batch) => batch.expired);
  // By all units, expired ones included, as on the Dashboard.
  const level = stockLevel(sum(held, "quantity"));
  const next = batches[sellsFirst(batches, now)] || medicine;

  return {
    id: medicine._id,
    medicine,
    held,
    sellable: getSellableQuantity(medicine, now),
    expiredUnits: sum(expired, "quantity"),
    soonest: Math.min(...held.map((batch) => batch.days ?? Infinity)),
    mrp: next.mrp,
    ptr: next.ptr,
    is: {
      expired: expired.length > 0,
      near: held.some((b) => !b.expired && b.days != null && b.days <= NEAR_EXPIRY_DAYS),
      low: level === "low",
      out: level === "out",
    },
  };
}

/** Every word has to be found in the name, the maker, the pack or a batch number. */
export function matchesStock({ medicine }, search) {
  const text = [
    medicine.name,
    medicine.manufacturer,
    medicine.packagingType,
    ...batchesOf(medicine).map((batch) => batch.batchNumber),
  ]
    .join(" ")
    .toLowerCase();
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

const byName = (a, b) =>
  a.medicine.name.localeCompare(b.medicine.name, "en", { numeric: true, sensitivity: "base" });
const by = (value) => (a, b) => {
  const [x, y] = [value(a), value(b)];
  return x === y ? byName(a, b) : x < y ? -1 : 1;
};

export const STOCK_SORTS = [
  { id: "name", label: "Name", compare: byName },
  { id: "expiry", label: "Expires first", compare: by((row) => row.soonest) },
  { id: "least", label: "Least stock", compare: by((row) => row.sellable) },
  { id: "most", label: "Most stock", compare: by((row) => -row.sellable) },
];

/**
 * What the line has to fit: how many months ahead it runs, and how many units a
 * full-height bar stands for. One huge batch would flatten all the others, so the
 * largest tenth share the full height.
 */
export function lineScale(rows) {
  const held = rows.flatMap((row) => row.held);
  const furthest = Math.max(0, ...held.map((batch) => batch.days || 0));
  const units = held.map((batch) => batch.quantity).sort((a, b) => a - b);
  return {
    months: Math.min(MAX_MONTHS, Math.max(MIN_MONTHS, Math.ceil(furthest / MONTH_DAYS / 6) * 6)),
    fullBar: units[Math.floor((units.length - 1) * 0.9)] || 1,
  };
}

/** How far along the line a number of days is, in percent. */
export const placeOnLine = (days, months) =>
  Math.min(100, Math.max(0, (days / (months * MONTH_DAYS)) * 100));

/** Each January, by its year, and each July in between. */
export function yearMarks(months, now = new Date()) {
  const start = monthKey(now);
  return Array.from({ length: months }, (_, index) => addMonths(start, index + 1))
    .filter((key) => /-0[17]$/.test(key))
    .map((key) => ({
      key,
      isYear: key.endsWith("-01"),
      label: key.endsWith("-01") ? key.slice(0, 4) : "Jul",
      at: placeOnLine(daysUntil(firstDay(key), now), months),
    }));
}

/** The value of the stock shown: in all, already expired, soon to expire, and by month. */
export function stockValue(rows, months, now = new Date()) {
  const held = rows.flatMap((row) => row.held);
  const live = held.filter((batch) => !batch.expired && batch.days != null);
  const isNear = (batch) => batch.days <= NEAR_EXPIRY_DAYS;
  const start = monthKey(now);
  const last = addMonths(start, months - 1);

  return {
    total: sum(held, "value"),
    expired: sum(
      held.filter((batch) => batch.expired),
      "value",
    ),
    near: sum(live.filter(isNear), "value"),
    months: Array.from({ length: months }, (_, index) => {
      const key = addMonths(start, index);
      // Whatever expires after the end of the line is counted in its last month.
      const batches = live.filter((batch) => {
        const month = monthKey(batch.expiryDate);
        return month === key || (key === last && month > last);
      });
      const from = Math.max(0, daysUntil(firstDay(key), now));
      const to = daysUntil(firstDay(addMonths(key, 1)), now);
      return {
        key,
        value: sum(batches, "value"),
        near: sum(batches.filter(isNear), "value"),
        at: placeOnLine((from + to) / 2, months),
      };
    }),
  };
}

/** What one stock movement was, and the bill it belongs to when there is one. */
export function describeMovement({ type, quantityChange, referenceType, referenceLabel }) {
  if (type === "opening") return { what: "Opening stock" };
  if (referenceType === "medicine") return { what: "Changed by hand" };
  const undone = type === "sale" ? quantityChange > 0 : quantityChange < 0;
  const done = { sale: "Sold", purchase: "Bought" }[type];
  return { what: !done ? "Edited" : undone ? "Deleted" : done, bill: referenceLabel };
}
