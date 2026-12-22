const LABELS = {
  name: "Name",
  address: "Address",
  contact: "Contact",
  gstin: "GSTIN",
  dlNo: "D.L. No.",
};

/**
 * Where the details printed on a bill differ from the customer's record today.
 * Returns [{ field, label, billed, current }], empty when they match.
 */
export function getCustomerDetailChanges(billed, current) {
  if (!billed || !current) return [];

  return Object.entries(LABELS)
    .map(([field, label]) => ({
      field,
      label,
      billed: billed[field] || "",
      current: current[field] || "",
    }))
    .filter((change) => change.billed !== change.current);
}
