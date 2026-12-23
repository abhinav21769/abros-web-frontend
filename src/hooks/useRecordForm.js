import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useToast } from "../context/ToastContext";
import { clearFieldError } from "../utils/formValidation";
import useLeaveGuard from "./useLeaveGuard";

// A box added to a list of values and left empty is not something that was typed.
const typed = (value) => (Array.isArray(value) ? value.filter(Boolean).join("\n") : value);

/**
 * One form's values, errors and saving, for `components/ui/RecordForm`.
 * `onGuard` gets the function the page has to ask before it puts something else in
 * the form's place, so unsaved work is never lost silently. `kept` are values that
 * were typed before, and not saved: the form goes on with them.
 */
export default function useRecordForm(start, onGuard, kept) {
  const toast = useToast();
  const location = useLocation();
  const [path] = useState(location.pathname);
  const [initial] = useState(start);
  const [form, setForm] = useState(kept || initial);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState("");
  const root = useRef(null);
  const dirty = Object.keys(initial).some((name) => typed(form[name]) !== typed(initial[name]));
  const leave = useLeaveGuard(dirty, (to) => to === path);
  const { guard, release } = leave;

  useEffect(() => {
    onGuard(guard);
    return () => onGuard(null);
  }, [onGuard, guard]);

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
