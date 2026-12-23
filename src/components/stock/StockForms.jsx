import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useLocation } from "react-router-dom";
import { medicinesApi } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import useLeaveGuard from "../../hooks/useLeaveGuard";
import {
  clearFieldError,
  hasErrors,
  validateBatchForm,
  validateMedicineForm,
} from "../../utils/formValidation";
import { GST_RATE_OPTIONS } from "../../utils/invoiceTax";
import {
  batchesToSave,
  batchForm,
  batchFromForm,
  findBatch,
  medicineForm,
  medicineFromForm,
  newBatchForm,
  PTR_RULE,
  ptrNote,
} from "../../utils/stockForms";
import Field from "../ui/Field";
import { Dialog } from "../ui/Sheet";

const GONE = "This batch is no longer there. It may have been changed somewhere else.";

/**
 * One form's values, errors and saving. `leavingRef` is a ref the page asks before it
 * puts something else in the form's place, so unsaved work is never lost silently.
 */
function useStockForm(start, leavingRef) {
  const toast = useToast();
  const location = useLocation();
  const [path] = useState(location.pathname);
  const [initial] = useState(start);
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState("");
  const root = useRef(null);
  const dirty = Object.keys(initial).some((name) => form[name] !== initial[name]);
  const leave = useLeaveGuard(dirty, (to) => to === path);
  const { guard, release } = leave;

  useEffect(() => {
    leavingRef.current = guard;
    return () => {
      leavingRef.current = null;
    };
  }, [leavingRef, guard]);

  const show = (found) => {
    setErrors(found);
    // The first in the order they are drawn, once React has marked them.
    setTimeout(() => root.current?.querySelector('[aria-invalid="true"]')?.focus());
  };

  /** `work` saves, and returns what to do next; nothing when the form has to stay. */
  const run = async (name, work) => {
    setBusy(name);
    try {
      const next = await work();
      if (next) {
        release();
        next();
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy("");
    }
  };

  return {
    root,
    form,
    leave,
    busy,
    show,
    run,
    bound: {
      form,
      errors,
      onChange: (name, value) => {
        setForm((prev) => ({ ...prev, [name]: value }));
        setErrors((prev) => clearFieldError(prev, name));
      },
    },
  };
}

function FormPage({ state, kicker, title, save, onSubmit, onClose, children, after }) {
  const { root, leave, busy } = state;
  return (
    <>
      <form
        className="record stock-form"
        ref={root}
        noValidate
        aria-label={`${kicker} ${title}`.trim()}
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) onSubmit();
        }}
      >
        <header>
          <button type="button" className="icon-btn" onClick={() => leave.guard(onClose)} aria-label="Back">
            <ArrowLeft size={20} />
          </button>
          <div>
            {kicker && <p className="muted">{kicker}</p>}
            <h2>{title}</h2>
          </div>
        </header>
        {children}
        <div className="stock-actions">
          <button type="submit" className="btn btn-primary" disabled={Boolean(busy)}>
            {busy === "save" ? "Saving…" : save}
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => leave.guard(onClose)}>
            Cancel
          </button>
        </div>
        {after}
      </form>
      <Dialog open={leave.asking} onClose={leave.stay} className="ask" label="Leave this form?">
        <h2>Leave this form?</h2>
        <p>What you have entered has not been saved, and will be lost.</p>
        <div className="ask-actions">
          <button type="button" className="btn btn-secondary" onClick={leave.leave}>
            Discard changes
          </button>
          <button type="button" className="btn btn-primary" onClick={leave.stay} data-autofocus>
            Keep editing
          </button>
        </div>
      </Dialog>
    </>
  );
}

function BatchFields({ bound, savedPtr, autoFocus }) {
  return (
    <>
      <div className="stock-fields">
        <Field label="Batch number" name="batchNumber" className="is-wide" autoComplete="off" autoFocus={autoFocus} data-autofocus={autoFocus} {...bound} />
        <Field label="Expires on" name="expiryDate" type="date" {...bound} />
        <Field label="Units" name="quantity" type="number" min="0" {...bound} />
        <Field label="MRP" name="mrp" type="number" min="0" step="0.01" {...bound} />
        <Field label="Purchase rate" name="rate" type="number" min="0" step="0.01" {...bound} />
      </div>
      <dl className="pairs">
        <div>
          <dt>PTR, {PTR_RULE}</dt>
          <dd>{ptrNote(bound.form.mrp, savedPtr)}</dd>
        </div>
      </dl>
    </>
  );
}

