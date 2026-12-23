import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { plural } from "../../utils/billList";
import { monthName, monthTitle } from "../../utils/dashboardData";
import { formatCurrency } from "../../utils/gstReport";
import { batchesSold, buyersOf, roughly, sumMonths } from "../../utils/salesList";

const BUYERS_SHOWN = 5;
const count = (value) => value.toLocaleString("en-IN");

function shareOf(value, whole) {
  const share = whole > 0 ? (value / whole) * 100 : 0;
  return share < 1 ? "under 1%" : `${Math.round(share)}%`;
}

function howItSells({ is, lastSold, monthly, counted }) {
  if (is.quiet) {
    return lastSold ? `Nobody has bought it since ${monthTitle(lastSold)}.` : "Nobody has bought it since 1 April.";
  }
  if (monthly === 0) return "";
  const units = Math.round(monthly);
  const [from, to] = [counted[0], counted.at(-1)].map(monthName);
  return `${units === 0 ? "Less than 1 unit sells" : `About ${plural(units, "unit")} ${units === 1 ? "sells" : "sell"}`} in a month, going by ${
    from === to ? from : `${from} to ${to}`
  }.`;
}

function Stock({ row, onLeave }) {
  const { id, inStock, lasts, is } = row;
  return (
    <div className="sold-stock">
      <p className={is.low || is.quiet ? "is-warning" : undefined}>
        <b>{inStock > 0 ? `${plural(inStock, "unit")} in stock` : "None left in stock"}</b>
        {inStock > 0 && lasts != null && `, enough for ${roughly(lasts)}`}
      </p>
      <p className="muted">
        {howItSells(row)}{" "}
        <Link to={`/inventory?view=stock.${id}`} onClick={onLeave}>
          See the stock
        </Link>
      </p>
    </div>
  );
}

function Figures({ sold }) {
  return (
    <>
      <td>{sold.bills}</td>
      <td>{count(sold.quantity)}</td>
      <td>{sold.free > 0 && count(sold.free)}</td>
      <td>{formatCurrency(sold.value)}</td>
    </>
  );
}

const None = () => (
  <td colSpan={4} className="muted">
    None
  </td>
);

function Months({ row, year, period }) {
  // A bill can be dated ahead, so a month that sold counts as well as one that began.
  const shown = (months) =>
    months.filter(({ index, begun }) => begun || row.months[index].units > 0);
  return (
    <table className="sold-months">
      <thead>
        <tr>
          <th scope="col">Month</th>
          <th scope="col">Bills</th>
          <th scope="col">Units</th>
          <th scope="col">Free</th>
          <th scope="col">Sold</th>
        </tr>
      </thead>
      {year.quarters
        .filter(({ months }) => shown(months).length > 0)
        .map(({ key, months, short }) => {
          const sum = sumMonths(row.months, new Set(months.map(({ index }) => index)));
          return (
            <tbody key={key}>
              {sum.units > 0 &&
                shown(months).map(({ key: month, index, name, current }) => (
                  <tr key={month} className={period?.has(index) ? "is-on" : undefined}>
                    <th scope="row">
                      {name} {current && <small>so far</small>}
                    </th>
                    {row.months[index].units > 0 ? <Figures sold={row.months[index]} /> : <None />}
                  </tr>
                ))}
              <tr className="is-sum">
                <th scope="row">{short}</th>
                {sum.units > 0 ? <Figures sold={sum} /> : <None />}
              </tr>
            </tbody>
          );
        })}
    </table>
  );
}

function Buyers({ buyers, onLeave }) {
  return (
    <>
      <h3>
        Who buys it{" "}
        <span>
          {buyers.length > BUYERS_SHOWN
            ? `${BUYERS_SHOWN} of ${plural(buyers.length, "customer")}`
            : plural(buyers.length, "customer")}
        </span>
      </h3>
      <ul className="sold-lines">
        {buyers.slice(0, BUYERS_SHOWN).map(({ id, name, deleted, units, value }, index) => {
          const line = (
            <>
              <span>{name}</span>
              <small>{plural(units, "unit")}</small>
              <b>{formatCurrency(value)}</b>
            </>
          );
          return (
            <li key={id || index}>
              {deleted ? (
                <span>{line}</span>
              ) : (
                <Link to={`/customers?view=people.${id}`} onClick={onLeave}>
                  {line}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Batches({ batches, isNow }) {
  return (
    <>
      <h3>By batch</h3>
      <ul className="sold-lines">
        {batches.map(({ number, units, value, left, expired }) => (
          <li key={number}>
            <span>
              {number ? <span className="code">{number}</span> : <span>No batch number</span>}
              <small>
                {[
                  units > 0 ? `${count(units)} sold` : "none sold",
                  isNow && (left > 0 ? `${count(left)} ${expired ? "expired" : "left"}` : "none left"),
                ]
                  .filter(Boolean)
                  .join(", ")}
              </small>
              <b>{value > 0 && formatCurrency(value)}</b>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Stands in for something that is still loading, or could not be loaded. */
function Pending({ what, error, onRetry }) {
  return error ? (
    <div className="sold-pending" role="alert">
      <p className="muted">
        The {what} could not be loaded. {error}
      </p>
      <button type="button" className="text-btn" onClick={onRetry}>
        Try again
      </button>
    </div>
  ) : (
    <p className="sold-pending muted">Loading {what}…</p>
  );
}

/**
 * One medicine's year beside the list, or over it when there is no room beside.
 * `whole` is what all medicines sold. `stock` and `customers` are what `useRecords`
 * returned for them: they can still be on their way. `onLeave` is called before a
 * link here leaves the page.
 */
export default function SalesPanel({ row, year, period, whole, stock, customers, onLeave, onBack }) {
  const { name, medicine, total } = row;
  const batches = batchesSold(row).filter(({ units }) => year.isNow || units > 0);
  const sold = total.units > 0;

  return (
    <article className="record sold-panel" aria-label={name}>
      <header>
        {onBack && (
          <button type="button" className="icon-btn" onClick={onBack} aria-label="Back to the list">
            <ArrowLeft size={20} />
          </button>
        )}
        <div>
          <p className="muted">
            {row.deleted
              ? "Deleted from the inventory"
              : [medicine?.manufacturer, medicine?.packagingType].filter(Boolean).join(", ")}
          </p>
          <h2>{name}</h2>
        </div>
      </header>

      <div className="record-total is-beside">
        <p className="figure">{formatCurrency(total.value)}</p>
        <p className="muted">
          {sold
            ? `on ${plural(total.bills, "bill")}, ${shareOf(total.value, whole)} of all sales`
            : "not sold since 1 April"}
        </p>
      </div>

      {year.isNow &&
        (medicine ? (
          <Stock row={row} onLeave={onLeave} />
        ) : (
          !row.deleted && <Pending what="stock" error={stock.error} onRetry={stock.retry} />
        ))}

      {sold && (
        <>
          <Months row={row} year={year} period={period} />
          {customers.items ? (
            <Buyers buyers={buyersOf(customers.items, row.id)} onLeave={onLeave} />
          ) : (
            <Pending what="customers" error={customers.error} onRetry={customers.retry} />
          )}
          {batches.length > 1 && <Batches batches={batches} isNow={year.isNow} />}
        </>
      )}
    </article>
  );
}
