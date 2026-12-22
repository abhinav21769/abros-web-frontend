import { daysUntil } from "./dashboardMetrics";

// The expiry date is the last day a batch may be sold, in Indian calendar days.
// Mirrors utils/batchExpiry.js on the backend, which enforces it.
export function isBatchExpired(batch, now = new Date()) {
  const days = daysUntil(batch?.expiryDate, now);
  return days != null && days < 0;
}

// Units of a medicine a new sale may use, leaving out expired batches.
export function getSellableQuantity(medicine, now = new Date()) {
  const batches = medicine?.batches?.length > 0 ? medicine.batches : [medicine];
  return batches.reduce(
    (sum, batch) => (isBatchExpired(batch, now) ? sum : sum + (Number(batch?.quantity) || 0)),
    0,
  );
}

function sameBatch(a, b) {
  return String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
}

export function findBatch(medicine, batchNumber) {
  if (!batchNumber?.trim()) return null;
  return medicine?.batches?.find((batch) => sameBatch(batch.batchNumber, batchNumber)) || null;
}

// A bill being edited keeps the units it already sold, even from a batch that
// has expired since, so that batch has to stay available to it.
export function isBatchOnInvoice(invoice, medicineId, batchNumber) {
  return Boolean(
    invoice?.items?.some(
      (item) =>
        getMedicineId(item.medicine) === medicineId && sameBatch(item.batchNumber, batchNumber),
    ),
  );
}

export function getLineUnits(item) {
  return (Number(item?.quantity) || 0) + (Number(item?.free) || 0);
}

function getMedicineId(value) {
  if (!value) return "";
  return String(value._id || value);
}

export function getAvailableStockForLine({
  formItems,
  medicines,
  lineIndex,
  editingInvoice,
  formStatus,
}) {
  const item = formItems[lineIndex];
  const medicineId = getMedicineId(item?.medicine);
  if (!medicineId) return null;

  const medicine = medicines.find((med) => med._id === medicineId);
  if (!medicine) return 0;

  const selectedBatchNum = item?.batchNumber?.trim();
  let available = 0;

  if (selectedBatchNum && medicine.batches && medicine.batches.length > 0) {
    const batch = medicine.batches.find(
      (b) => b.batchNumber.toLowerCase() === selectedBatchNum.toLowerCase(),
    );
    available = batch && !isBatchExpired(batch) ? Number(batch.quantity) || 0 : 0;
  } else {
    available = getSellableQuantity(medicine);
  }

  const invoiceWasActive =
    editingInvoice && editingInvoice.status !== "cancelled";
  const formIsActive = formStatus !== "cancelled";

  if (invoiceWasActive && formIsActive) {
    editingInvoice.items.forEach((orig) => {
      if (getMedicineId(orig.medicine) === medicineId) {
        if (!selectedBatchNum || (orig.batchNumber && orig.batchNumber.toLowerCase() === selectedBatchNum.toLowerCase())) {
          available += getLineUnits(orig);
        }
      }
    });
  }

  formItems.forEach((line, index) => {
    if (index === lineIndex) return;
    if (getMedicineId(line.medicine) === medicineId) {
      if (!selectedBatchNum || (line.batchNumber && line.batchNumber.toLowerCase() === selectedBatchNum.toLowerCase())) {
        available -= getLineUnits(line);
      }
    }
  });

  return Math.max(available, 0);
}

export function getMedicineStockLabel(medicine, medicines, formItems, editingInvoice, formStatus) {
  if (!medicine) return "";
  const index = formItems.findIndex(
    (item) => getMedicineId(item.medicine) === medicine._id,
  );
  if (index < 0) {
    return `Stock: ${getSellableQuantity(medicine)}`;
  }
  const available = getAvailableStockForLine({
    formItems,
    medicines,
    lineIndex: index,
    editingInvoice,
    formStatus,
  });
  return `Available: ${available ?? 0}`;
}
