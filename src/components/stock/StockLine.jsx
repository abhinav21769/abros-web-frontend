import { expiryTone, monthTitle, NEAR_EXPIRY_DAYS } from "../../utils/dashboardData";
import { formatCalendarDate } from "../../utils/dateUtils";
import { formatCurrency } from "../../utils/gstReport";
import { placeOnLine, stockValue, yearMarks } from "../../utils/stockList";

/**
 * The line all batches share: stock that has expired, then the days from today to
 * `months` ahead. The total, the axis and every row draw it at the same width, so
 * what expires together lines up down the page. The figures are all in the text
 * beside it, so it is hidden from screen readers.
 */
function Line({ months, past, children }) {
  return (
    <span className="line lines-plot" aria-hidden="true">
      <span className="line-past">{past}</span>
      <span className="line-ahead">
        <span className="line-near" style={{ width: `${placeOnLine(NEAR_EXPIRY_DAYS, months)}%` }} />
        {yearMarks(months)
          .filter((mark) => mark.isYear)
          .map((mark) => (
            <span key={mark.key} className="line-year" style={{ left: `${mark.at}%` }} />
          ))}
        {children}
      </span>
    </span>
  );
}

/** One medicine's batches; a taller bar holds more units. */
export function BatchBars({ held, months, fullBar }) {
  const bar = (batch) => (
    <i
      key={batch.id}
      className={expiryTone(batch.expiryDate)}
      title={`${batch.batchNumber || "No batch number"}: ${batch.quantity.toLocaleString("en-IN")} units, ${
        batch.expired ? "expired" : "expires"
      } ${formatCalendarDate(batch.expiryDate)}`}
      style={{
        height: `${Math.min(100, (batch.quantity / fullBar) * 100)}%`,
        left: batch.expired ? undefined : `${placeOnLine(batch.days, months)}%`,
      }}
    />
  );
  return (
    <Line months={months} past={held.filter((batch) => batch.expired).map(bar)}>
      {held.filter((batch) => !batch.expired && batch.days != null).map(bar)}
    </Line>
  );
}

/** What the medicines in the list are worth, and when that stock expires. */
export function StockTotal({ rows, months }) {
  const value = stockValue(rows, months);
  const top = Math.max(value.expired, ...value.months.map((month) => month.value), 1);
  const height = (amount) => `${(amount / top) * 100}%`;

  return (
    <section className="lines-total" aria-label="Value of this stock">
      <div>
        <p className="figure">{formatCurrency(value.total)}</p>
        <p className="muted">at purchase rate, by month of expiry</p>
      </div>
      <Line
        months={months}
        past={value.expired > 0 && <i className="is-expired" style={{ height: height(value.expired) }} />}
      >
        {value.months
          .filter((month) => month.value > 0)
          .flatMap((month) => {
            const title = `${monthTitle(month.key)}: ${formatCurrency(month.value)}`;
            const left = `${month.at}%`;
            return [
              <i key={month.key} title={title} style={{ left, height: height(month.value) }} />,
              month.near > 0 && (
                <i
                  key={`${month.key}-near`}
                  className="is-near"
                  title={title}
                  style={{ left, height: height(month.near) }}
                />
              ),
            ];
          })}
      </Line>
      <dl className="lines-notes">
        {value.near > 0 && (
          <div>
            <dt className="is-near">Within {NEAR_EXPIRY_DAYS} days</dt>
            <dd>{formatCurrency(value.near)}</dd>
          </div>
        )}
        {value.expired > 0 && (
          <div>
            <dt className="is-expired">Expired</dt>
            <dd>{formatCurrency(value.expired)}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}

export function StockAxis({ months }) {
  return (
    <div className="lines-axis" aria-hidden="true">
      <span>Medicine and its batches</span>
      <span className="line lines-plot">
        <span className="line-past">Expired</span>
        <span className="line-ahead">
          <small>Today</small>
          {yearMarks(months)
            // Leaves room for "Today", and for the last label to end inside the line.
            .filter((mark) => mark.at > 22 && mark.at < 95)
            .map((mark) => (
              <small key={mark.key} className="is-mark" style={{ left: `${mark.at}%` }}>
                {mark.label}
              </small>
            ))}
        </span>
      </span>
      <span className="lines-figure">To sell</span>
      <span className="lines-figure lines-roomy">MRP</span>
      <span className="lines-figure lines-wide">PTR</span>
    </div>
  );
}
