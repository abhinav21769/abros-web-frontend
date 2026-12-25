import { formatCalendarDate } from "./dateUtils";
import { formatCurrencyExact } from "./gstReport";
import { roleLabel } from "./accountForm";

const text = (value) => String(value);
const words = (names) => (value) => names[value] || String(value);

// How each thing that can change is called and written.
const FIELDS = {
  customer: ["Customer", text],
  customerAddress: ["Address", text],
  customerContact: ["Phone", text],
  customerGstin: ["GSTIN", text],
  customerDlNo: ["Drug licence", text],
  supplier: ["Supplier", text],
  supplierAddress: ["Address", text],
  supplierContact: ["Phone", text],
  supplierGstin: ["GSTIN", text],
  supplierDlNo: ["Drug licence", text],
  invoiceDate: ["Bill date", formatCalendarDate],
  status: ["Status", words({ paid: "Paid", pending: "Unpaid", cancelled: "Cancelled" })],
  paymentType: ["Payment", words({ cash: "Cash", credit: "Credit" })],
  paidAt: ["Paid on", formatCalendarDate],
  total: ["Total", formatCurrencyExact],
  notes: ["Notes", text],
  name: ["Name", text],
  role: ["Role", roleLabel],
  isActive: ["Can sign in", (value) => (value ? "Yes" : "No")],
};

const isPaid = (change) => change.field === "status" && change.to === "paid";

/** What happened, to follow the name of who did it. */
export function describeActivity({ subject, action, label, billType, actor, subjectId, changes }) {
  if (subject === "user") {
    if (action === "password") {
      return actor.user === subjectId ? "changed their own password" : `set a new password for ${label}`;
    }
    return `${{ created: "added", updated: "changed", deleted: "removed" }[action]} the account ${label}`;
  }
  const bill = `${billType === "purchase" ? "purchase" : "sale"} bill ${label}`;
  if (action === "updated" && changes?.some(isPaid)) return `marked ${bill} paid`;
  return `${{ created: "made", updated: "changed", deleted: "deleted" }[action]} ${bill}`;
}

/** The lines of a bill that are only in one of the two lists. */
function lineChanges(from, to) {
  const before = from || [];
  const after = to || [];
  return [
    ...before.filter((line) => !after.includes(line)).map((line) => ({ label: "Was", to: line })),
    ...after.filter((line) => !before.includes(line)).map((line) => ({ label: "Now", to: line })),
  ];
}

/** Each change as a label with what it was and what it is now, ready to show. */
export function describeChanges(changes = []) {
  return changes.flatMap(({ field, from, to }) => {
    if (field === "items") return lineChanges(from, to);
    const [label, write] = FIELDS[field] || [field, text];
    const show = (value) => (value === null || value === undefined ? "Nothing" : write(value));
    return { label, from: show(from), to: show(to) };
  });
}

/** Day and time in India, wherever the app is opened. */
export const formatMoment = (value) =>
  `${formatCalendarDate(value)}, ${new Date(value).toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
  })}`;
