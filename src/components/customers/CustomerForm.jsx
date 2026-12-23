import { X } from "lucide-react";
import { useId, useRef } from "react";
import { customersApi } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import useRecordForm from "../../hooks/useRecordForm";
import { customerErrors, customerForm, customerFromForm } from "../../utils/customerForm";
import { hasErrors } from "../../utils/formValidation";
import Field from "../ui/Field";
import FieldError from "../ui/FieldError";
import RecordForm from "../ui/RecordForm";

function Licences({ numbers, error, onChange }) {
  const errorId = useId();
  const addRef = useRef(null);
  return (
    <fieldset className="field is-wide people-licences">
      <legend>Drug licence</legend>
      {numbers.map((number, index) => (
        <span key={index}>
          <input
            value={number}
            autoComplete="off"
            // Only a box that was just added is empty and not the first.
            autoFocus={index > 0 && !number}
            aria-label={`Drug licence ${index + 1}`}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={(e) => onChange(numbers.map((old, i) => (i === index ? e.target.value : old)))}
          />
          {numbers.length > 1 && (
            <button
              type="button"
              className="icon-btn"
              aria-label={`Remove drug licence ${index + 1}`}
              onClick={() => {
                onChange(numbers.filter((_, i) => i !== index));
                addRef.current.focus();
              }}
            >
              <X size={16} />
            </button>
          )}
        </span>
      ))}
      <span id={errorId}>
        <FieldError message={error} />
      </span>
      <button type="button" className="text-btn" ref={addRef} onClick={() => onChange([...numbers, ""])}>
        Add another licence
      </button>
    </fieldset>
  );
}

/** A new customer, or the details of one that exists. */
export default function CustomerForm({ customer, onGuard, onSaved, onClose }) {
  const toast = useToast();
  const state = useRecordForm(customerForm(customer), onGuard);
  const { form, bound, run, show } = state;

  const save = () => {
    const errors = customerErrors(form, customer);
    if (hasErrors(errors)) return show(errors);

    return run("save", async () => {
      const body = customerFromForm(form);
      const res = customer
        ? await customersApi.update(customer._id, body)
        : await customersApi.create(body);
      toast.success(res.message);
      return () => onSaved(res.data);
    });
  };

  return (
    <RecordForm
      state={state}
      kicker={customer && "Edit"}
      title={customer?.name || "New customer"}
      save={customer ? "Save changes" : "Add customer"}
      onSubmit={save}
      onClose={onClose}
    >
      <div className="record-fields">
        <Field label="Shop name" name="name" className="is-wide" autoComplete="off" autoFocus data-autofocus {...bound} />
        <Field label="Address" name="address" className="is-wide" {...bound}>
          {(props) => <textarea {...props} rows={2} />}
        </Field>
        <Field label="Phone" name="contact" className="is-wide" type="tel" autoComplete="off" placeholder="10 digits" {...bound} />
        <Field label="GSTIN" name="gstin" className="is-wide is-capitals" autoComplete="off" placeholder="15 characters" {...bound} />
        <Licences
          numbers={form.dlNos}
          error={bound.errors.dlNos}
          onChange={(numbers) => bound.onChange("dlNos", numbers)}
        />
      </div>
      {customer && (
        <p className="muted record-hint">
          New bills use these details. Bills already made keep the old ones.
        </p>
      )}
    </RecordForm>
  );
}
