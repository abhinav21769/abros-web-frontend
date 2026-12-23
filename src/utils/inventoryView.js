// Stock rules shared by the Dashboard and the Inventory page.

import { isBatchExpired } from "./invoiceStock";

const LOW_STOCK_BELOW = 200;

// "out" at zero, "low" below the reorder level, otherwise "ok".
export function stockLevel(quantity) {
  const qty = Number(quantity) || 0;
  if (qty <= 0) return "out";
  return qty < LOW_STOCK_BELOW ? "low" : "ok";
}

// The index of the batch a sale draws from first when none is chosen: the
// earliest to expire of those that are in date and hold stock (FEFO). -1 when
// there is none.
export function sellsFirst(batches, now = new Date()) {
  return batches.reduce((first, batch, index) => {
    if (!(Number(batch.quantity) > 0) || !batch.expiryDate || isBatchExpired(batch, now)) return first;
    if (first < 0) return index;
    return new Date(batch.expiryDate) < new Date(batches[first].expiryDate) ? index : first;
  }, -1);
}
