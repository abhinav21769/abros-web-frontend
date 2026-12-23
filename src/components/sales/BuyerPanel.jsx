import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { plural } from "../../utils/billList";
import { changeNote, comparedMonths } from "../../utils/buyerList";
import { monthTitle } from "../../utils/dashboardData";
import { formatCurrency } from "../../utils/gstReport";
import { shareOf, sumMonths } from "../../utils/salesList";

const SHOWN = 8;

/** What they bought in the last three full months, held against the three before. */
function Compared({ row }) {
  const { recent, earlier } = comparedMonths();
  const percent = Math.round(Math.abs(row.change) * 100);
  const before = formatCurrency(row.earlier);
  return (
    <>
      <p className={row.is.less ? "is-warning" : undefined}>
        <b>
          {row.recent > 0 ? formatCurrency(row.recent) : "Nothing"} from {recent}
        </b>
      </p>
      <p className="muted">
        {changeNote(row.change) === "steady"
          ? `About the same as the ${before} of ${earlier}.`
          : `${row.change < 0 ? "Down" : "Up"} ${percent}% from ${before} in ${earlier}.`}
      </p>
    </>
  );
}

/** One medicine on the twelve months of the year, with how many units they bought in each. */
function Medicine({ medicine, year, period, onLeave }) {
  const { id, name, months, stopped, lastBought } = medicine;
  const most = Math.max(...months.map(({ units }) => units));
  const bought = sumMonths(months, period);
  const inWords = year.months
    .filter(({ index }) => months[index].units > 0)
    .map(({ index, name: month }) => `${month} ${months[index].units}`)
    .join(", ");

  return (
    <li>
      <Link
        to={`/product-sales?view=sold.${encodeURIComponent(id)}`}
        // Opens the same year there.
        state={{ list: { also: { fy: year.fy } } }}
        onClick={onLeave}
        className={`${stopped ? "is-stopped" : ""} ${period ? "has-period" : ""}`}
      >
        <span className="buys-name">
          <span>{name}</span>{" "}
          {bought.units > 0 ? <b>{formatCurrency(bought.value)}</b> : <small>last bought {monthTitle(lastBought)}</small>}
        </span>
        <span className="buys-year" role="img" aria-label={inWords ? `Units: ${inWords}` : "None this year"}>
          {year.months.map(({ key, index, title, current, begun }) => {
            const { units, free, value } = months[index];
            return (
              <span
                key={key}
                className={`${period?.has(index) ? "is-on" : ""} ${current ? "is-current" : ""}`}
                title={
                  units > 0
                    ? `${title}: ${plural(units, "unit")}${free > 0 ? `, ${free} of them free` : ""}, ${formatCurrency(value)}${current ? " so far" : ""}`
                    : undefined
                }
              >
                <i style={{ height: units > 0 ? `${Math.max(12, (units / most) * 100)}%` : 0 }} />
                <small>{units > 0 ? units : begun && "·"}</small>
              </span>
            );
          })}
        </span>
      </Link>
    </li>
  );
}

/**
 * What one customer buys, beside the list or over it when there is no room beside.
 * `whole` is what all customers bought. `onLeave` is called before a link here
 * leaves the page.
 */
export default function BuyerPanel({ row, year, period, whole, onLeave, onBack }) {
  const [every, setEvery] = useState(false);
  const { id, name, contact, address, total } = row;

  const inPeriod = (medicine) => sumMonths(medicine.months, period);
  const best = (list) => [...list].sort((a, b) => inPeriod(b).value - inPeriod(a).value);
  // One they stopped buying is worth a line even if that was before this year.
  const stopped = best(row.stopped.filter((medicine) => !period || inPeriod(medicine).units > 0));
  const still = best(row.medicines.filter((medicine) => !medicine.stopped && inPeriod(medicine).units > 0));
  const shown = every ? still : still.slice(0, SHOWN);

  const lines = (medicines) => (
    <ul className="buys">
      {medicines.map((medicine) => (
        <Medicine key={medicine.id} medicine={medicine} year={year} period={period} onLeave={onLeave} />
      ))}
    </ul>
  );

  return (
    <article className="record sold-panel buys-panel" aria-label={name}>
      <header>
        {onBack && (
          <button type="button" className="icon-btn" onClick={onBack} aria-label="Back to the list">
            <ArrowLeft size={20} />
          </button>
        )}
        <div>
          <p className="muted">{row.deleted ? "Deleted from the customers" : address}</p>
          <h2>{name}</h2>
        </div>
      </header>

      <div className="record-total is-beside">
        <p className="figure">{formatCurrency(total.value)}</p>
        <p className="muted">
          {total.units === 0
            ? "nothing since 1 April"
            : row.narrowed
              ? "for what you searched"
              : `${shareOf(total.value, whole)} of all sales`}
        </p>
      </div>

      {(row.change != null || !row.deleted) && (
        <div className="sold-stock">
          {row.change != null && <Compared row={row} />}
          {!row.deleted && (
            <p className="buys-links">
              <Link to={`/customers?view=people.${id}`} onClick={onLeave}>
                See their bills
              </Link>
              {contact && <a href={`tel:${contact}`}>Call {contact}</a>}
            </p>
          )}
        </div>
      )}

      {stopped.length + still.length > 0 ? (
        <div className="buys-months" aria-hidden="true">
          <span>Units each month</span>
          <span className="buys-year">
            {year.months.map(({ key, index, name: month, current }) => (
              <small key={key} className={period?.has(index) ? "is-on" : current ? "is-now" : undefined}>
                {month[0]}
              </small>
            ))}
          </span>
        </div>
      ) : (
        period && <p className="sold-pending muted">They bought nothing in the months you picked.</p>
      )}
      {stopped.length > 0 && (
        <>
          <h3 className="is-warning">Stopped buying</h3>
          {lines(stopped)}
        </>
      )}
      {still.length > 0 && (
        <>
          <h3>
            {stopped.length > 0 ? "Still buying" : year.isNow ? "Buys" : "Bought"}{" "}
            <span>{plural(still.length, "medicine")}</span>
          </h3>
          {lines(shown)}
        </>
      )}
      {still.length > shown.length && (
        <button type="button" className="text-btn buys-more" onClick={() => setEvery(true)}>
          Show all {still.length}
        </button>
      )}
    </article>
  );
}
