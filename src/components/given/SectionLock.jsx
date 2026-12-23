import { Lock } from "lucide-react";
import { useId, useState } from "react";
import { customerServicesApi } from "../../api/client";
import { runsOutAt } from "../../utils/givenList";
import FieldError from "../ui/FieldError";

/** Asks for the page's own password. `note` replaces what it says about the lock. */
export default function SectionLock({ note, onUnlock }) {
  const errorId = useId();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!password) {
      setError("Password is required.");
      return;
    }
    setBusy(true);
    try {
      const { token, expiresIn } = (await customerServicesApi.unlock(password)).data;
      onUnlock({ token, until: runsOutAt(expiresIn) });
    } catch (err) {
      setError(err.message);
      setPassword("");
      setBusy(false);
    }
  };

  return (
    <form className="given-lock" noValidate onSubmit={submit}>
      <Lock size={22} aria-hidden="true" />
      <h1>Customer services</h1>
      <p className="muted">
        {note || "This page has its own password. It locks again when you leave it."}
      </p>
      <div className="field">
        <label>
          <span>Password</span>
          <input
            type="password"
            value={password}
            autoFocus
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={(e) => {
              setPassword(e.target.value);
              setError("");
            }}
          />
        </label>
        <span id={errorId}>
          <FieldError message={error} />
        </span>
      </div>
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? "Unlocking…" : "Unlock"}
      </button>
    </form>
  );
}
