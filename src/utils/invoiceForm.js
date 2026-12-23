import { formatCalendarDate, getTodayDateInputValue, toDateInputValue, toInvoiceDatePayload } from "./dateUtils";
import { getAvailableStockForLine, getLineUnits, isBatchExpired } from "./invoiceStock";
import { calculateInvoiceTax } from "./invoiceTax";

const newKey = () => Math.random().toString(36).substring(2, 9);

export function newLine() {
  return {
    _key: newKey(),
    medicine: "",
    medicineName: "",
    batchNumber: "",
    expiryDate: "",
    mrp: "",
    hsn: "",
    gstRate: "5",
    discount: "0",
    quantity: "1",
    free: "0",
    ptr: "",
    rate: "",
  };
}

export function newInvoiceForm(invoiceNumber, customer = "") {
  return {
    invoiceNumber,
    customer,
    supplier: "",
    supplierAddress: "",
    supplierContact: "",
    supplierDlNo: "",
    supplierGstin: "",
    status: "pending",
    paymentType: "credit",
    // Read when the form opens: a tab left open overnight must not bill yesterday.
    invoiceDate: getTodayDateInputValue(),
    paidAt: "",
    refreshCustomerDetails: false,
    items: [newLine()],
  };
}

export function formFromInvoice(invoice) {
  return {
    invoiceNumber: invoice.invoiceNumber,
    // A deleted customer still has saved details on the bill, but no id.
    customer:
      invoice.customer?._id || (typeof invoice.customer === "string" ? invoice.customer : ""),
    refreshCustomerDetails: false,
    supplier: invoice.supplier || "",
    supplierAddress: invoice.supplierAddress || "",
    supplierContact: invoice.supplierContact || "",
    supplierDlNo: invoice.supplierDlNo || "",
    supplierGstin: invoice.supplierGstin || "",
    status: invoice.status,
    paymentType: invoice.paymentType || "credit",
    invoiceDate: toDateInputValue(invoice.invoiceDate),
    paidAt: invoice.status === "paid" ? toDateInputValue(invoice.paidAt) : "",
    items: invoice.items.map((i) => ({
      _key: i._id || newKey(),
      medicine: i.medicine?._id || i.medicine || "",
      medicineName: i.medicineName,
      batchNumber: i.batchNumber || i.medicine?.batchNumber || "",
      expiryDate: toDateInputValue(i.expiryDate || i.medicine?.expiryDate),
      mrp: String(i.mrp ?? i.medicine?.mrp ?? ""),
      hsn: i.hsn || i.medicine?.hsn || "",
      gstRate: String(i.gstRate ?? i.medicine?.gstRate ?? 5),
      discount: String(i.discount ?? 0),
      quantity: String(i.quantity),
      free: String(i.free ?? 0),
      ptr: String(i.rate),
      // A purchase is billed at this rate, so it keeps the one it was saved
      // with. On a sale it only shows what the medicine cost.
      rate: String(
        invoice.invoiceType === "purchase"
          ? i.rate
          : (i.sourceBatch?.rate ?? i.medicine?.rate ?? ""),
      ),
    })),
  };
}

export function getMedicineDefaultRate(med, type = "sale") {
  if (type === "purchase") return med?.rate ?? med?.mrp ?? "";
  if (med?.ptr != null && med.ptr !== "") return med.ptr;
  return med?.rate ?? med?.mrp ?? "";
}

// The batch a line starts on: the first one added that has stock. A sale never
// starts from an expired batch. A purchase only borrows the batch's details, so
// any will do.
export function pickActiveBatch(med, type) {
  const all = med?.batches || [];
  const inDate = type === "purchase" ? all : all.filter((b) => !isBatchExpired(b));
  const batches = inDate.length > 0 ? inDate : all;
  return batches.find((b) => b.quantity > 0) || batches[0] || null;
}

// PTR is what a sale line is billed at; it defaults from the batch.
function getBatchPtr(batch, med) {
  if (batch?.ptr != null && batch.ptr !== "") return batch.ptr;
  if (med?.ptr != null && med.ptr !== "") return med.ptr;
  return "";
}

