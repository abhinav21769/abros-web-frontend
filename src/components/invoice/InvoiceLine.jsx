import { Plus, X } from "lucide-react";
import BatchShelf from "../BatchShelf";
import SearchSelect from "../SearchSelect";
import { expiryTone } from "../../utils/dashboardData";
import { formatCalendarDate } from "../../utils/dateUtils";
import { formatCurrency, formatCurrencyExact } from "../../utils/gstReport";
import { batchOptionLabel, priceField, taxableLine } from "../../utils/invoiceForm";
import { getLineUnits, isBatchExpired } from "../../utils/invoiceStock";
import { getLineTotalWithGst, GST_RATE_OPTIONS } from "../../utils/invoiceTax";

function BatchField({ line, medicine, isPurchase, isPickable, field, onBatch }) {
  if (isPurchase) {
    return (
      <input {...field("batchNumber")} placeholder="e.g. B-101" onChange={(e) => onBatch(e.target.value)} />
    );
  }

  const batches = medicine?.batches || [];
  const listed = !line.batchNumber || batches.some((b) => b.batchNumber === line.batchNumber);
  return (
    <span className="bill-batch">
      {/* The list needs each batch's expiry and stock; the closed field has room
          for the number alone, so that is drawn over it. */}
      <span aria-hidden="true">{line.medicine ? line.batchNumber || "Auto" : ""}</span>
      <select {...field("batchNumber")} disabled={!line.medicine} onChange={(e) => onBatch(e.target.value)}>
        <option value="">Auto (FEFO)</option>
        {!listed && <option value={line.batchNumber}>{line.batchNumber}</option>}
        {batches.map((b) => (
          <option key={b._id || b.batchNumber} value={b.batchNumber} disabled={!isPickable(b)}>
            {batchOptionLabel(b)}
          </option>
        ))}
      </select>
    </span>
  );
}

function LineFacts({ line, isPurchase, available, medicine }) {
  const short = available != null && getLineUnits(line) > available;
  // What a saved bill already took can be billed again while it is edited.
  const inStock = medicine?.batches?.find((b) => b.batchNumber === line.batchNumber)?.quantity;
  const givenBack = available != null && inStock != null ? Math.max(0, available - inStock) : 0;
  return (
    <p className="bill-line-facts">
      {!isPurchase && line.expiryDate && (
        <span className={expiryTone(line.expiryDate)}>
          {isBatchExpired(line) ? "Expired" : "Expires"} {formatCalendarDate(line.expiryDate)}
        </span>
      )}
      {available != null && (
        <span className={short || available === 0 ? "is-expired" : ""}>
          {available.toLocaleString("en-IN")} available
          {givenBack > 0 && `, counting the ${givenBack.toLocaleString("en-IN")} already on this bill`}
        </span>
      )}
      {line.mrp !== "" && <span>MRP {formatCurrencyExact(line.mrp)}</span>}
      {!isPurchase && line.rate !== "" && <span>Purchase rate {formatCurrencyExact(line.rate)}</span>}
    </p>
  );
}

/**
 * One medicine on the bill. Its fields keep the order the keyboard walks them in:
 * medicine, batch, HSN, quantity, free, discount, GST, price.
 */
