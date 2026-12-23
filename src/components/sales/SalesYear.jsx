import { plural } from "../../utils/billList";
import { formatCurrency } from "../../utils/gstReport";
import { halfOf, sumMonths } from "../../utils/salesList";

const count = (value) => value.toLocaleString("en-IN");
const show = (measure, value) => (measure === "value" ? formatCurrency(value) : count(value));
const isOn = (period, months) => Boolean(period) && months.every(({ index }) => period.has(index));

/**
 * The financial year every row shares: a bar for each month, and each quarter's
 * total above its three. The tallest month fills the height, so a row shows when
 * something sells and not how much. With `onPick` the months and quarters are
 * buttons that pick a period, or undo it when it is the `picked` one already;
 * without it the whole year is only a drawing.
 */
export function Year({ year, values, measure = "value", picked, period, onPick }) {
  const most = Math.max(...values);
  const Part = onPick ? "button" : "span";

  const button = (months, title, value) =>
    onPick && {
      type: "button",
      "aria-label": `${title}, ${show(measure, value)}`,
      "aria-pressed": isOn(period, months),
      disabled: value === 0 && !isOn(period, months),
      onClick: () =>
        onPick(title === picked?.title ? null : { title, months: months.map(({ index }) => index) }),
    };

  return (
    <span
      className={`fy lines-plot ${period ? "has-period" : ""}`}
      {...(onPick ? { role: "group", "aria-label": "Show one month or quarter" } : { "aria-hidden": true })}
    >
      {year.quarters.map(({ key, months, title }) => {
        const total = months.reduce((sum, { index }) => sum + values[index], 0);
        return (
          <span key={key} className="fy-quarter">
            <Part
              className={`fy-sum ${isOn(period, months) ? "is-on" : ""}`}
              title={onPick && total > 0 ? title : undefined}
              {...button(months, title, total)}
            >
              {total > 0 && show(measure, total)}
            </Part>
            <span className="fy-months">
              {months.map((month) => {
                const value = values[month.index];
                const so = month.current ? " so far" : "";
                return (
                  <Part
                    key={month.key}
                    className={`fy-month ${isOn(period, [month]) ? "is-on" : ""} ${month.current ? "is-current" : ""}`}
                    title={value > 0 ? `${month.title}: ${show(measure, value)}${so}` : undefined}
                    {...button([month], month.title, value)}
                  >
                    {value > 0 && <i style={{ height: `${(value / most) * 100}%` }} />}
                  </Part>
                );
              })}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** The year of one row. */
export function SalesBars({ row, measure = "value", ...shared }) {
  return <Year values={row.months.map((month) => month[measure])} measure={measure} {...shared} />;
}

/**
 * What all rows in the list make together. Picking a month or a quarter of it
 * limits the whole list to that. `label` says what the rows are and `noun` is what
 * one of them is called. `beside` stands next to it on a phone.
 */
export function SalesTotal({ rows, label, noun, year, measure = "value", picked, period, onPick, beside }) {
  const values = year.months.map(({ index }) =>
    rows.reduce((sum, row) => sum + row.months[index][measure], 0),
  );
  const sold = rows.map((row) => sumMonths(row.months, period)[measure]);
  const half = halfOf(sold);
  const when = picked ? `in ${picked.title}` : year.isNow ? "since 1 April" : `in ${year.label}`;

  return (
    <section className="lines-total" aria-label={label}>
      <div>
        <p className="figure">
          {show(
            measure,
            sold.reduce((sum, value) => sum + value, 0),
          )}
        </p>
        <p className="muted">
          {measure === "value" ? `sold ${when}, before GST` : `units ${when}, with free ones`}
        </p>
        <p className="sold-back">
          {picked && (
            <button type="button" className="text-btn" onClick={() => onPick(null)}>
              Back to the whole year
            </button>
          )}
        </p>
      </div>
      <Year
        year={year}
        values={values}
        measure={measure}
        picked={picked}
        period={period}
        onPick={onPick}
      />
      {beside ? (
        <div className="lines-notes">{beside}</div>
      ) : (
        <dl className="lines-notes">
          {half > 0 && half < rows.length && (
            <div>
              <dt>Half of it comes from</dt>
              <dd>{plural(half, noun)}</dd>
            </div>
          )}
        </dl>
      )}
    </section>
  );
}

/** The names above the columns: `name` of the first, `sum` of the last, and the others as children. */
export function SalesAxis({ year, picked, period, name, sum, children }) {
  const on = (months) => (months.some(({ index }) => period?.has(index)) ? "is-on" : "");
  return (
    <div className="lines-axis" aria-hidden="true">
      <span>{name}</span>
      <span className="fy lines-plot">
        {year.quarters.map(({ key, months, short }) => (
          <span key={key} className="fy-quarter">
            <span className="fy-names">
              {months.map((month) => (
                <small key={month.key} className={on([month])}>
                  {month.short}
                </small>
              ))}
            </span>
            <small className={`fy-range ${on(months)}`}>{short}</small>
          </span>
        ))}
      </span>
      {children}
      <span className={`lines-figure ${picked ? "is-on" : ""}`}>
        {!picked
          ? sum
          : picked.months.length === 1
            ? year.months[picked.months[0]].name
            : year.quarters[picked.months[0] / 3].short}
      </span>
    </div>
  );
}
