// Pure helpers behind the Customer sales page: what each customer bought in every
// month of a financial year, medicine by medicine, and what they buy less of now.

import { addMonths, monthKey, monthName } from "./dashboardData";
import { by, byName, needsYearBefore, placeInYear, readMonth, salesYear, sumMonths, wasDeleted } from "./salesList";

/** The last full months are held against as many before them. */
const SPAN = 3;
/** Down by this much from the one to the other counts as buying less. */
const LESS = 1 / 3;
/** Bought in this many months counts as a medicine they used to buy. */
const REGULAR = 3;

/** Until October the months that are compared reach into the year before. */
export const comparesYearBefore = (fy, now = new Date()) => needsYearBefore(fy, now, 2 * SPAN);

/** "September to November" and "June to August", the months that are compared. */
export function comparedMonths(now = new Date()) {
  const name = (ago) => monthName(addMonths(monthKey(now), -ago));
  return {
    recent: `${name(SPAN)} to ${name(1)}`,
    earlier: `${name(2 * SPAN)} to ${name(SPAN + 1)}`,
  };
}

const addUp = (list, read) => Math.round(list.reduce((sum, item) => sum + read(item), 0) * 100) / 100;

// A customer with some of the medicines they buy, or all of them.
function rowOf(customer, medicines) {
  const months = medicines[0].months.map((_, index) =>
    Object.fromEntries(
      Object.keys(medicines[0].months[index]).map((field) => [
        field,
        addUp(medicines, (medicine) => medicine.months[index][field]),
      ]),
    ),
  );
  const recent = addUp(medicines, (medicine) => medicine.recent);
  const earlier = addUp(medicines, (medicine) => medicine.earlier);
  const change = earlier > 0 ? recent / earlier - 1 : null;
  const stopped = medicines.filter((medicine) => medicine.stopped);
  return {
    ...customer,
    medicines,
    stopped,
    months,
    total: sumMonths(months),
    /** What they bought in the last full months and in those before, and the difference as a part. */
    recent,
    earlier,
    change,
    is: { less: change != null && change <= -LESS, stopped: stopped.length > 0 },
  };
}

/**
 * One row per customer who bought something in the year of `report`. In the current
 * year the ones who bought in the last six full months are there too: until October
 * that reaches into `before`, the report of the year before, which is needed as long
 * as `comparesYearBefore` says so.
 */
export function describeBuyers({ report, before }, now = new Date()) {
  const year = salesYear(report.financialYear, now);
  const start = year.months[0].key;
  const today = monthKey(now);
  const lastMonth = addMonths(today, -1);

  // The months that tell what somebody buys: this year, and never less than are compared.
  const past = year.isNow
    ? Array.from({ length: 2 * SPAN }, (_, i) => addMonths(today, i - 2 * SPAN)).filter((key) => key < start)
    : [];
  const known = [...past, ...year.months.map(({ key }) => key)];
  const compared = (from) => Array.from({ length: SPAN }, (_, i) => addMonths(today, from + i));
  const spans = year.isNow ? { recent: compared(-SPAN), earlier: compared(-2 * SPAN) } : { recent: [], earlier: [] };

  const idOf = ({ customerId, customerName }) => customerId || customerName;
  const current = new Map(report.customers.map((customer) => [idOf(customer), customer]));
  const earlier = new Map((past.length ? before?.customers || [] : []).map((customer) => [idOf(customer), customer]));

  return [...new Set([...current.keys(), ...earlier.keys()])].flatMap((id) => {
    const customer = current.get(id);
    const own = new Map((customer?.products || []).map((product) => [product.id, product]));
    const old = new Map((earlier.get(id)?.products || []).map((product) => [product.id, product]));

    const medicines = [...new Set([...own.keys(), ...old.keys()])]
      .map((key) => {
        const inMonth = (month) =>
          readMonth((month < start ? old : own).get(key)?.monthlyData[placeInYear(month)]);
        const bought = known.filter((month) => inMonth(month).units > 0);
        const spent = (months) => addUp(months, (month) => inMonth(month).value);
        const months = year.months.map((month) => inMonth(month.key));
        return {
          id: key,
          name: (own.get(key) || old.get(key)).medicineName,
          months,
          total: sumMonths(months),
          recent: spent(spans.recent),
          earlier: spent(spans.earlier),
          bought: bought.length,
          lastBought: bought.at(-1) || "",
        };
      })
      .filter((medicine) => medicine.bought > 0);
    if (medicines.length === 0) return [];

    // Somebody who buys nothing at all has not given up one medicine in particular.
    const buys = year.isNow && medicines.some(({ lastBought }) => lastBought >= lastMonth);
    const { customerId, customerName: name, contact, address, gstin } = customer || earlier.get(id);
    return rowOf(
      {
        id,
        name,
        contact,
        address,
        gstin,
        deleted: wasDeleted({ customerId, customerName: name, contact, address, gstin }),
        /** What the report of this year has of them. */
        customer,
      },
      medicines.map((medicine) => ({
        ...medicine,
        stopped: buys && medicine.lastBought < lastMonth && medicine.bought >= REGULAR,
      })),
    );
  });
}

/**
 * Every word has to be found in the customer or, the ones that are not, in one of
 * the medicines. A search for a medicine leaves only that one of the row.
 */
export function matchesBuyer(row, search) {
  const own = [row.name, row.contact, row.gstin, row.address].join(" ").toLowerCase();
  const words = search.toLowerCase().split(/\s+/).filter((word) => !own.includes(word));
  if (words.length === 0) return true;
  const medicines = row.medicines.filter(({ name }) =>
    words.every((word) => name.toLowerCase().includes(word)),
  );
  return medicines.length > 0 && { ...rowOf(row, medicines), narrowed: true };
}

/** "down 61%", for a difference that is large enough to mention. */
export function changeNote(change) {
  if (change == null) return "";
  const percent = Math.round(Math.abs(change) * 100);
  if (percent < 10) return "steady";
  if (change < 0) return `down ${percent}%`;
  return percent > 200 ? "up over 200%" : `up ${percent}%`;
}

/** What the export needs of a row: the customer as reported, or only what a search left of them. */
export function reportedBuyer({ customer, narrowed, medicines, months, total }) {
  if (!narrowed || !customer) return customer;
  const kept = new Set(medicines.map(({ id }) => id));
  return {
    ...customer,
    products: customer.products.filter(({ id }) => kept.has(id)),
    monthlyTotals: months.map(({ quantity, free, value }) => ({ quantity, free, revenue: value })),
    totalQuantity: total.quantity,
    totalRevenue: Math.round(total.value * 100) / 100,
  };
}

/** What counts is what was bought in the chosen `period`. */
export function buyerSorts(period, isNow) {
  const bought = (row) => sumMonths(row.months, period).value;
  return [
    { id: "most", label: "Bought most", compare: by((row) => -bought(row)) },
    { id: "least", label: "Bought least", compare: by(bought) },
    ...(isNow
      ? [
          {
            id: "fell",
            label: "Fell most",
            compare: by((row) => (row.change == null ? Infinity : row.recent - row.earlier)),
          },
        ]
      : []),
    { id: "name", label: "Name", compare: byName },
  ];
}
