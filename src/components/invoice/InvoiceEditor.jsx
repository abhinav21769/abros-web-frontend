import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ArrowLeft, Plus } from "lucide-react";
import AddMedicineModal from "../AddMedicineModal";
import BilledCustomerNote from "../BilledCustomerNote";
import SearchSelect from "../SearchSelect";
import FieldError from "../ui/FieldError";
import { Dialog } from "../ui/Sheet";
import InvoiceLine from "./InvoiceLine";
import InvoiceSummary from "./InvoiceSummary";
import { invoicesApi } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import useLeaveGuard from "../../hooks/useLeaveGuard";
import useMediaQuery from "../../hooks/useMediaQuery";
import { formatCalendarDate, getTodayDateInputValue } from "../../utils/dateUtils";
import { formatDlNumbers } from "../../utils/dlNumbers";
import { hasErrors, validateInvoiceForm } from "../../utils/formValidation";
import { formatCurrency } from "../../utils/gstReport";
import {
  getMedicineDefaultRate,
  invoicePayload,
  invoiceTotals,
  isSameForm,
  newLine,
  pickActiveBatch,
  priceField,
  stockLeftAfter,
  withBatch,
  withMedicine,
} from "../../utils/invoiceForm";
import {
  getAvailableStockForLine,
  getSellableQuantity,
  isBatchExpired,
  isBatchOnInvoice,
} from "../../utils/invoiceStock";
import { expiryTone } from "../../utils/dashboardData";
import { isInvoiceForm } from "../Layout/navigation";

const COMPACT_QUERY = "(max-width: 899px)";
const SAVE_KEYS = /mac|iphone|ipad/i.test(navigator.platform || "") ? "⌘ ↵" : "Ctrl ↵";

// Too little stock is worth knowing while typing. The rest waits for a first
// try at saving, so an unfinished bill is not covered in complaints.
const isStockError = ([key, message]) =>
  /\.(quantity|batchNumber)$/.test(key) && /available|Expired/.test(message);

function customerOption(customer) {
  return {
    value: customer._id,
    label: customer.name,
    searchText: [customer.name, customer.contact, customer.gstin].filter(Boolean).join(" "),
    details: [customer.contact || "", customer.gstin ? `GSTIN ${customer.gstin}` : "No GSTIN"],
  };
}

function medicineOption(medicine, type) {
  const isPurchase = type === "purchase";
  const stock = getSellableQuantity(medicine);
  const batch = pickActiveBatch(medicine, type);
  const stockText = stock > 0 ? `${stock.toLocaleString("en-IN")} in stock` : "Out of stock";
  return {
    value: medicine._id,
    label: medicine.name,
    searchText: [medicine.name, medicine.manufacturer, medicine.hsn, medicine.batchNumber]
      .filter(Boolean)
      .join(" "),
    details: [
      medicine.manufacturer || "",
      `${isPurchase ? "Rate" : "PTR"} ₹${getMedicineDefaultRate(medicine, type)}`,
      stock > 0 ? stockText : { text: stockText, tone: "is-expired" },
      batch?.expiryDate && !isPurchase
        ? {
            text: `${isBatchExpired(batch) ? "Expired" : "Exp"} ${formatCalendarDate(batch.expiryDate)}`,
            tone: expiryTone(batch.expiryDate),
          }
        : "",
    ],
  };
}

export function CustomerPicker({ customers, value, text, onSelect, ...rest }) {
  const options = useMemo(() => customers.map(customerOption), [customers]);
  return (
    <SearchSelect
      label="Customer"
      options={options}
      value={value}
      text={text}
      onSelect={onSelect}
      placeholder="Choose a customer"
      noResultsLabel="No customer found matching"
      className="picker-customer"
      {...rest}
    />
  );
}

