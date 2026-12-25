import { Plus } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { usersApi } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import useRecordForm from "../../hooks/useRecordForm";
import useRecords from "../../hooks/useRecords";
import { ROLES, personErrors, personForm, personFromForm, roleLabel } from "../../utils/accountForm";
import { hasErrors } from "../../utils/formValidation";
import Ask from "../ui/Ask";
import Field from "../ui/Field";
import RecordForm from "../ui/RecordForm";
import { Dialog } from "../ui/Sheet";

const loadPeople = async () => (await usersApi.list()).data.items;

function PersonForm({ person, onGuard, onSaved, onRemove, onClose }) {
  const toast = useToast();
  const state = useRecordForm(personForm(person), onGuard);
  const { form, bound, run, show } = state;

  const save = () => {
    const errors = personErrors(form, person);
    if (hasErrors(errors)) return show(errors);

    return run("save", async () => {
      const body = personFromForm(form, person);
      const res = person ? await usersApi.update(person.id, body) : await usersApi.create(body);
      toast.success(res.message);
      return onSaved;
    });
  };

  return (
    <RecordForm
      state={state}
      kicker={person && "Edit"}
      title={person ? person.name || person.username : "New person"}
      save={person ? "Save changes" : "Add person"}
      onSubmit={save}
      onClose={onClose}
      after={
        person && (
          <button type="button" className="record-delete" onClick={onRemove}>
            Remove this person
          </button>
        )
      }
    >
      <div className="record-fields">
        <Field label="Name" name="name" className="is-wide" autoComplete="off" data-autofocus {...bound} />
        {!person && (
          <Field
            label="Username, to sign in with"
            name="username"
            className="is-wide"
            autoComplete="off"
            autoCapitalize="none"
            {...bound}
          />
        )}
        <Field label="Role" name="role" className="is-wide" {...bound}>
          {(props) => (
            <select {...props}>
              {ROLES.map(({ id, label, hint }) => (
                <option key={id} value={id}>
                  {label}: {hint.toLowerCase()}
                </option>
              ))}
            </select>
          )}
        </Field>
        {person && (
          <Field label="Can sign in" name="isActive" className="is-wide" {...bound}>
            {(props) => (
              <select {...props}>
                <option value="true">Yes</option>
                <option value="false">No, account is off</option>
              </select>
            )}
          </Field>
        )}
        <Field
          label={person ? "New password, or leave empty" : "Password"}
          name="password"
          className="is-wide"
          type="password"
          autoComplete="new-password"
          {...bound}
        />
      </div>
      <p className="muted record-hint">
        {person
          ? "A new password signs them out everywhere."
          : "Tell them the password yourself. They can change it here, in Settings."}
      </p>
    </RecordForm>
  );
}

/** Everyone with an account, and what they may do. For admins only. */
export default function People() {
  const toast = useToast();
  const { user } = useAuth();
  const people = useRecords(loadPeople, 0);
  // The person whose form is open; `{}` for a new one.
  const [open, setOpen] = useState(null);
  const [removing, setRemoving] = useState(null);
  const guardRef = useRef(null);
  const onGuard = useCallback((ask) => {
    guardRef.current = ask;
  }, []);

  const close = () => setOpen(null);
  const remove = async () => {
    const { id } = removing;
    setRemoving(null);
    try {
      const res = await usersApi.remove(id);
      toast.success(res.message);
      close();
      people.reload();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <section aria-labelledby="people-title">
      <div className="settings-head">
        <h2 id="people-title">People</h2>
        <button type="button" className="btn btn-secondary" onClick={() => setOpen({})}>
          <Plus size={16} aria-hidden="true" /> Add person
        </button>
      </div>

      {people.error ? (
        <div className="ledger-note" role="alert">
          <p className="muted">{people.error}</p>
          <button type="button" className="btn btn-secondary" onClick={people.retry}>
            Try again
          </button>
        </div>
      ) : !people.items ? (
        <p className="ledger-note muted" role="status">
          Loading people…
        </p>
      ) : (
        <ul className="settings-people">
          {people.items.map((person) => {
            const self = person.id === user?.id;
            return (
              <li key={person.id}>
                <span>
                  <b>{person.name || person.username}</b>
                  <small className="muted">
                    {person.username}
                    {self && ", you"}
                  </small>
                </span>
                <span>
                  {roleLabel(person.role)}
                  {!person.isActive && <small className="settings-off">Account is off</small>}
                </span>
                {/* Your own role and account are for another admin to change. */}
                {!self && (
                  <button
                    type="button"
                    className="text-btn"
                    aria-label={`Edit ${person.name || person.username}`}
                    onClick={() => setOpen(person)}
                  >
                    Edit
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        open={Boolean(open)}
        onClose={() => (guardRef.current ? guardRef.current(close) : close())}
        className="sheet-side record-sheet"
        label="Person"
      >
        {open && (
          <PersonForm
            person={open.id ? open : undefined}
            onGuard={onGuard}
            onSaved={() => {
              close();
              people.reload();
            }}
            onRemove={() => setRemoving(open)}
            onClose={close}
          />
        )}
      </Dialog>
      <Ask
        open={Boolean(removing)}
        title={`Remove ${removing?.name || removing?.username}?`}
        label="Remove this person?"
        yes="Remove person"
        danger
        onYes={remove}
        onNo={() => setRemoving(null)}
      >
        They are signed out at once and cannot sign in again. What they did stays in the history.
      </Ask>
    </section>
  );
}
