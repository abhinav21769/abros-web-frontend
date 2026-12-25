import { useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { MIN_PASSWORD_LENGTH, passwordChangeErrors } from "../../utils/accountForm";
import { clearFieldError, hasErrors } from "../../utils/formValidation";
import Field from "../ui/Field";

const EMPTY = { currentPassword: "", newPassword: "", repeated: "" };

/** Your own password. Changing it signs you out everywhere but here. */
export default function PasswordForm() {
  const toast = useToast();
  const { user, changePassword } = useAuth();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const found = passwordChangeErrors(form);
    setErrors(found);
    if (hasErrors(found)) return;

    setBusy(true);
    try {
      const { currentPassword, newPassword } = form;
      const res = await changePassword({ currentPassword, newPassword });
      toast.success(res.message);
      setForm(EMPTY);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const shared = {
    type: "password",
    form,
    errors,
    onChange: (name, value) => {
      setForm((prev) => ({ ...prev, [name]: value }));
      setErrors((prev) => clearFieldError(prev, name));
    },
  };

  return (
    <form className="record-form settings-password" noValidate onSubmit={submit}>
      <h2>Change your password</h2>
      <p className="muted">
        Use at least {MIN_PASSWORD_LENGTH} characters. You stay signed in here, and are signed out on
        every other device.
      </p>
      {/* Tells a password manager whose password this is. */}
      <input type="hidden" name="username" autoComplete="username" value={user?.username || ""} />
      <Field label="Current password" name="currentPassword" autoComplete="current-password" {...shared} />
      <Field label="New password" name="newPassword" autoComplete="new-password" {...shared} />
      <Field label="New password again" name="repeated" autoComplete="new-password" {...shared} />
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? "Saving…" : "Change password"}
      </button>
    </form>
  );
}
