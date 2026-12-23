import { useEffect, useId } from "react";
import { customerServicesApi, SECTION_LOCKED } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import useRecordForm from "../../hooks/useRecordForm";
import {
  formatCalendarDate,
  getTodayDateInputValue,
  toDateInputValue,
  toInvoiceDatePayload,
} from "../../utils/dateUtils";
import { hasErrors, validateCustomerServiceForm } from "../../utils/formValidation";
import { formatGiven, nameKey } from "../../utils/givenList";
import Field from "../ui/Field";
import RecordForm from "../ui/RecordForm";

const startOf = (row, name) => ({
  customerName: row?.customerName ?? name,
  amount: row ? String(row.amount) : "",
  date: row ? toDateInputValue(row.date) : getTodayDateInputValue(),
  remarks: row?.remarks ?? "",
});

/**
 * A new entry, for `name` if that is known already, or the details of one that
 * exists. `names` are only suggestions, as gifts also go to people who are never
 * billed. `onTyped` always has what is in the form, and `kept` is what was in it
 * when the page locked itself.
 */
export default function EntryForm({
  row,
  name = "",
  names,
  every,
  token,
  kept,
  onTyped,
  onExpired,
  onGuard,
  onSaved,
  onClose,
}) {
  const toast = useToast();
  const listId = useId();
  const state = useRecordForm(() => startOf(row, name), onGuard, kept);
  const { form, bound, run, show } = state;
  const nameFirst = !row && !name;

  useEffect(() => {
    onTyped(form);
    return () => onTyped(null);
  }, [onTyped, form]);

  const customer = nameKey(form.customerName);
  const last = every.find((entry) => entry.customer === customer && entry.id !== row?.id);

  const save = () => {
    const errors = validateCustomerServiceForm(form);
    if (hasErrors(errors)) return show(errors);

    return run("save", async () => {
      const body = {
        customerName: form.customerName.trim(),
        amount: Number(form.amount),
        date: toInvoiceDatePayload(form.date),
        remarks: form.remarks.trim(),
      };
      try {
        const res = row
          ? await customerServicesApi.update(token, row.id, body)
          : await customerServicesApi.create(token, body);
        toast.success(res.message);
        return () => onSaved(res.data);
      } catch (err) {
        if (err.code !== SECTION_LOCKED) throw err;
        return onExpired();
      }
    });
  };

  return (
    <RecordForm
      state={state}
      kicker={row && "Edit"}
      title={row?.customerName || "New entry"}
      save={row ? "Save changes" : "Add entry"}
      onSubmit={save}
      onClose={onClose}
    >
      <div className="record-fields">
        <div className="is-wide">
          <Field
            label="Customer"
            name="customerName"
            list={listId}
            autoComplete="off"
            autoFocus={nameFirst}
            data-autofocus={nameFirst || undefined}
            placeholder="Pick one or type a name"
            {...bound}
          />
          <datalist id={listId}>
            {names.map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>
          {last && (
            <p className="muted record-hint">
              Last given {formatCalendarDate(last.date)}: {last.remarks && `${last.remarks}, `}
              {formatGiven(last.amount)}
            </p>
          )}
        </div>
        <Field
          label="Amount (₹)"
          name="amount"
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          autoFocus={!nameFirst}
          data-autofocus={!nameFirst || undefined}
          {...bound}
        />
        <Field label="Date" name="date" type="date" {...bound} />
        <Field label="Remarks" name="remarks" className="is-wide" {...bound}>
          {(props) => (
            <textarea {...props} rows={3} maxLength={1000} placeholder="What was given, and why" />
          )}
        </Field>
      </div>
    </RecordForm>
  );
}
