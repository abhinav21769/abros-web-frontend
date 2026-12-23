// What the customer form starts with and what it sends.

import { formatDlNumbers, parseDlNumbers } from "./dlNumbers";
import { validateCustomerForm } from "./formValidation";

const clean = (value) => value.replace(/\s/g, "").toUpperCase();

export function customerForm(customer) {
  const licences = parseDlNumbers(customer?.dlNo);
  return {
    name: customer?.name || "",
    address: customer?.address || "",
    contact: customer?.contact || "",
    gstin: customer?.gstin || "",
    dlNos: licences.length > 0 ? licences : [""],
  };
}

export const customerFromForm = (form) => ({
  name: form.name.trim(),
  address: form.address.trim(),
  contact: clean(form.contact) || undefined,
  gstin: clean(form.gstin) || undefined,
  // Sent even when empty, so removing the last licence is saved.
  dlNo: formatDlNumbers(form.dlNos),
});

/** `customer` is the saved one when it is being edited. */
export function customerErrors(form, customer) {
  const errors = validateCustomerForm({
    ...form,
    contact: clean(form.contact),
    gstin: clean(form.gstin),
  });
  // The server leaves these as they were when they come back empty. Saying so
  // beats a "saved" that did not remove anything.
  if (customer?.contact && !form.contact.trim()) {
    errors.contact = "A saved phone number can be changed, but not removed.";
  }
  if (customer?.gstin && !form.gstin.trim()) {
    errors.gstin = "A saved GSTIN can be changed, but not removed.";
  }
  return errors;
}
