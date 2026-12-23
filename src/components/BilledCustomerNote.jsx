import { getCustomerDetailChanges } from "../utils/customerDetails";

/**
 * Shown while editing a bill whose customer has changed since it was issued.
 * The bill keeps its own details unless the user opts in to the latest ones.
 */
export default function BilledCustomerNote({ billed, current, refresh, onRefreshChange }) {
  const changes = getCustomerDetailChanges(billed, current);
  if (changes.length === 0) return null;

  return (
    <div className="form-note full-width">
      <p>This customer&apos;s details have changed since this bill was issued.</p>
      <ul>
        {changes.map(({ field, label, billed: old, current: latest }) => (
          <li key={field}>
            {label}: this bill has <strong>{old || "none"}</strong>, customer now has{" "}
            <strong>{latest || "none"}</strong>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        aria-pressed={refresh}
        onClick={() => onRefreshChange(!refresh)}
      >
        {refresh ? "Keep this bill's details" : "Update customer details on this bill"}
      </button>
      {refresh && <p>The latest details will be used when you update the invoice.</p>}
    </div>
  );
}
