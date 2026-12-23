import { plural, sumTotals } from "../../utils/billList";
import { billedByMonth, QUIET_DAYS } from "../../utils/customerList";
import { monthTitle } from "../../utils/dashboardData";
import { formatRecentDate } from "../../utils/dashboardMetrics";
import { formatCurrency } from "../../utils/gstReport";

/**
 * The line all bills share: the last twelve months, with the days after which a
 * customer counts as quiet shaded. The total, the axis and every row draw it at
 * the same width, so one month lines up down the page. The figures are all in the
 * text beside it, so it is hidden from screen readers.
 */
function Year({ line, children }) {
  return (
    <span className="year lines-plot" aria-hidden="true">
      <span className="year-late" style={{ left: `${line.at(-QUIET_DAYS)}%`, right: `${100 - line.at(0)}%` }} />
      {line.months
        .filter(({ key, at }) => key.endsWith("-01") && at > 0)
        .map(({ key, at }) => (
          <span key={key} className="year-mark" style={{ left: `${at}%` }} />
        ))}
      <span className="year-mark is-today" style={{ left: `${line.at(0)}%` }} />
      {children}
    </span>
  );
}

/** One customer's bills; a taller bar is a larger bill, a coloured one is unpaid. */
export function BillBars({ bills, line, fullBar }) {
  // Unpaid bills are drawn last, so nothing of the same week covers them.
  const inOrder = [...bills.filter((bill) => !bill.band), ...bills.filter((bill) => bill.band)];
  return (
    <Year line={line}>
      {inOrder.map((bill) => (
        <i
          key={bill._id}
          className={bill.band && `is-${bill.band}`}
          title={`${bill.invoiceNumber}: ${formatCurrency(bill.total)}, ${formatRecentDate(bill.invoiceDate)}${
            bill.band ? ", unpaid" : ""
          }`}
          style={{
            left: `${line.at(bill.days)}%`,
            height: `${Math.min(100, (bill.total / fullBar) * 100)}%`,
          }}
        />
      ))}
    </Year>
  );
}

/** What the customers in the list were billed, month by month, and still owe. */
export function CustomerTotal({ rows, line }) {
  const months = billedByMonth(rows, line);
  const most = Math.max(1, ...months.map((month) => month.total));
  const unpaid = rows.flatMap((row) => row.unpaid);
  const old = unpaid.filter((bill) => bill.band === "over");

  return (
    <section className="lines-total" aria-label="Billed to these customers">
      <div>
        <p className="figure">{formatCurrency(sumTotals(months))}</p>
        <p className="muted">billed in 12 months, with GST</p>
      </div>
      <Year line={line}>
        {months
          .filter((month) => month.total > 0)
          .map((month) => (
            <span
              key={month.key}
              className="year-month"
              title={`${monthTitle(month.key)}: ${formatCurrency(month.total)}`}
              style={{ left: `${month.at}%`, width: `${month.width}%`, height: `${(month.total / most) * 100}%` }}
            >
              {month.unpaid.map(({ id, amount }) => (
                <b key={id} className={`is-${id}`} style={{ flex: amount }} />
              ))}
              {month.paid > 0 && <b style={{ flex: month.paid }} />}
            </span>
          ))}
      </Year>
      <dl className="lines-notes">
        {unpaid.length > 0 && (
          <div>
            <dt className="is-60">To collect</dt>
            <dd>{formatCurrency(sumTotals(unpaid))}</dd>
          </div>
        )}
        {old.length > 0 && (
          <div>
            <dt className="is-over">Over 90 days</dt>
            <dd>{formatCurrency(sumTotals(old))}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}

export function CustomerAxis({ line }) {
  return (
    <div className="lines-axis" aria-hidden="true">
      <span>Customer and their bills</span>
      <span className="year lines-plot">
        {line.labels.map(({ key, at, text, isClose }) => (
          <small key={key} className={isClose ? "is-close" : undefined} style={{ left: `${at}%` }}>
            {text}
          </small>
        ))}
        <small className="is-late" style={{ left: `${line.at(-QUIET_DAYS)}%`, right: `${100 - line.at(0)}%` }}>
          {plural(QUIET_DAYS, "day")}
        </small>
      </span>
      <span className="lines-figure lines-roomy">Last bill</span>
      <span className="lines-figure lines-wide">Billed</span>
      <span className="lines-figure">Owes</span>
    </div>
  );
}
