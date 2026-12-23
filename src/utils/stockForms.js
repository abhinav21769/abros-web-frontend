// What the medicine and batch forms start with and what they send.

import { formatCurrencyExact } from "./gstReport";
import { toDateInputValue } from "./dateUtils";

const PTR_BELOW_MRP = 0.238;
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

export const PTR_RULE = "23.8% below MRP";

export function ptrFromMrp(mrp) {
  const value = Number(mrp);
  if (!value || value < 0) return 0;
  return Math.round(value * (1 - PTR_BELOW_MRP) * 100) / 100;
}

/** The PTR a form will save, and the one it replaces when that is another. */
export function ptrNote(mrp, saved) {
  if (!(Number(mrp) > 0)) return "Enter the MRP";
  const ptr = ptrFromMrp(mrp);
  const was = saved != null && Number(saved) !== ptr ? `, was ${formatCurrencyExact(saved)}` : "";
  return `${formatCurrencyExact(ptr)}${was}`;
}

const text = (value) => String(value ?? "");
const isoDate = (value) => new Date(value).toISOString();

export const batchForm = (batch) => ({
  batchNumber: batch.batchNumber || "",
  expiryDate: toDateInputValue(batch.expiryDate),
  quantity: text(batch.quantity ?? 0),
  mrp: text(batch.mrp),
  rate: text(batch.rate),
});

/** A new batch usually costs what the last one did. */
export const newBatchForm = (medicine) => ({
  batchNumber: "",
  expiryDate: "",
  quantity: "",
  mrp: text(medicine.mrp),
  rate: text(medicine.rate),
});

export const batchFromForm = (form) => ({
  batchNumber: form.batchNumber.trim(),
  expiryDate: isoDate(form.expiryDate),
  quantity: Number(form.quantity) || 0,
  mrp: Number(form.mrp),
  rate: Number(form.rate),
  ptr: ptrFromMrp(form.mrp),
});

/**
 * The batches to send back with a change made to one of them. A medicine saved
 * before batches existed keeps its stock on itself; the server makes a batch of
 * it only while it has none, so it has to be sent along as one.
 */
export function batchesToSave(medicine) {
  if (medicine.batches?.length > 0) return [...medicine.batches];
  if (!medicine.batchNumber && medicine.rate == null) return [];
  return [
    {
      batchNumber: medicine.batchNumber || "BATCH-01",
      expiryDate: medicine.expiryDate || new Date(Date.now() + YEAR_MS).toISOString(),
      quantity: medicine.quantity ?? 0,
      mrp: medicine.mrp ?? medicine.rate ?? 0,
      rate: medicine.rate ?? medicine.mrp ?? 0,
      ptr: medicine.ptr ?? medicine.rate ?? 0,
    },
  ];
}

const sameNumber = (a, b) => (a || "").trim().toLowerCase() === (b || "").trim().toLowerCase();

/** Found by its number: its place may have changed since the list was loaded. */
export const findBatch = (batches, batchNumber) =>
  batches.findIndex((batch) => sameNumber(batch.batchNumber, batchNumber));

export const medicineForm = (medicine) => ({
  name: text(medicine?.name),
  packagingType: text(medicine?.packagingType),
  manufacturer: text(medicine?.manufacturer),
  gstRate: text(medicine?.gstRate ?? 5),
  hsn: text(medicine?.hsn),
  description: text(medicine?.description),
  // A new medicine comes with its first batch.
  ...(medicine ? {} : { batchNumber: "", expiryDate: "", quantity: "", mrp: "", rate: "" }),
});

export function medicineFromForm(form) {
  const details = {
    name: form.name.trim(),
    packagingType: form.packagingType.trim(),
    manufacturer: form.manufacturer.trim(),
    gstRate: Number(form.gstRate),
    hsn: form.hsn.trim(),
    description: form.description.trim(),
  };
  return "mrp" in form ? { ...details, ...batchFromForm(form) } : details;
}