/** A labelled input bound to one field of the bill. */
function Field({ label, name, form, errors, onChange, className = "", children, ...input }) {
  const error = errors[name];
  const shared = {
    name,
    value: form[name],
    onChange: (e) => onChange(name, e.target.value),
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? `bill-${name}-error` : undefined,
  };
  return (
    <div className={`bill-field ${className}`.trim()}>
      <label>
        <span>{label}</span>
        {children ? children(shared) : <input {...shared} {...input} />}
      </label>
      <span id={`bill-${name}-error`}>
        <FieldError message={error} />
      </span>
    </div>
  );
}

/**
 * The page a bill is written on: new or edited, sale or purchase. It holds the
 * unsaved bill, so it is mounted once per bill (give it a `key`).
 */
export default function InvoiceEditor({
  type,
  editing,
  initialForm,
  customers,
  medicines: loadedMedicines,
  addingMedicine,
  onAddMedicine,
  onAddMedicineClose,
  onClose,
  onSaved,
}) {
  const toast = useToast();
  const isPurchase = type === "purchase";
  const isCompact = useMediaQuery(COMPACT_QUERY);
  const [form, setForm] = useState(initialForm);
  const [added, setAdded] = useState([]);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activeLine, setActiveLine] = useState(0);
  const root = useRef(null);

  const medicines = useMemo(() => [...loadedMedicines, ...added], [loadedMedicines, added]);
  const medicineOptions = useMemo(
    () => medicines.map((medicine) => medicineOption(medicine, type)),
    [medicines, type],
  );
  const customer = customers.find((c) => c._id === form.customer);

  const allErrors = useMemo(() => {
    const found = validateInvoiceForm(form, {
      medicines,
      editingInvoice: editing,
      invoiceType: type,
    });
    // The price comes with the medicine, so a line without one has a single problem.
    form.items.forEach((_, index) => {
      if (found[`items.${index}.medicine`]) delete found[`items.${index}.${priceField(type)}`];
    });
    return found;
  }, [form, medicines, editing, type]);
  const errors = useMemo(
    () => (tried ? allErrors : Object.fromEntries(Object.entries(allErrors).filter(isStockError))),
    [allErrors, tried],
  );
  const toFix = tried ? Object.keys(allErrors).length : 0;
  const totals = useMemo(() => invoiceTotals(form, type), [form, type]);
  const tracksStock = !isPurchase && form.status !== "cancelled";
  const stockLeft = useMemo(
    () => (tracksStock ? stockLeftAfter({ form, medicines, editing }) : []),
    [tracksStock, form, medicines, editing],
  );

  const guard = useLeaveGuard(!isSameForm(form, initialForm), isInvoiceForm);
  const requestClose = useCallback(() => guard.guard(onClose), [guard, onClose]);

  const focusIn = useCallback((selector) => root.current?.querySelector(selector)?.focus(), []);
  const focusMedicine = useCallback(
    (index) => root.current?.querySelectorAll("[data-line]")[index]?.querySelector("input")?.focus(),
    [],
  );

  // The list this page covers keeps its own scroll position.
  useLayoutEffect(() => {
    const before = window.scrollY;
    window.scrollTo(0, 0);
    return () => window.scrollTo(0, before);
  }, []);

  useEffect(() => {
    // On a phone this would throw the keyboard over a page nobody has read yet.
    if (!editing && !isCompact) focusIn(isPurchase ? "[name=supplier]" : ".picker-customer input");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- only when the page opens

  // The dialog takes the cursor with it when it closes; carry on where it was opened.
  const wasAdding = useRef(false);
  useEffect(() => {
    if (wasAdding.current && !addingMedicine && !isCompact) focusMedicine(activeLine);
    wasAdding.current = addingMedicine;
  }, [addingMedicine, isCompact, focusMedicine, activeLine]);

  const setField = (name, value) =>
    setForm((prev) => ({
      ...prev,
      [name]: value,
      ...(name === "paymentType" ? { status: value === "cash" ? "paid" : "pending" } : {}),
    }));

  const updateLine = (index, change) =>
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((line, i) => (i === index ? change(line) : line)),
    }));

  const medicineOf = (line) => medicines.find((m) => m._id === line.medicine);

  const addLine = () => {
    const last = form.items.length - 1;
    if (!form.items[last].medicine) {
      // The empty line that is already there does just as well.
      flushSync(() => setActiveLine(last));
      focusMedicine(last);
      return;
    }
    // Drawn at once, so that the next keys typed already land in the new line.
    flushSync(() => {
      setForm((prev) => ({ ...prev, items: [...prev.items, newLine()] }));
      setActiveLine(form.items.length);
    });
    focusMedicine(form.items.length);
  };

  const removeLine = (index) => {
    const next = Math.min(index, form.items.length - 2);
    flushSync(() => {
      setForm((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== index) }));
      setActiveLine(next);
    });
    if (!isCompact) focusMedicine(next);
  };

  // Billing runs line after line, so finishing a line opens the next one: Enter
  // anywhere in it, or Tab off its last field, adds an empty line below and puts
  // the cursor on its medicine. Only from the last line, and only once a medicine
  // is on it, so neither key can pile up blank lines.
  const handleLineKeyDown = (e, index) => {
    if (e.target.tagName === "BUTTON" || e.metaKey || e.ctrlKey) return;
    const isEnter = e.key === "Enter";
    const isTab = e.key === "Tab" && !e.shiftKey;
    if (!isEnter && !isTab) return;
    if (index !== form.items.length - 1 || !form.items[index].medicine) return;
    if (isTab && !("lastField" in e.target.dataset)) return;
    e.preventDefault();
    addLine();
  };

  const save = async () => {
    if (saving) return;
    if (hasErrors(allErrors)) {
      const badLines = Object.keys(allErrors)
        .map((key) => key.match(/^items\.(\d+)\./)?.[1])
        .filter(Boolean)
        .map(Number);
      flushSync(() => {
        setTried(true);
        // A closed line on a phone has no field to put the cursor in.
        if (badLines.length > 0) setActiveLine(Math.min(...badLines));
      });
      focusIn("[aria-invalid=true]");
      return;
    }

    // Cancelling deletes the bill on the server and releases its number.
    if (
      form.status === "cancelled" &&
      !confirm("Cancelling removes this bill and puts its number back in the series. Continue?")
    ) {
      return;
    }

    setSaving(true);
    try {
      const payload = invoicePayload(form, { type, editing });
      const res = editing
        ? await invoicesApi.update(editing._id, payload)
        : await invoicesApi.create(payload);
      toast.success(res.message);
      guard.release();
      onSaved(res.data);
    } catch (err) {
      toast.error(err.message);
      setSaving(false);
    }
  };

  // Always the newest closures, so the listener below is attached only once.
  const keys = useRef({});
  useEffect(() => {
    keys.current = { save, requestClose, covered: guard.asking || addingMedicine };
  });
  useEffect(() => {
    const onKeyDown = (e) => {
      if (keys.current.covered || e.defaultPrevented) return;
      if (e.key === "Escape") {
        // The same key press would go on to close the question it just opened.
        e.preventDefault();
        keys.current.requestClose();
      }
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        keys.current.save();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleMedicineCreated = (medicine) => {
    setAdded((prev) => [...prev, medicine]);
    updateLine(activeLine, (line) => withMedicine(line, medicine, type));
  };

  const title = editing
    ? `Edit ${editing.invoiceNumber}`
    : isPurchase
      ? "New purchase"
      : "New sale";
  const saveLabel = editing ? "Update invoice" : "Create invoice";
  const lineCount = form.items.filter((line) => line.medicine).length;
  const saveButton = (
    <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
      {saving ? "Saving..." : saveLabel}
      {!isCompact && !saving && <kbd aria-hidden="true">{SAVE_KEYS}</kbd>}
    </button>
  );
  const problem = toFix > 0 && (
    <p className="bill-problem" role="alert">
      {toFix} {toFix === 1 ? "thing" : "things"} to fix before saving
    </p>
  );
  const bound = { form, errors, onChange: setField };

  return (
    <div className="bill-page" ref={root}>
      <header className="bill-top">
        <button type="button" className="icon-btn" onClick={requestClose} aria-label="Back" title="Back">
          <ArrowLeft size={19} />
        </button>
        <h1>{title}</h1>
        {!isCompact && (
          <div className="bill-top-actions">
            {problem}
            <p className="bill-top-total">
              Total <b>{formatCurrency(totals.grandTotal)}</b>
            </p>
            <button type="button" className="btn btn-secondary" onClick={requestClose}>
              Cancel
            </button>
            {saveButton}
          </div>
        )}
      </header>

      <div className="bill-body">
        <div className="bill-sheet">
          <div className="bill-facts">
            <Field label="Bill number" name="invoiceNumber" autoComplete="off" {...bound} />
            <Field label="Bill date" name="invoiceDate" type="date" {...bound} />
            <Field label="Status" name="status" {...bound}>
              {(shared) => (
                <select {...shared}>
                  <option value="pending">Pending</option>
                  <option value="paid">Paid</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              )}
            </Field>
            {form.status === "paid" && (
              <Field
                label={isPurchase ? "Paid on" : "Payment received on"}
                name="paidAt"
                type="date"
                min={form.invoiceDate || undefined}
                max={getTodayDateInputValue()}
                {...bound}
                form={{ paidAt: form.paidAt || getTodayDateInputValue() }}
              />
            )}
          </div>

          <div className={`bill-party${isPurchase ? " is-supplier" : ""}`}>
            {isPurchase ? (
              <>
                <Field
                  label="Supplier"
                  name="supplier"
                  className="is-name"
                  placeholder="Distributor or supplier"
                  autoComplete="off"
                  {...bound}
                />
                <Field
                  label="Phone"
                  name="supplierContact"
                  inputMode="tel"
                  placeholder="10-digit mobile"
                  {...bound}
                />
                <Field label="Drug licence" name="supplierDlNo" {...bound} />
                <Field label="GSTIN" name="supplierGstin" placeholder="15 characters" {...bound} />
                <Field label="Address" name="supplierAddress" className="is-address" {...bound}>
                  {(shared) => <textarea {...shared} rows={1} placeholder="Optional" />}
                </Field>
              </>
            ) : (
              <div className="bill-field is-name">
                <span>Customer</span>
                <CustomerPicker
                  customers={customers}
                  value={form.customer}
                  text={editing && form.customer === editing.customer?._id ? editing.customer.name : ""}
                  onSelect={(id) => setField("customer", id)}
                  hasError={Boolean(errors.customer)}
                  describedBy="bill-customer-note"
                />
                <p id="bill-customer-note" className={errors.customer ? "bill-error" : "muted"}>
                  {errors.customer || (!customer && "Search by name, phone or GSTIN")}
                  {customer &&
                    [
                      customer.contact,
                      customer.gstin ? `GSTIN ${customer.gstin}` : "No GSTIN",
                      formatDlNumbers(customer.dlNo),
                      customer.address,
                    ]
                      .filter(Boolean)
                      .map((detail) => <span key={detail}>{detail}</span>)}
                </p>
              </div>
            )}

            <fieldset className="bill-field is-payment">
              <legend>Payment</legend>
              <div className="bill-toggle">
                {[
                  ["credit", "Credit"],
                  ["cash", "Cash"],
                ].map(([value, text]) => (
                  <label key={value}>
                    <input
                      type="radio"
                      name="paymentType"
                      value={value}
                      checked={form.paymentType === value}
                      onChange={() => setField("paymentType", value)}
                    />
                    <span>{text}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          {!isPurchase && editing?.customer?._id && editing.customer._id === form.customer && (
            <BilledCustomerNote
              billed={editing.customer}
              current={customer}
              refresh={form.refreshCustomerDetails}
              onRefreshChange={(refresh) => setField("refreshCustomerDetails", refresh)}
            />
          )}

          <section className="bill-lines" aria-label="Medicines on this bill">
            {!isCompact && (
              <div className="bill-line-head bill-columns" aria-hidden="true">
                <span>Medicine</span>
                <span>Batch</span>
                <span>HSN</span>
                <span className="is-num">Qty</span>
                <span className="is-num">Free</span>
                <span className="is-num">Disc %</span>
                <span>GST</span>
                <span className="is-num">{isPurchase ? "Rate" : "PTR"}</span>
                <span className="is-num">With GST</span>
              </div>
            )}
            {form.items.map((line, index) => (
              <InvoiceLine
                key={line._key}
                line={line}
                index={index}
                type={type}
                medicine={medicineOf(line)}
                medicineOptions={medicineOptions}
                available={
                  tracksStock
                    ? getAvailableStockForLine({
                        formItems: form.items,
                        medicines,
                        lineIndex: index,
                        editingInvoice: editing,
                        formStatus: form.status,
                      })
                    : null
                }
                errors={Object.fromEntries(
                  Object.entries(errors)
                    .filter(([key]) => key.startsWith(`items.${index}.`))
                    .map(([key, message]) => [key.split(".")[2], message]),
                )}
                isLast={index === form.items.length - 1}
                isActive={index === activeLine}
                isCompact={isCompact}
                isPickable={(batch) =>
                  !isBatchExpired(batch) ||
                  isBatchOnInvoice(editing, line.medicine, batch.batchNumber)
                }
                onActivate={() => setActiveLine(index)}
                onKeyDown={(e) => handleLineKeyDown(e, index)}
                onChange={(name, value) => updateLine(index, (l) => ({ ...l, [name]: value }))}
                onMedicine={(id) =>
                  updateLine(index, (l) =>
                    withMedicine(l, medicines.find((m) => m._id === id), type),
                  )
                }
                onBatch={(batchNumber) =>
                  updateLine(index, (l) => withBatch(l, batchNumber, medicineOf(l), type))
                }
                onNewMedicine={() => {
                  setActiveLine(index);
                  onAddMedicine();
                }}
                onRemove={form.items.length > 1 ? () => removeLine(index) : undefined}
              />
            ))}
            <div className="bill-add">
              <button type="button" className="text-btn" onClick={addLine}>
                <Plus size={16} aria-hidden="true" /> Add a line
              </button>
              {!isCompact && (
                <p className="muted">
                  <kbd>Enter</kbd> on the last line does the same, and so does <kbd>Tab</kbd> from its
                  last box
                </p>
              )}
            </div>
          </section>
        </div>

        <InvoiceSummary
          totals={totals}
          stockLeft={stockLeft}
          customer={isPurchase ? null : customer}
          exceptBill={editing?._id}
        />
      </div>

      {isCompact && (
        <div className="bill-paybar">
          {problem}
          <p>
            <small>
              Total, {lineCount} {lineCount === 1 ? "medicine" : "medicines"}
            </small>
            <b>{formatCurrency(totals.grandTotal)}</b>
          </p>
          {saveButton}
        </div>
      )}

      <Dialog open={guard.asking} onClose={guard.stay} className="ask" label="Leave this bill?">
        <h2>Leave this bill?</h2>
        <p>
          {editing
            ? `Your changes to ${editing.invoiceNumber} have not been saved.`
            : "It has not been saved, and what you have entered will be lost."}
        </p>
        <div className="ask-actions">
          <button type="button" className="btn btn-secondary" onClick={guard.leave}>
            {editing ? "Discard changes" : "Discard bill"}
          </button>
          <button type="button" className="btn btn-primary" onClick={guard.stay} data-autofocus>
            Keep editing
          </button>
        </div>
      </Dialog>

      {addingMedicine && (
        <AddMedicineModal onClose={onAddMedicineClose} onCreated={handleMedicineCreated} />
      )}
    </div>
  );
}
