import { useState } from "react";
import { medicinesApi } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import useRecordForm from "../../hooks/useRecordForm";
import { hasErrors, validateBatchForm, validateMedicineForm } from "../../utils/formValidation";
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
import Ask from "../ui/Ask";
import Field from "../ui/Field";
import RecordForm from "../ui/RecordForm";

const GONE = "This batch is no longer there. It may have been changed somewhere else.";

function BatchFields({ bound, savedPtr, autoFocus }) {
  return (
    <>
      <div className="record-fields">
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
export function BatchForm({ medicine, index, onGuard, onSaved, onGone, onClose }) {
  const toast = useToast();
  const shown = batchesToSave(medicine);
  const batch = shown[index];
  const state = useRecordForm(batch ? batchForm(batch) : newBatchForm(medicine), onGuard);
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
      <RecordForm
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
            <p className="muted record-hint">
              This is the only batch. To remove it, delete the medicine.
            </p>
          ))
        }
      >
        <BatchFields bound={bound} savedPtr={batch?.ptr} autoFocus />
      </RecordForm>

      <Ask
        open={asking}
        title={`Delete batch ${batch?.batchNumber}?`}
        label="Delete this batch?"
        yes="Delete batch"
        danger
        onYes={remove}
        onNo={() => setAsking(false)}
      >
        {batch?.quantity > 0 &&
          `Its ${Number(batch.quantity).toLocaleString("en-IN")} units leave your stock. `}
        This cannot be undone.
      </Ask>
    </>
  );
}

/** A new medicine with its first batch, or the details of one that exists. */
export function MedicineForm({ medicine, onGuard, onSaved, onClose }) {
  const toast = useToast();
  const state = useRecordForm(medicineForm(medicine), onGuard);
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
    <RecordForm
      state={state}
      kicker={medicine && "Edit"}
      title={medicine?.name || "New medicine"}
      save={medicine ? "Save changes" : "Add medicine"}
      onSubmit={save}
      onClose={onClose}
    >
      <div className="record-fields">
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
    </RecordForm>
  );
}
