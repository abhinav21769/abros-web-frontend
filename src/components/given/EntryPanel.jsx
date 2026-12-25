import { ArrowLeft, Plus } from "lucide-react";
import { useCanEdit } from "../../context/AuthContext";
import { formatCalendarDate } from "../../utils/dateUtils";
import { formatGiven, givenSince, sumGiven } from "../../utils/givenList";
import { formatCurrency } from "../../utils/gstReport";

/**
 * One entry beside the list, or over it when there is no room beside. `own` are all
 * entries of its customer. `bills` is that customer's row of the Customers page, and
 * `billsNote` stands in for it when it is not known.
 */
export default function EntryPanel({
  row,
  own,
  line,
  bills,
  billsNote,
  onOpen,
  onAgain,
  onEdit,
  onDelete,
  onBack,
}) {
  const canEdit = useCanEdit();
  const date = formatCalendarDate(row.date);
  return (
    <article className="record given-panel" aria-label={`${row.customerName}, ${date}`}>
      <header>
        {onBack && (
          <button type="button" className="icon-btn" onClick={onBack} aria-label="Back to the list">
            <ArrowLeft size={20} />
          </button>
        )}
        <div>
          <p className="muted">{date}</p>
          <h2>{row.customerName}</h2>
        </div>
      </header>

      <div className="record-total">
        <p className="figure">{formatGiven(row.amount)}</p>
      </div>
      <p className={row.remarks ? "given-text" : "given-text muted"}>{row.remarks || "No remarks"}</p>

      {canEdit && (
        <div className="record-actions">
          <button type="button" className="btn btn-secondary" onClick={onEdit}>
            Edit entry
          </button>
          <button type="button" className="btn btn-secondary" onClick={onAgain}>
            <Plus size={16} aria-hidden="true" /> Add another
          </button>
        </div>
      )}

      {own.length > 1 && (
        <>
          <h3 className="given-all">
            Everything they were given <b>{formatGiven(sumGiven(own))}</b>
          </h3>
          <ul className="given-own">
            {own.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  aria-current={entry.id === row.id || undefined}
                  onClick={() => onOpen(entry)}
                >
                  <span className="muted">{formatCalendarDate(entry.date)}</span>
                  <span className={entry.remarks ? "" : "muted"}>{entry.remarks || "No remarks"}</span>
                  <b>{formatGiven(entry.amount)}</b>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <h3>In the last 12 months</h3>
      {bills ? (
        <dl className="pairs">
          <div>
            <dt>Given</dt>
            <dd>{formatGiven(givenSince(own, line))}</dd>
          </div>
          <div>
            <dt>Billed, with GST</dt>
            <dd>{formatCurrency(bills.billed)}</dd>
          </div>
        </dl>
      ) : (
        billsNote
      )}

      {canEdit && (
        <button type="button" className="record-delete" onClick={onDelete}>
          Delete this entry
        </button>
      )}
    </article>
  );
}