/** A new batch, or one of the medicine's own at `index`. */
export function BatchForm({ medicine, index, leavingRef, onSaved, onGone, onClose }) {
  const toast = useToast();
  const shown = batchesToSave(medicine);
  const batch = shown[index];
  const state = useStockForm(batch ? batchForm(batch) : newBatchForm(medicine), leavingRef);
  const { form, busy, bound, run, show } = state;
  const [asking, setAsking] = useState(false);

  // Read again right before writing: a sale may have changed this medicine's
  // stock since the list was loaded, and the whole list of batches is sent back.
  const latest = async () => {
    const batches = batchesToSave((await medicinesApi.get(medicine._id)).data);
    return { batches, at: batch ? findBatch(batches, batch.batchNumber) : -1 };
  };
  const gone = () => {
    toast.error(GONE);
    return onGone;
  };

  const save = () => {
    const known = validateBatchForm(form, { existingBatches: shown, excludeIndex: batch ? index : -1 });
    if (hasErrors(known)) return show(known);

    return run("save", async () => {
      const { batches, at } = await latest();
      if (batch && at < 0) return gone();
      const found = validateBatchForm(form, { existingBatches: batches, excludeIndex: at });
      if (hasErrors(found)) return show(found);

      const changed = batchFromForm(form);
      if (batch) {
        // Units nobody touched here stay what they are now, not what they were.
        if (form.quantity === batchForm(batch).quantity) changed.quantity = batches[at].quantity;
        batches[at] = { ...batches[at], ...changed };
      } else {
        batches.push(changed);
      }
      const res = await medicinesApi.update(medicine._id, { batches });
      toast.success(batch ? `Batch ${changed.batchNumber} saved.` : `Batch ${changed.batchNumber} added.`);
      return () => onSaved(res.data);
    });
  };

  const remove = () => {
    setAsking(false);
    run("delete", async () => {
      const { batches, at } = await latest();
      if (at < 0) return gone();
      if (batches.length <= 1) throw new Error("This is the only batch left. Delete the medicine instead.");
      batches.splice(at, 1);
      const res = await medicinesApi.update(medicine._id, { batches });
      toast.success(`Batch ${batch.batchNumber} deleted.`);
      return () => onSaved(res.data);
    });
  };

  return (
    <>
      <FormPage
        state={state}
        kicker={batch ? "Batch of" : "New batch of"}
        title={medicine.name}
        save={batch ? "Save changes" : "Save batch"}
        onSubmit={save}
        onClose={onClose}
        after={
          batch &&
          (shown.length > 1 ? (
            <button
              type="button"
              className="record-delete"
              disabled={Boolean(busy)}
              onClick={() => setAsking(true)}
            >
              Delete this batch
            </button>
          ) : (
            <p className="muted stock-hint">
              This is the only batch. To remove it, delete the medicine.
            </p>
          ))
        }
      >
        <BatchFields bound={bound} savedPtr={batch?.ptr} autoFocus />
      </FormPage>

      <Dialog open={asking} onClose={() => setAsking(false)} className="ask" label="Delete this batch?">
        <h2>Delete batch {batch?.batchNumber}?</h2>
        <p>
          {batch?.quantity > 0 &&
            `Its ${Number(batch.quantity).toLocaleString("en-IN")} units leave your stock. `}
          This cannot be undone.
        </p>
        <div className="ask-actions">
          <button type="button" className="btn btn-danger" onClick={remove}>
            Delete batch
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setAsking(false)} data-autofocus>
            Keep it
          </button>
        </div>
      </Dialog>
    </>
  );
}

/** A new medicine with its first batch, or the details of one that exists. */
export function MedicineForm({ medicine, leavingRef, onSaved, onClose }) {
  const toast = useToast();
  const state = useStockForm(medicineForm(medicine), leavingRef);
  const { form, bound, run, show } = state;
  // A medicine may have a rate that is no longer offered; saving must not change it.
  const rates = [...new Set([...GST_RATE_OPTIONS, Number(medicine?.gstRate ?? 5)])].sort((a, b) => a - b);

  const save = () => {
    const errors = validateMedicineForm(form);
    // The batches have a form of their own.
    if (medicine) ["expiryDate", "mrp", "rate"].forEach((name) => delete errors[name]);
    if (hasErrors(errors)) return show(errors);

    return run("save", async () => {
      const body = medicineFromForm(form);
      const res = medicine
        ? await medicinesApi.update(medicine._id, body)
        : await medicinesApi.create(body);
      toast.success(res.message);
      return () => onSaved(res.data);
    });
  };

  return (
    <FormPage
      state={state}
      kicker={medicine ? "Edit" : ""}
      title={medicine?.name || "New medicine"}
      save={medicine ? "Save changes" : "Add medicine"}
      onSubmit={save}
      onClose={onClose}
    >
      <div className="stock-fields">
        <Field label="Name" name="name" className="is-wide" autoComplete="off" autoFocus data-autofocus {...bound} />
        <Field label="Pack" name="packagingType" placeholder="10x10 Strip" {...bound} />
        <Field label="Maker" name="manufacturer" {...bound} />
        <Field label="GST" name="gstRate" {...bound}>
          {(props) => (
            <select {...props}>
              {rates.map((rate) => (
                <option key={rate} value={rate}>
                  {rate}%
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="HSN" name="hsn" inputMode="numeric" placeholder="3004" {...bound} />
        <Field label="Notes" name="description" className="is-wide" {...bound}>
          {(props) => <textarea {...props} rows={1} />}
        </Field>
      </div>
      {!medicine && (
        <>
          <h3>First batch</h3>
          <BatchFields bound={bound} />
        </>
      )}
    </FormPage>
  );
}