export default function InvoiceLine({
  line,
  index,
  type,
  medicine,
  medicineOptions,
  available,
  errors,
  isLast,
  isActive,
  isCompact,
  isPickable,
  onActivate,
  onKeyDown,
  onChange,
  onMedicine,
  onBatch,
  onNewMedicine,
  onRemove,
}) {
  const isPurchase = type === "purchase";
  const price = priceField(type);
  const messages = Object.values(errors);
  const errorId = `line-${line._key}-errors`;
  const amount = line.medicine ? getLineTotalWithGst(taxableLine(line, type)) : null;

  const field = (name) => ({
    name,
    value: line[name],
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? errorId : undefined,
    onChange: (e) => onChange(name, e.target.value),
  });

  const errorText = messages.length > 0 && (
    <p className="bill-error" id={errorId}>
      {messages.join(" ")}
    </p>
  );

  if (isCompact && !isActive && line.medicine) {
    return (
      <div className="bill-line is-shut" data-line>
        <button type="button" className="bill-line-summary" onClick={onActivate}>
          <span>
            <b>{line.medicineName}</b>
            <small>
              {line.quantity || 0}
              {Number(line.free) > 0 && ` + ${line.free} free`} × {formatCurrencyExact(line[price])}
              {line.batchNumber && `, ${line.batchNumber}`}
            </small>
          </span>
          <span className="row-num">{formatCurrency(amount)}</span>
        </button>
        {errorText}
      </div>
    );
  }

  return (
    <div
      className={`bill-line${isActive ? " is-active" : ""}`}
      data-line
      role="group"
      aria-label={`Line ${index + 1}`}
      onFocus={onActivate}
      onKeyDown={onKeyDown}
    >
      <div className="bill-line-fields bill-columns">
        <div className="bill-medicine">
          <SearchSelect
            label="Medicine"
            options={medicineOptions}
            value={line.medicine}
            text={line.medicineName}
            onSelect={onMedicine}
            placeholder={index > 0 ? "Next medicine" : "Search a medicine"}
            noResultsLabel="No medicine found matching"
            hasError={Boolean(errors.medicine)}
            describedBy={errors.medicine ? errorId : undefined}
            enterMovesOn={isLast}
            className="picker-medicine"
          />
          {isPurchase && (
            <button
              type="button"
              className="text-btn"
              onClick={onNewMedicine}
              aria-label="New medicine"
              title="Add a new medicine to inventory"
            >
              <Plus size={14} aria-hidden="true" /> {(!line.medicine || isCompact) && "New"}
            </button>
          )}
        </div>
        <label className="bill-field is-batch">
          <span>Batch</span>
          <BatchField
            line={line}
            medicine={medicine}
            isPurchase={isPurchase}
            isPickable={isPickable}
            field={field}
            onBatch={onBatch}
          />
        </label>
        <label className="bill-field is-hsn">
          <span>HSN</span>
          <input {...field("hsn")} inputMode="numeric" placeholder="3004" readOnly={Boolean(line.medicine)} />
        </label>
        <label className="bill-field is-num">
          <span>Qty</span>
          <input {...field("quantity")} type="number" min="1" />
        </label>
        <label className="bill-field is-num">
          <span>Free</span>
          <input {...field("free")} type="number" min="0" />
        </label>
        <label className="bill-field is-num">
          <span>Disc %</span>
          <input {...field("discount")} type="number" min="0" max="100" step="0.01" />
        </label>
        <label className="bill-field is-gst">
          <span>GST</span>
          <select {...field("gstRate")}>
            {GST_RATE_OPTIONS.map((rate) => (
              <option key={rate} value={rate}>
                {rate}%
              </option>
            ))}
          </select>
        </label>
        <label className="bill-field is-num is-price">
          <span>{isPurchase ? "Rate" : "PTR"}</span>
          <input {...field(price)} type="number" min="0" step="0.01" placeholder="0.00" data-last-field />
        </label>
        <p className="bill-amount">
          {amount != null && (
            <>
              <span>With GST</span> <output>{formatCurrencyExact(amount)}</output>
            </>
          )}
        </p>
        {onRemove ? (
          <button
            type="button"
            className="icon-btn bill-remove"
            onClick={onRemove}
            aria-label={`Remove line ${index + 1}`}
            title="Remove this line"
          >
            <X size={16} />
          </button>
        ) : (
          <span className="bill-remove" />
        )}
      </div>

      {errorText}
      {line.medicine && (
        <LineFacts line={line} isPurchase={isPurchase} available={available} medicine={medicine} />
      )}
      {isActive && !isPurchase && medicine?.batches?.length > 1 && (
        <div className="bill-shelf">
          <h3>Choose a batch</h3>
          <BatchShelf
            medicine={medicine}
            selected={line.batchNumber}
            onPick={onBatch}
            isPickable={isPickable}
          />
        </div>
      )}
    </div>
  );
}
