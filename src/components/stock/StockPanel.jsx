import { useEffect, useState } from "react";
import { ArrowLeft, Pencil, Plus } from "lucide-react";
import { ledgerApi } from "../../api/client";
import { useCanEdit } from "../../context/AuthContext";
import { expiryTone } from "../../utils/dashboardData";
import { formatRecentDate } from "../../utils/dashboardMetrics";
import { formatCalendarDate } from "../../utils/dateUtils";
import { formatCurrencyExact } from "../../utils/gstReport";
import { sellsFirst } from "../../utils/inventoryView";
import { batchesOf, describeMovement } from "../../utils/stockList";

const MOVEMENTS_SHOWN = 5;
const count = (value) => Number(value || 0).toLocaleString("en-IN");

function BatchItem({ batch, isFirst, onEdit }) {
  const tone = expiryTone(batch.expiryDate);
  const date = formatCalendarDate(batch.expiryDate);
  return (
    <li>
      <p>
        <span className="code">{batch.batchNumber || "No batch number"}</span>
        {isFirst && <em>Sells first</em>}
        <b>{batch.quantity > 0 ? `${count(batch.quantity)} units` : "Empty"}</b>
      </p>
      <p className={`stock-expiry ${tone}`}>
        {date ? `${tone === "is-expired" ? "Expired" : "Expires"} ${date}` : "No expiry date"}
      </p>
      <p className="muted">
        MRP {formatCurrencyExact(batch.mrp)}, PTR {formatCurrencyExact(batch.ptr)}, rate{" "}
        {formatCurrencyExact(batch.rate)}
      </p>
      {onEdit && (
        <button
          type="button"
          className="icon-btn"
          onClick={onEdit}
          aria-label={`Edit batch ${batch.batchNumber || ""}`.trim()}
        >
          <Pencil size={16} />
        </button>
      )}
    </li>
  );
}

function Movements({ medicine }) {
  const { _id: id, updatedAt } = medicine;
  const [loaded, setLoaded] = useState(null);

  useEffect(() => {
    let current = true;
    // The arrow keys can pass many medicines on the way to one.
    const timer = setTimeout(
      () =>
        ledgerApi
          .list({ medicine: id, limit: MOVEMENTS_SHOWN })
          .then((res) => current && setLoaded({ id, items: res.data.items }))
          .catch(() => current && setLoaded({ id, failed: true })),
      150,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [id, updatedAt]);

  if (loaded?.id !== id || loaded.items?.length === 0) return null;
  return (
    <>
      <h3>Latest in and out</h3>
      {loaded.failed ? (
        <p className="muted">Could not load these.</p>
      ) : (
        <ul className="stock-moves">
          {loaded.items.map((move) => {
            const { what, bill } = describeMovement(move);
            return (
              <li key={move._id}>
                <span className="muted">{formatRecentDate(move.createdAt)}</span>
                <span>
                  {what} {bill && <span className="code">{bill}</span>}
                </span>
                <b>
                  {move.quantityChange > 0 ? "+" : "−"}
                  {count(Math.abs(move.quantityChange))}
                </b>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/** One medicine beside the list, or over it when there is no room beside. */
export default function StockPanel({ row, onAddBatch, onEdit, onEditBatch, onDelete, onBack }) {
  const canEdit = useCanEdit();
  const { medicine, sellable } = row;
  const batches = batchesOf(medicine);
  const first = sellsFirst(batches);
  const inOrder = batches
    // The address of a batch's form is its place in the stored list.
    .map((batch, index) => ({ batch, index }))
    .sort((a, b) => new Date(a.batch.expiryDate || 0) - new Date(b.batch.expiryDate || 0));

  return (
    <article className="record" aria-label={medicine.name}>
      <header>
        {onBack && (
          <button type="button" className="icon-btn" onClick={onBack} aria-label="Back to the list">
            <ArrowLeft size={20} />
          </button>
        )}
        <div>
          <p className="muted">
            {[medicine.manufacturer, medicine.packagingType].filter(Boolean).join(", ")}
          </p>
          <h2>{medicine.name}</h2>
        </div>
      </header>

      <div className="record-total is-beside">
        <p className="figure">{count(sellable)}</p>
        <p className="muted">units you can sell</p>
      </div>

      {canEdit && (
        <div className="record-actions">
          <button type="button" className="btn btn-primary" onClick={onAddBatch}>
            <Plus size={16} aria-hidden="true" /> Add a batch
          </button>
          <button type="button" className="btn btn-secondary" onClick={onEdit}>
            Edit medicine
          </button>
        </div>
      )}

      <h3>{batches.length === 1 ? "1 batch" : `${batches.length} batches`}</h3>
      <ul className="stock-batches">
        {inOrder.map(({ batch, index }) => (
          <BatchItem
            key={batch._id || index}
            batch={batch}
            isFirst={index === first && batches.length > 1}
            onEdit={canEdit ? () => onEditBatch(index) : undefined}
          />
        ))}
      </ul>

      <Movements medicine={medicine} />

      <dl className="pairs">
        <div>
          <dt>GST</dt>
          <dd>{medicine.gstRate ?? 5}%</dd>
        </div>
        <div>
          <dt>HSN</dt>
          <dd>{medicine.hsn ? <span className="code">{medicine.hsn}</span> : "Not set"}</dd>
        </div>
        {medicine.description && (
          <div>
            <dt>Notes</dt>
            <dd>{medicine.description}</dd>
          </div>
        )}
      </dl>

      {canEdit && (
        <button type="button" className="record-delete" onClick={onDelete}>
          Delete this medicine
        </button>
      )}
    </article>
  );
}
