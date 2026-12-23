import { useState } from "react";
import CalendarPicker from "./ui/CalendarPicker";
import Modal from "./ui/Modal";
import {
  formatCalendarDate,
  getTodayDateInputValue,
  toDateInputValue,
} from "../utils/dateUtils";

// Asks on which day the money came in before an invoice is marked paid.
export default function PaymentDateModal({ invoice, onConfirm, onClose }) {
  const today = getTodayDateInputValue();
  const invoiceDay = toDateInputValue(invoice?.invoiceDate);
  const [paidOn, setPaidOn] = useState(today);
  const [saving, setSaving] = useState(false);

  const invalid =
    !paidOn || paidOn > today || (invoiceDay && paidOn < invoiceDay);

  const handleConfirm = async () => {
    if (invalid || saving) return;
    setSaving(true);
    try {
      await onConfirm(paidOn);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Mark invoice as paid"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            onClick={handleConfirm}
            disabled={invalid || saving}
          >
            {saving ? "Saving..." : "Mark as paid"}
          </button>
        </>
      }
    >
      <div className="input-group">
        <label>Payment received on ({invoice?.invoiceNumber})</label>
        <CalendarPicker
          value={paidOn}
          onChange={setPaidOn}
          min={invoiceDay || undefined}
          max={today}
        />
        <p style={{ margin: "8px 0 0", fontSize: "0.85rem", color: "var(--text-muted)" }}>
          Selected: {paidOn ? formatCalendarDate(paidOn) : "none"}
        </p>
      </div>
    </Modal>
  );
}
