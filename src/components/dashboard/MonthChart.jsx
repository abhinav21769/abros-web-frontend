import { useRef, useState } from "react";
import useMediaQuery from "../../hooks/useMediaQuery";
import { monthTitle } from "../../utils/dashboardData";
import { formatCurrency } from "../../utils/gstReport";

const TOUCH_QUERY = "(max-width: 767px), (hover: none)";

const describe = (column) => {
  if (column.kind === "sold") return "before GST";
  const count = column.batches.length;
  if (count === 0) return "nothing expires";
  return `${count} ${count === 1 ? "batch" : "batches"}, at cost`;
};

function MonthTable({ caption, rows, none }) {
  return (
    <table>
      <caption>{caption}</caption>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <th scope="row">{row.title}</th>
            <td>{row.value > 0 ? formatCurrency(row.value) : none}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * The financial year's sales up to today and the stock that expires after it,
 * on one line of months. Each bar opens what it is made of.
 */
export default function MonthChart({ data, onOpen }) {
  const { months, expired, ahead, sold, expiring } = data;
  const touch = useMediaQuery(TOUCH_QUERY);
  const [asTable, setAsTable] = useState(false);
  const [active, setActive] = useState(null);
  const today = months.length;
  const [tabStop, setTabStop] = useState(today);
  const bars = useRef([]);
  const plot = useRef(null);

  const columns = [...months, expired, ...ahead];
  const last = columns.length - 1;
  const highest = Math.max(...columns.map((c) => c.value), 1);
  const best = months.reduce((a, b) => (b.value > a.value ? b : a));
  const hasLabel = (c) =>
    c.value > 0 && (c.kind === "sold" ? c === best || c.current : c.kind === "expires" && c.near > 0);
  // A phone has no hover, so it always describes one month under the chart.
  const shown = active ?? (touch ? today : null);
  const column = shown == null ? null : columns[shown];

  const onKeyDown = (e) => {
    const next = {
      ArrowRight: Math.min(last, tabStop + 1),
      ArrowLeft: Math.max(0, tabStop - 1),
      Home: 0,
      End: last,
    }[e.key];
    if (next == null) return;
    e.preventDefault();
    setTabStop(next);
    bars.current[next]?.focus();
  };

  const pickByTouch = (e) => {
    if (!touch) return;
    const box = plot.current.getBoundingClientRect();
    const at = Math.floor(((e.clientX - box.left) / box.width) * columns.length);
    setActive(Math.min(last, Math.max(0, at)));
  };

  return (
    <section className="months" aria-labelledby="months-title">
      <h2 id="months-title" className="sr-only">
        Sales and stock expiry by month
      </h2>
      <div className="months-heads">
        <div>
          <b className="months-key">{formatCurrency(sold)}</b>
          <span>sold since 1 April, before GST</span>
        </div>
        <div className="is-middle">
          <b className={expired.value > 0 ? "is-danger" : ""}>{formatCurrency(expired.value)}</b>
          <span>of stock already expired</span>
        </div>
        <div className="is-end">
          <b className="months-key">{formatCurrency(expiring)}</b>
          <span>of stock expires by {monthTitle(ahead.at(-1).id)}, at cost</span>
        </div>
      </div>

      {asTable ? (
        <div className="months-tables">
          <MonthTable caption="Sold, before GST" rows={months} none="None" />
          <MonthTable caption="Stock that expires, at cost" rows={[expired, ...ahead]} none="None" />
        </div>
      ) : (
        <div
          className="months-plot"
          ref={plot}
          role="group"
          aria-label="Months. Use the left and right arrow keys to move between them."
          onKeyDown={onKeyDown}
          onPointerDown={pickByTouch}
          onPointerMove={(e) => e.buttons > 0 && pickByTouch(e)}
          onPointerLeave={() => !touch && setActive(null)}
        >
          {columns.map((c, i) => (
            <button
              type="button"
              key={`${c.kind}-${c.id}`}
              ref={(el) => {
                bars.current[i] = el;
              }}
              tabIndex={i === tabStop ? 0 : -1}
              className={`month is-${c.kind}${shown === i ? " is-shown" : ""}${c.value > 0 ? "" : " is-empty"}`}
              aria-label={`${c.title}, ${formatCurrency(c.value)}, ${describe(c)}`}
              aria-disabled={c.value > 0 ? undefined : true}
              onPointerEnter={() => !touch && setActive(i)}
              onFocus={() => {
                setTabStop(i);
                setActive(i);
              }}
              onBlur={() => !touch && setActive(null)}
              onClick={() => !touch && c.value > 0 && onOpen(c)}
            >
              <span className="month-bar" style={{ height: `${(c.value / highest) * 100}%` }}>
                {hasLabel(c) && shown !== i && <em>{formatCurrency(c.value).replace("₹", "")}</em>}
                {c.kind === "expires" ? (
                  <>
                    <i className="is-later" style={{ flexGrow: c.value - c.near }} />
                    <i className="is-near" style={{ flexGrow: c.near }} />
                  </>
                ) : (
                  <i />
                )}
                {shown === i && !touch && (
                  <span
                    className={`month-tip${i < 2 ? " is-left" : ""}${i > last - 2 ? " is-right" : ""}`}
                  >
                    <b>{formatCurrency(c.value)}</b>
                    {c.title}
                    <br />
                    {describe(c)}
                  </span>
                )}
              </span>
              <small>{c.label}</small>
            </button>
          ))}
        </div>
      )}

      {touch && !asTable && (
        <div className="months-readout" aria-live="polite">
          <span>
            <b>{column.title}</b>
            <small>
              {formatCurrency(column.value)}, {describe(column)}
            </small>
          </span>
          {column.value > 0 && (
            <button type="button" className="text-btn" onClick={() => onOpen(column)}>
              Open
            </button>
          )}
        </div>
      )}

      <div className="months-foot">
        {!asTable && (
          <ul className="months-legend">
            <li className="is-sold">Sold</li>
            <li className="is-expired">Expired</li>
            <li className="is-near">Expires within 180 days</li>
            <li className="is-later">Expires later</li>
          </ul>
        )}
        <button type="button" className="text-btn" onClick={() => setAsTable(!asTable)}>
          {asTable ? "Show as chart" : "Show as table"}
        </button>
      </div>
    </section>
  );
}
