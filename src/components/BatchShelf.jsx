import { addMonths, expiryTone, monthKey, monthTitle } from "../utils/dashboardData";
import { daysUntil } from "../utils/dashboardMetrics";
import { formatCalendarDate } from "../utils/dateUtils";
import { isBatchExpired } from "../utils/invoiceStock";

const MONTHS_SHOWN = 24;
const DAYS_SHOWN = MONTHS_SHOWN * 30.44;

const place = (expiryDate) =>
  Math.min(100, Math.max(0, ((daysUntil(expiryDate) ?? 0) / DAYS_SHOWN) * 100));

/**
 * Every batch of one medicine on the same two-year line, starting today. With
 * `onPick`, a click chooses a batch; `isPickable` says which ones may be chosen.
 */
export default function BatchShelf({ medicine, selected, onPick, isPickable = () => true }) {
  const batches = medicine.batches?.length > 0 ? medicine.batches : [medicine];
  const inOrder = [...batches].sort((a, b) => new Date(a.expiryDate) - new Date(b.expiryDate));
  const shortTitle = (months) =>
    monthTitle(addMonths(monthKey(), months)).replace(/^(\w{3})\w*/, "$1");

  return (
    <div className="shelf">
      <div className="shelf-axis" aria-hidden="true">
        <span>Today</span>
        <span>{shortTitle(MONTHS_SHOWN / 2)}</span>
        <span>{shortTitle(MONTHS_SHOWN)}</span>
      </div>
      <ul>
        {inOrder.map((batch, index) => {
          const at = place(batch.expiryDate);
          const inside = at > 60;
          const row = (
            <>
              <span className="code">{batch.batchNumber || "No batch no."}</span>
              <span className={`shelf-track ${expiryTone(batch.expiryDate)}`}>
                <i style={{ width: `${at}%` }} />
                <small
                  className={inside ? "is-inside" : ""}
                  style={inside ? { right: `${100 - at}%` } : { left: `${at}%` }}
                >
                  {isBatchExpired(batch) && "Expired "}
                  {formatCalendarDate(batch.expiryDate) || "No expiry date"}
                </small>
              </span>
              <span className="row-num">
                {Number(batch.quantity) > 0
                  ? `${Number(batch.quantity).toLocaleString("en-IN")} units`
                  : "Empty"}
              </span>
            </>
          );
          return (
            <li key={batch._id || index}>
              {onPick ? (
                <button
                  type="button"
                  className="shelf-row"
                  // The keyboard has the line's own batch field for this.
                  tabIndex={-1}
                  aria-pressed={batch.batchNumber === selected}
                  disabled={!isPickable(batch)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onPick(batch.batchNumber)}
                >
                  {row}
                </button>
              ) : (
                <div className="shelf-row">{row}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
