import { useId } from "react";
import FieldError from "./FieldError";

/**
 * A labelled input and its error. `children` draws something other than an
 * input: it is a function that gets the shared props.
 */
export default function Field({ label, name, form, errors, onChange, className = "", children, ...input }) {
  const errorId = useId();
  const error = errors[name];
  const shared = {
    name,
    value: form[name],
    onChange: (e) => onChange(name, e.target.value),
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? errorId : undefined,
  };
  return (
    <div className={`field ${className}`.trim()}>
      <label>
        <span>{label}</span>
        {children ? children(shared) : <input {...shared} {...input} />}
      </label>
      <span id={errorId}>
        <FieldError message={error} />
      </span>
    </div>
  );
}
