import useMediaQuery, { PHONE_QUERY } from "../../hooks/useMediaQuery";
import { plural } from "../../utils/billList";
import { formatAmount, formatCurrency, formatCurrencyExact } from "../../utils/gstReport";
import { describeNumbers, sumBills } from "../../utils/taxReturn";
import { Year } from "../sales/SalesYear";

const count = (value) => value.toLocaleString("en-IN");

const PARTS = [
  { id: "registered", label: "With GSTIN", kind: "B2B" },
  { id: "unregistered", label: "Without GSTIN", kind: "B2C" },
  { id: "all", label: "Together" },
];
const FIGURES = [
  { id: "count", label: "Bills", show: count },
  { id: "subtotal", label: "Taxable value", show: formatAmount },
  { id: "cgst", label: "CGST", show: formatAmount },
  { id: "sgst", label: "SGST", show: formatAmount },
  { id: "gst", label: "GST", show: formatAmount },
  { id: "total", label: "Bill total", show: count },
];

/** The figures that go into the return. On a phone the table is turned on its side. */
function Figures({ sums, turned }) {
  const parts = PARTS.map(({ id, label, kind }) => ({
    id,
    head: (
      <>
        {label}
        {kind && <small> {kind}</small>}
      </>
    ),
    cells: Object.fromEntries(FIGURES.map((figure) => [figure.id, figure.show(sums[id][figure.id])])),
  }));
  const figures = FIGURES.map(({ id, label }) => ({
    id,
    head: label,
    cells: Object.fromEntries(parts.map((part) => [part.id, part.cells[id]])),
  }));
  const [rows, columns] = turned ? [figures, parts] : [parts, figures];

  return (
    <table className="gst-sums" aria-label="Figures for the return, in rupees">
      <thead>
        <tr>
          <td>In rupees</td>
          {columns.map(({ id, head }) => (
            <th key={id} scope="col">
              {head}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ id, head, cells }) => (
          <tr key={id} className={`of-${id}`}>
            <th scope="row">{head}</th>
            {columns.map((column) => (
              <td key={column.id} className={`of-${column.id}`}>
                {cells[column.id]}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The first and the last bill number, and what is missing in between. */
function Numbers({ bills, ofYear }) {
  const { series, missing, gaps } = describeNumbers(bills, ofYear);
  if (series.length === 0) return null;
  return (
    <p className="gst-numbers muted">
      Bill numbers{" "}
      {series.map(({ from, to }, index) => (
        <span key={from}>
          {index > 0 && " and "}
          <span className="code">{from}</span>
          {to !== from && (
            <>
              {" "}
              to <span className="code">{to}</span>
            </>
          )}
        </span>
      ))}
      .{" "}
      {gaps === 0 ? (
        "None missing."
      ) : (
        <>
          <b>
            {gaps > missing.length ? (
              `${count(gaps)} missing.`
            ) : (
              <>
                Missing:{" "}
                {missing.map((number, index) => (
                  <span key={number}>
                    {index > 0 && ", "}
                    <span className="code">{number}</span>
                  </span>
                ))}
                .
              </>
            )}
          </b>{" "}
          Deleted, cancelled or dated in another year.
        </>
      )}
    </p>
  );
}

/**
 * The GST of the period on the year it belongs to, and the figures of its return.
 * `ofYear` are all bills of the year and `bills` the ones in the period.
 */
export default function TaxPeriod({ year, ofYear, bills, picked, period, onPick, onUnpaid }) {
  const phone = useMediaQuery(PHONE_QUERY);
  const sums = {
    registered: sumBills(bills.filter((bill) => bill.is.registered)),
    unregistered: sumBills(bills.filter((bill) => bill.is.unregistered)),
    all: sumBills(bills),
  };
  const unpaid = sumBills(bills.filter((bill) => bill.is.unpaid));
  const byMonth = year.months.map(
    ({ index }) => sumBills(ofYear.filter((bill) => bill.month === index)).gst,
  );
  const running = year.months.some((month) => month.current && (!period || period.has(month.index)));

  return (
    <>
      <section className="lines-total" aria-label="GST of the period">
        <div>
          <p className="figure">{formatCurrencyExact(sums.all.gst)}</p>
          <p className="muted">
            GST on sales, {picked ? picked.title : `April ${year.fy} to March ${year.fy + 1}`}
            {running && ", so far"}
          </p>
          <p className="gst-links">
            {unpaid.gst > 0 && (
              <button type="button" className="text-btn" onClick={onUnpaid}>
                {formatCurrency(unpaid.gst)} of it on {plural(unpaid.count, "unpaid bill")}
              </button>
            )}
            {picked && (
              <button type="button" className="text-btn" onClick={() => onPick(null)}>
                {phone ? "Whole year" : "Show the whole year"}
              </button>
            )}
          </p>
        </div>
        <div>
          <Year year={year} values={byMonth} picked={picked} period={period} onPick={onPick} />
          <span className="fy gst-months" aria-hidden="true">
            {year.quarters.map(({ key, months }) => (
              <span key={key}>
                {months.map((month) => (
                  <small key={month.key} className={period?.has(month.index) ? "is-on" : undefined}>
                    {month.short}
                  </small>
                ))}
              </span>
            ))}
          </span>
        </div>
      </section>
      <Figures sums={sums} turned={phone} />
      <Numbers bills={bills} ofYear={ofYear} />
    </>
  );
}
