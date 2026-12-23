// Pure helpers behind the GST returns page: the sale bills of a financial year,
// what they make together in a month or a quarter, and which numbers are missing.

import { monthKey } from "./dashboardData";
import { getLineItemGstRate, getLineTaxableAmount } from "./invoiceTax";

const round2 = (value) => Math.round(value * 100) / 100;
const FIGURES = ["subtotal", "cgst", "sgst", "gst", "total"];

/** One row per bill in the GST report of a year. `month` is its place in that year. */
export function describeTaxBills(report, year) {
  const placeOf = new Map(year.months.map(({ key, index }) => [key, index]));
  return report.invoices.map((bill) => ({
    ...bill,
    ...Object.fromEntries(FIGURES.map((figure) => [figure, Number(bill[figure]) || 0])),
    id: bill._id,
    month: placeOf.get(monthKey(bill.invoiceDate)),
    is: {
      registered: bill.registrationType === "gst",
      unregistered: bill.registrationType !== "gst",
      unpaid: bill.status === "pending",
    },
  }));
}

/** Rounded after every bill, like the server's own totals. */
export function sumBills(bills) {
  const sum = { count: bills.length, subtotal: 0, cgst: 0, sgst: 0, gst: 0, total: 0 };
  bills.forEach((bill) =>
    FIGURES.forEach((figure) => {
      sum[figure] = round2(sum[figure] + bill[figure]);
    }),
  );
  return sum;
}

/** The bills under each key, in the order they come in. */
export function groupBills(bills, keyOf) {
  const groups = new Map();
  bills.forEach((bill) => {
    const key = keyOf(bill);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(bill);
  });
  return groups;
}

/** What rounding to whole rupees added to a bill. */
export const roundOffOf = (bill) => round2(bill.total - bill.subtotal - bill.gst) || 0;

/** The quarter that is running, or nothing, for the whole year, once a year is over. */
export function currentQuarter(year) {
  const quarter = year.quarters.find(({ months }) => months.some((month) => month.current));
  return quarter
    ? { title: quarter.title, months: quarter.months.map(({ index }) => index) }
    : null;
}

/** The period as the server writes it. The name of the CSV is made from this. */
export function periodLabel(year, picked) {
  const fy = `FY ${year.label}`;
  if (!picked) return `Full Year, ${fy}`;
  const [first] = picked.months;
  if (picked.months.length === 1) return `${year.months[first].name}, ${fy}`;
  const { months } = year.quarters[first / 3];
  return `Q${first / 3 + 1} (${months[0].short} – ${months[2].short}), ${fy}`;
}

const splitNumber = (bill) => /^(.*?)(\d*)$/.exec(bill.invoiceNumber).slice(1);

/**
 * The first and the last number of every series in `bills`. `missing` are numbers
 * between them that no bill of the year has, at most `named` of them, and `gaps`
 * is how many there are. One that is dated in another month is not missing.
 */
export function describeNumbers(bills, ofYear = bills, named = 4) {
  const inPeriod = new Set(bills.map((bill) => bill.invoiceNumber));
  const missing = [];
  let gaps = 0;
  const series = [...groupBills(ofYear, (bill) => splitNumber(bill)[0])].flatMap(([prefix, own]) => {
    const digits = own.map((bill) => splitNumber(bill)[1]).sort((a, b) => a - b);
    const from = digits.findIndex((number) => inPeriod.has(prefix + number));
    const to = digits.findLastIndex((number) => inPeriod.has(prefix + number));
    if (from < 0) return [];
    // Between neighbours, so one mistyped number cannot make this count for ever.
    for (let i = from + 1; i <= to; i += 1) {
      const before = Number(digits[i - 1]);
      const between = Math.max(0, Number(digits[i]) - before - 1);
      gaps += between;
      for (let n = 1; n <= between && missing.length < named; n += 1) {
        missing.push(prefix + String(before + n).padStart(digits[i].length, "0"));
      }
    }
    return { from: prefix + digits[from], to: prefix + digits[to] };
  });
  return { series: series.sort((a, b) => a.from.localeCompare(b.from)), missing, gaps };
}

// The report has the bills of one day in no order of its own.
const byNumber = new Intl.Collator("en", { numeric: true });
const newest = (a, b) =>
  new Date(b.invoiceDate) - new Date(a.invoiceDate) ||
  byNumber.compare(b.invoiceNumber, a.invoiceNumber);

export const taxSorts = [
  { id: "newest", label: "Newest first", compare: newest },
  { id: "oldest", label: "Oldest first", compare: (a, b) => newest(b, a) },
  {
    id: "customer",
    label: "By customer",
    compare: (a, b) =>
      a.customerName.localeCompare(b.customerName) ||
      a.customerGstin.localeCompare(b.customerGstin) ||
      newest(a, b),
  },
];

export function matchesTaxBill(bill, search) {
  const text = search.trim().toLowerCase();
  return (
    !text ||
    [bill.invoiceNumber, bill.customerName, bill.customerGstin].some((value) =>
      String(value || "").toLowerCase().includes(text),
    )
  );
}

/** The lines of a bill under each GST rate, taxed one by one as on the bill. */
export function taxByRate(items) {
  const rates = new Map();
  items.forEach((item) => {
    const rate = getLineItemGstRate(item);
    const subtotal = getLineTaxableAmount(item);
    const gst = round2(2 * round2(subtotal * (rate / 200)));
    const sum = rates.get(rate) || { rate, subtotal: 0, gst: 0, lines: [] };
    sum.subtotal = round2(sum.subtotal + subtotal);
    sum.gst = round2(sum.gst + gst);
    sum.lines.push({ name: item.medicineName, hsn: item.hsn, subtotal, gst });
    rates.set(rate, sum);
  });
  return [...rates.values()].sort((a, b) => a.rate - b.rate);
}