export function withMedicine(line, med, type) {
  const batch = pickActiveBatch(med, type);
  return {
    ...line,
    medicine: med._id,
    medicineName: med.name,
    batchNumber: batch?.batchNumber || med.batchNumber || "",
    expiryDate: toDateInputValue(batch?.expiryDate || med.expiryDate),
    mrp: String(batch?.mrp ?? med.mrp ?? ""),
    ptr: String(getBatchPtr(batch, med)),
    rate: String(batch?.rate ?? getMedicineDefaultRate(med, type)),
    hsn: med.hsn || "",
    gstRate: String(med.gstRate ?? 5),
  };
}

export function withBatch(line, batchNumber, med, type) {
  const next = { ...line, batchNumber };
  if (!med?.batches?.length) return next;
  // No batch picked means the server chooses at save time, so show the prices of
  // the batch the line would start on.
  const batch =
    med.batches.find((b) => b.batchNumber === batchNumber) ||
    (batchNumber ? null : pickActiveBatch(med, type));
  if (!batch) return next;
  return {
    ...next,
    expiryDate: toDateInputValue(batch.expiryDate),
    mrp: String(batch.mrp ?? ""),
    ptr: String(getBatchPtr(batch, med)),
    rate: String(batch.rate ?? line.rate),
  };
}

export function batchOptionLabel(batch) {
  const expiry = `${isBatchExpired(batch) ? "Expired" : "Exp"}: ${formatCalendarDate(batch.expiryDate) || "—"}`;
  return `${batch.batchNumber} (${expiry}, Qty: ${batch.quantity}, Rate: ₹${batch.rate})`;
}

// A sale is billed at PTR; a purchase at the supplier's rate. Either way the
// chosen price is what lands in the line's `rate` field on the payload.
export const priceField = (type) => (type === "purchase" ? "rate" : "ptr");

export const taxableLine = (line, type) => ({
  quantity: Number(line.quantity) || 0,
  rate: Number(line[priceField(type)]) || 0,
  discount: Number(line.discount) || 0,
  gstRate: Number(line.gstRate) || 5,
});

export const invoiceTotals = (form, type) =>
  calculateInvoiceTax(form.items.map((line) => taxableLine(line, type)));

/** Whether anything differs between two forms, whatever keys their lines carry. */
export function isSameForm(a, b) {
  const plain = (form) =>
    JSON.stringify({ ...form, items: form.items.map((line) => ({ ...line, _key: "" })) });
  return plain(a) === plain(b);
}

/** Units of each medicine and batch on the bill that remain once it is saved. */
export function stockLeftAfter({ form, medicines, editing }) {
  const seen = new Set();
  return form.items.flatMap((line, lineIndex) => {
    const key = `${line.medicine}|${line.batchNumber.trim().toLowerCase()}`;
    if (!line.medicine || seen.has(key)) return [];
    seen.add(key);
    // What the other lines take is already out of `available`.
    const available = getAvailableStockForLine({
      formItems: form.items,
      medicines,
      lineIndex,
      editingInvoice: editing,
      formStatus: form.status,
    });
    return [
      {
        key,
        name: line.medicineName,
        batchNumber: line.batchNumber,
        left: available - getLineUnits(line),
      },
    ];
  });
}

export function invoicePayload(form, { type, editing }) {
  const upper = (value) => value.trim().toUpperCase() || undefined;
  const payload = {
    invoiceNumber: form.invoiceNumber,
    invoiceType: type === "purchase" ? "purchase" : "sale",
    status: form.status,
    paymentType: form.paymentType,
    invoiceDate: toInvoiceDatePayload(form.invoiceDate),
    ...(form.status === "paid" ? { paidAt: form.paidAt || getTodayDateInputValue() } : {}),
    items: form.items.map((line) => ({
      medicine: line.medicine,
      medicineName: line.medicineName,
      batchNumber: line.batchNumber || undefined,
      expiryDate: line.expiryDate || undefined,
      mrp: line.mrp != null && line.mrp !== "" ? Number(line.mrp) : undefined,
      hsn: line.hsn || undefined,
      ...taxableLine(line, type),
      quantity: Number(line.quantity),
      free: Number(line.free) || 0,
    })),
  };

  if (type === "purchase") {
    return {
      ...payload,
      supplier: form.supplier.trim(),
      supplierAddress: form.supplierAddress.trim() || undefined,
      supplierContact: form.supplierContact.trim(),
      supplierDlNo: upper(form.supplierDlNo),
      supplierGstin: upper(form.supplierGstin),
    };
  }
  return {
    ...payload,
    customer: form.customer,
    ...(editing && form.refreshCustomerDetails ? { refreshCustomerDetails: true } : {}),
  };
}
