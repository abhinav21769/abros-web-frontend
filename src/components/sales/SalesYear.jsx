import { plural } from "../../utils/billList";
import { formatCurrency } from "../../utils/gstReport";
import { halfOf, sumMonths } from "../../utils/salesList";

const count = (value) => value.toLocaleString("en-IN");
const show = (measure, value) => (measure === "value" ? formatCurrency(value) : count(value));
const isOn = (period, months) => Boolean(period) && months.every(({ index }) => period.has(index));

/**
 * The financial year every row shares: a bar for each month, and each quarter's
 * total above its three. The tallest month fills the height, so a row shows when
 * a medicine sells and not how much. With `onPick` the months and quarters are
 * buttons; without it the whole year is only a drawing.
 */
function Year({ year, values, measure, period, onPick }) {
  const most = Math.max(...values);
  const Part = onPick ? "button" : "span";

  const button = (months, title, value) =>
    onPick && {
      type: "button",
      "aria-label": `${title}, ${show(measure, value)}`,
      "aria-pressed": isOn(period, months),
      disabled: value === 0 && !isOn(period, months),
      onClick: () => onPick(months, title),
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

/** One medicine's year. */
export function SalesBars({ row, measure, ...shared }) {
  return <Year values={row.months.map((month) => month[measure])} measure={measure} {...shared} />;
}

/**
 * What the medicines in the list sold together. Picking a month or a quarter of
 * it limits the whole list to that. `beside` stands next to it on a phone.
 */
export function SalesTotal({ rows, year, measure, picked, period, onPick, beside }) {
  const values = year.months.map(({ index }) =>
    rows.reduce((sum, row) => sum + row.months[index][measure], 0),
  );
  const sold = rows.map((row) => sumMonths(row.months, period)[measure]);
  const half = halfOf(sold);
  const when = picked ? `in ${picked.title}` : year.isNow ? "since 1 April" : `in ${year.label}`;

  return (
    <section className="lines-total" aria-label="Sales of these medicines">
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
        period={period}
        onPick={(months, title) =>
          onPick(title === picked?.title ? null : { title, months: months.map(({ index }) => index) })
        }
      />
      {beside ? (
        <div className="lines-notes">{beside}</div>
      ) : (
        <dl className="lines-notes">
          {half > 0 && half < rows.length && (
            <div>
              <dt>Half of it comes from</dt>
              <dd>{plural(half, "medicine")}</dd>
            </div>
          )}
        </dl>
      )}
    </section>
  );
}

export function SalesAxis({ year, picked, period }) {
  const on = (months) => (months.some(({ index }) => period?.has(index)) ? "is-on" : "");
  return (
    <div className="lines-axis" aria-hidden="true">
      <span>Medicine and its sales</span>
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
      {year.isNow && <span className="lines-figure lines-roomy">In stock</span>}
      <span className="lines-figure lines-wide">Customers</span>
      <span className={`lines-figure ${picked ? "is-on" : ""}`}>
        {!picked
          ? "Sold"
          : picked.months.length === 1
            ? year.months[picked.months[0]].name
            : year.quarters[picked.months[0] / 3].short}
      </span>
    </div>
  );
}
