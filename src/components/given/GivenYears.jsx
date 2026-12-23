import { formatGiven } from "../../utils/givenList";

/**
 * A row of months for each financial year, all on one scale. A month or a year is
 * a button that picks it, or undoes that when it is the `picked` one already.
 */
export default function GivenYears({ years, picked, onPick }) {
  const most = Math.max(...years.flatMap(({ months }) => months.map(({ amount }) => amount)));
  const onlyMonth = picked?.months.length === 1 && picked.months[0].slice(5);

  const button = ({ title, count, amount }, months) => {
    const isOn = picked?.title === title;
    return {
      type: "button",
      title: count > 0 ? `${title}: ${formatGiven(amount)}` : undefined,
      "aria-label": `${title}, ${formatGiven(amount)}`,
      "aria-pressed": isOn,
      disabled: count === 0 && !isOn,
      onClick: () => onPick(isOn ? null : { title, months }),
    };
  };

  return (
    <div
      className={`given-years ${picked ? "has-period" : ""} ${years.length === 1 ? "is-single" : ""}`}
      role="group"
      aria-label="Show one month or year"
    >
      {years.map((year) => (
        <div key={year.fy} className="given-year">
          <button className="given-sum" {...button(year, year.months.map(({ key }) => key))}>
            <span>{year.label}</span>
            <b>{formatGiven(year.amount)}</b>
          </button>
          <span className="given-months">
            {year.months.map((month) => (
              <button
                key={month.key}
                className={`given-month ${picked?.months.includes(month.key) ? "is-on" : ""}`}
                {...button(month, [month.key])}
              >
                {month.count > 0 && <i style={{ height: `${(month.amount / (most || 1)) * 100}%` }} />}
              </button>
            ))}
          </span>
        </div>
      ))}
      <div className="given-year is-names" aria-hidden="true">
        <span className="given-months">
          {years[0].months.map(({ key, short }) => (
            <small key={key} className={onlyMonth === key.slice(5) ? "is-on" : ""}>
              {short}
            </small>
          ))}
        </span>
      </div>
    </div>
  );
}
