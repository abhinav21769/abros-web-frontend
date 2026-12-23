import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import logger from "../utils/logger";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import {
  Plus,
  Pencil,
  Trash2,
  X,
  Download,
  Eye,
  Printer,
  Share2,
  ChevronDown,
} from "lucide-react";
import SearchSelect from "../components/SearchSelect";
import PageHeader from "../components/ui/PageHeader";
import Pagination from "../components/ui/Pagination";
import Modal from "../components/ui/Modal";
import CalendarPicker from "../components/ui/CalendarPicker";
import FieldError from "../components/ui/FieldError";
import LottieLoader from "../components/ui/LottieLoader";
import InvoicePreviewModal from "../components/InvoicePreviewModal";
import AddMedicineModal from "../components/AddMedicineModal";
import useFormRoute from "../hooks/useFormRoute";
import BilledCustomerNote from "../components/BilledCustomerNote";
import { invoicesApi, customersApi, medicinesApi } from "../api/client";
import { useToast } from "../context/ToastContext";
import {
  downloadInvoicePdf,
  printInvoicePdf,
  shareInvoicePdf,
} from "../utils/invoiceExport";
import {
  formatCalendarDate,
  formatDateTime,
  getTodayDateInputValue,
  toDateInputValue,
  toInvoiceDatePayload,
} from "../utils/dateUtils";

import { calculateInvoiceTax, GST_RATE_OPTIONS } from "../utils/invoiceTax";
import {
  getAvailableStockForLine,
  getSellableQuantity,
  isBatchExpired,
  isBatchOnInvoice,
} from "../utils/invoiceStock";
import {
  clearFieldError,
  fieldClass,
  hasErrors,
  validateInvoiceForm,
} from "../utils/formValidation";

function makeEmptyItem() {
  return {
    _key: Math.random().toString(36).substring(2, 9),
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

const emptyForm = {
  invoiceNumber: "",
  customer: "",
  supplier: "",
  supplierAddress: "",
  supplierContact: "",
  supplierDlNo: "",
  supplierGstin: "",
  status: "pending",
  paymentType: "credit",
  invoiceDate: getTodayDateInputValue(),
  paidAt: "",
  refreshCustomerDetails: false,
  items: [makeEmptyItem()],
};

const INVOICE_TABS = [
  { id: "sale", label: "Sale" },
  { id: "purchase", label: "Purchase" },
];

function resolveInvoiceType(value) {
  return value === "purchase" ? "purchase" : "sale";
}

function formatCurrency(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
  }).format(Number(value) || 0);
}

// Asks on which day the money came in before an invoice is marked paid. It is
// portalled to <body> so the table row's stacking context cannot clip it.
function PaymentDateModal({ invoice, onConfirm, onClose }) {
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

  return createPortal(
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
    </Modal>,
    document.body,
  );
}

function QuickStatusBadge({ item, onStatusChange }) {
  const [open, setOpen] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [pickingPaymentDate, setPickingPaymentDate] = useState(false);
  const dropdownRef = useRef(null);

  const status = item?.status || "pending";
  const isPending = String(status).toLowerCase() === "pending";
  const isPaid = String(status).toLowerCase() === "paid";
  const paidDateVal = item?.paidAt || (isPaid ? (item?.updatedAt || item?.invoiceDate) : null);
  const formattedDate = paidDateVal ? formatDateTime(paidDateVal) : "";

  const map = {
    paid: "badge-success",
    pending: "badge-warning",
    cancelled: "badge-danger",
  };

  useEffect(() => {
    if (!open) return undefined;
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const timer = setTimeout(() => {
      document.addEventListener("click", handleClickOutside);
    }, 10);

    return () => {
      clearTimeout(timer);
      document.removeEventListener("click", handleClickOutside);
    };
  }, [open]);

  // Non-pending statuses render standard badge without dropdown
  if (!isPending) {
    return (
      <span
        className={`badge ${map[status] || "badge-neutral"}${isPaid && formattedDate ? " badge-has-tooltip" : ""}`}
        title={isPaid && formattedDate ? `Paid on: ${formattedDate}` : undefined}
        style={isPaid ? { cursor: "pointer" } : undefined}
      >
        {status}
        {isPaid && formattedDate && (
          <span className="badge-tooltip">Paid on: {formattedDate}</span>
        )}
      </span>
    );
  }

  const applyStatus = async (newStatus, paidAt) => {
    setUpdating(true);
    try {
      await onStatusChange(item._id, newStatus, paidAt);
    } catch (err) {
      logger.error("Invoice status update failed", err);
    } finally {
      setUpdating(false);
    }
  };

  const handleSelectStatus = async (newStatus) => {
    setOpen(false);
    if (newStatus === status) return;
    // Paid needs the day the payment arrived, so ask for it first.
    if (newStatus === "paid") {
      setPickingPaymentDate(true);
      return;
    }
    // Cancelling deletes the bill on the server and releases its number.
    if (
      newStatus === "cancelled" &&
      !confirm(
        `Cancel ${item.invoiceNumber}? The bill is removed and its number goes back to the series.`,
      )
    ) {
      return;
    }
    await applyStatus(newStatus);
  };

  return (
    <div
      ref={dropdownRef}
      style={{
        position: "relative",
        display: "inline-block",
        zIndex: open ? 99999 : 1,
      }}
    >
      <button
        type="button"
        className={`badge ${map[status] || "badge-neutral"}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        disabled={updating}
        title="Click to change status"
        style={{
          border: "none",
          cursor: "pointer",
          display: "inline-flex",
          alignItems: "center",
          gap: "4px",
          fontFamily: "inherit",
        }}
      >
        <span>{updating ? "..." : status}</span>
        <ChevronDown size={11} style={{ opacity: 0.8 }} />
      </button>

      {open && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            zIndex: 999999,
            background: "var(--surface)",
            border: "1px solid var(--border-strong, var(--border))",
            borderRadius: "var(--radius-md)",
            boxShadow: "0 10px 30px rgba(0, 0, 0, 0.4)",
            padding: "4px",
            minWidth: "120px",
            display: "flex",
            flexDirection: "column",
            gap: "2px",
          }}
        >
          {["pending", "paid", "cancelled"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleSelectStatus(st);
              }}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                padding: "6px 10px",
                fontSize: "0.78rem",
                fontWeight: st === status ? 700 : 500,
                borderRadius: "var(--radius-sm)",
                border: "none",
                background: st === status ? "var(--surface-elevated)" : "transparent",
                color: "var(--text-main)",
                cursor: "pointer",
                textAlign: "left",
                width: "100%",
                textTransform: "capitalize",
              }}
            >
              <span className={`badge ${map[st]}`} style={{ padding: "2px 6px", fontSize: "0.68rem" }}>
                {st}
              </span>
            </button>
          ))}
        </div>
      )}

      {pickingPaymentDate && (
        <PaymentDateModal
          invoice={item}
          onClose={() => setPickingPaymentDate(false)}
          onConfirm={async (paidAt) => {
            setPickingPaymentDate(false);
            await applyStatus("paid", paidAt);
          }}
        />
      )}
    </div>
  );
}

export function CustomerSearchSelect({ customers, value, onChange, hasError }) {
  const options = useMemo(
    () =>
      customers.map((c) => ({
        value: c._id,
        label: c.name,
        sublabel: [c.contact, c.gstin ? `GST: ${c.gstin}` : null]
          .filter(Boolean)
          .join(" • "),
        searchText: [c.name, c.contact, c.gstin].filter(Boolean).join(" "),
        triggerLabel: `${c.name}${c.contact ? ` (${c.contact})` : ""}`,
      })),
    [customers],
  );

  return (
    <SearchSelect
      options={options}
      value={value}
      onSelect={(id) => onChange({ target: { name: "customer", value: id } })}
      placeholder="Select customer..."
      searchPlaceholder="Search customer by name, phone, GSTIN..."
      noResultsLabel="No customer found matching"
      hasError={hasError}
    />
  );
}

function paymentTypeLabel(paymentType) {
  return paymentType === "cash" ? "Cash" : "Credit";
}

// The last field Tab visits on a line item. The remove button trails it in the
// DOM but is not a field, and the read-only Rate box is out of the tab order.
function lastFieldOfLine(row) {
  const fields = row.querySelectorAll(
    '.searchable-select-trigger, select, input:not([tabindex="-1"])',
  );
  return fields[fields.length - 1] || null;
}

function getMedicineDefaultRate(med, invoiceType = "sale") {
  if (invoiceType === "purchase") {
    return med?.rate ?? med?.mrp ?? "";
  }
  if (med?.ptr != null && med.ptr !== "") return med.ptr;
  return med?.rate ?? med.mrp ?? "";
}

// The batch a sale line draws from when no batch is picked explicitly (FEFO).
function pickActiveBatch(med, invoiceType) {
  const all = med?.batches || [];
  // A sale never starts from an expired batch. A purchase only borrows the
  // batch's details, so any will do.
  const inDate = invoiceType === "purchase" ? all : all.filter((b) => !isBatchExpired(b));
  const batches = inDate.length > 0 ? inDate : all;
  return batches.find((b) => b.quantity > 0) || batches[0] || null;
}

function getBatchOptionLabel(batch) {
  const expiry = `${isBatchExpired(batch) ? "Expired" : "Exp"}: ${formatCalendarDate(batch.expiryDate) || "—"}`;
  return `${batch.batchNumber} (${expiry}, Qty: ${batch.quantity}, Rate: ₹${batch.rate})`;
}

// PTR is what a sale line is billed at; it defaults from the batch.
function getBatchPtr(batch, med) {
  if (batch?.ptr != null && batch.ptr !== "") return batch.ptr;
  if (med?.ptr != null && med.ptr !== "") return med.ptr;
  return "";
}

export default function Invoices() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabFromUrl = resolveInvoiceType(searchParams.get("type"));
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [medicines, setMedicines] = useState([]);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [previewInvoice, setPreviewInvoice] = useState(null);
  const [newMedicineLineIndex, setNewMedicineLineIndex] = useState(null);
  const itemsRef = useRef(null);
  const [invoiceType, setInvoiceType] = useState(tabFromUrl);
  const isPurchase = invoiceType === "purchase";

  useEffect(() => {
    setInvoiceType(tabFromUrl);
    setPage(1);
    setSearch("");
    setPaymentFilter("");
    setStatusFilter("");
  }, [tabFromUrl]);

  const fetchItems = useCallback(() => {
    setLoading(true);
    const params = { page, limit, invoiceType };
    if (search) params.search = search;
    if (paymentFilter) params.paymentType = paymentFilter;
    if (statusFilter) params.status = statusFilter;

    invoicesApi
      .list(params)
      .then((res) => {
        setItems(res.data.items);
        setPagination(res.data.pagination);
      })
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, [page, limit, search, paymentFilter, statusFilter, invoiceType, toast]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const loadFormData = async (type = invoiceType) => {
    const [allCustomers, allMedicines, numRes] = await Promise.all([
      customersApi.listAll(),
      medicinesApi.listAll({ expired: "false" }),
      invoicesApi.generateNumber(type),
    ]);
    setCustomers(allCustomers);
    setMedicines(allMedicines);
    return {
      invoiceNumber: numRes.data.invoiceNumber,
      medicines: allMedicines,
    };
  };

  const handleTabChange = (type) => {
    setSearchParams(type === "purchase" ? { type: "purchase" } : {}, {
      replace: true,
    });
  };

  // Loads what the form needs and fills it in; resolves false when the form
  // cannot open (the reason has already been toasted).
  const prepareCreate = async () => {
    try {
      const { invoiceNumber, medicines: activeMedicines } =
        await loadFormData(invoiceType);
      if (activeMedicines.length === 0 && invoiceType !== "purchase") {
        toast.error("Add medicines to inventory before creating an invoice.");
        return false;
      }
      setEditing(null);
      setForm({ ...emptyForm, invoiceNumber, items: [makeEmptyItem()] });
      setFormErrors({});
      return true;
    } catch (err) {
      toast.error(err.message);
      return false;
    }
  };

  const prepareEdit = async (item) => {
    try {
      await loadFormData(item.invoiceType || "sale");
      setEditing(item);
      setForm({
        invoiceNumber: item.invoiceNumber,
        // A deleted customer still has saved details on the bill, but no id.
        customer:
          item.customer?._id ||
          (typeof item.customer === "string" ? item.customer : ""),
        refreshCustomerDetails: false,
        supplier: item.supplier || "",
        supplierAddress: item.supplierAddress || "",
        supplierContact: item.supplierContact || "",
        supplierDlNo: item.supplierDlNo || "",
        supplierGstin: item.supplierGstin || "",
        status: item.status,
        paymentType: item.paymentType || "credit",
        invoiceDate: toDateInputValue(item.invoiceDate),
        paidAt: item.status === "paid" ? toDateInputValue(item.paidAt) : "",
        items: item.items.map((i) => ({
          _key: i._id || Math.random().toString(36).substring(2, 9),
          medicine: i.medicine?._id || i.medicine || "",
          medicineName: i.medicineName,
          batchNumber: i.batchNumber || i.medicine?.batchNumber || "",
          expiryDate: i.expiryDate ? toDateInputValue(i.expiryDate) : (i.medicine?.expiryDate ? toDateInputValue(i.medicine.expiryDate) : ""),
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
            item.invoiceType === "purchase"
              ? i.rate
              : (i.sourceBatch?.rate ?? i.medicine?.rate ?? ""),
          ),
        })),
      });
      setFormErrors({});
      return true;
    } catch (err) {
      toast.error(err.message);
      return false;
    }
  };

  // On mobile every dialog is a page: /invoices/new, /invoices/:id/edit,
  // /invoices/:id/preview, and .../add-medicine on top of either form. The list
  // (with its tab, search and paging) stays mounted behind them, and the
  // `?type=purchase` query rides along on each URL.
  const nav = useFormRoute("/invoices", async ([first, second], { close }) => {
    if (first === "new") {
      if (!(await prepareCreate())) close();
      return;
    }
    try {
      const res = await invoicesApi.get(first);
      if (second === "edit") {
        if (!(await prepareEdit(res.data))) close();
      } else if (second === "preview") {
        setPreviewInvoice(res.data);
      }
    } catch (err) {
      toast.error(err.message);
      close();
    }
  });
  const [routeId, routeKind] = nav.segments;
  const formRouteActive = routeId === "new" || routeKind === "edit";
  const previewRouteActive = routeKind === "preview";
  const addMedicineRouteActive = nav.segments[nav.segments.length - 1] === "add-medicine";
  const routeFormReady = routeKind !== "edit" || editing?._id === routeId;
  const formOpen =
    (nav.isMobile ? formRouteActive : modalOpen || formRouteActive) && routeFormReady;
  const previewOpen =
    Boolean(previewInvoice) &&
    (!nav.isMobile || (previewRouteActive && previewInvoice._id === routeId));
  const addMedicineOpen = nav.isMobile
    ? addMedicineRouteActive
    : newMedicineLineIndex != null || addMedicineRouteActive;

  const openCreate = async () => {
    if (!(await prepareCreate())) return;
    if (nav.isMobile) nav.open("new");
    else setModalOpen(true);
  };

  const closeForm = () => {
    setModalOpen(false);
    if (formRouteActive) nav.close();
  };

  const openPreview = (item) => {
    setPreviewInvoice(item);
    if (nav.isMobile) nav.open(`${item._id}/preview`);
  };

  const closePreview = () => {
    setPreviewInvoice(null);
    if (previewRouteActive) nav.close();
  };

  const openAddMedicine = (lineIndex) => {
    setNewMedicineLineIndex(lineIndex);
    if (nav.isMobile) nav.open(`${nav.key}/add-medicine`);
  };

  const closeAddMedicine = () => {
    setNewMedicineLineIndex(null);
    if (addMedicineRouteActive) nav.close();
  };

  const handleMedicineCreated = (medicine) => {
    setMedicines((prev) => {
      if (prev.some((item) => item._id === medicine._id)) return prev;
      return [...prev, medicine];
    });

    if (newMedicineLineIndex != null) {
      handleItemChange(newMedicineLineIndex, "medicine", medicine._id);
    }
    setNewMedicineLineIndex(null);
  };

  const openEdit = async (item) => {
    if (!(await prepareEdit(item))) return;
    if (nav.isMobile) nav.open(`${item._id}/edit`);
    else setModalOpen(true);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]: value,
      ...(name === "paymentType"
        ? { status: value === "cash" ? "paid" : "pending" }
        : {}),
    }));
    setFormErrors((prev) => clearFieldError(prev, name));
  };

  const itemFieldError = (index, field) =>
    formErrors[`items.${index}.${field}`];

  const handleItemChange = (index, field, value) => {
    setForm((prev) => {
      const items = [...prev.items];
      items[index] = { ...items[index], [field]: value };

      if (field === "medicine") {
        const med = medicines.find((m) => m._id === value);
        const type = editing?.invoiceType || invoiceType;
        if (med) {
          const activeBatch = pickActiveBatch(med, type);
          items[index].medicineName = med.name;
          items[index].batchNumber = activeBatch?.batchNumber || med.batchNumber || "";
          items[index].expiryDate = activeBatch?.expiryDate ? toDateInputValue(activeBatch.expiryDate) : (med.expiryDate ? toDateInputValue(med.expiryDate) : "");
          items[index].mrp = String(activeBatch?.mrp ?? med.mrp ?? "");
          items[index].ptr = String(getBatchPtr(activeBatch, med));
          items[index].rate = String(
            activeBatch?.rate ?? getMedicineDefaultRate(med, type),
          );
          items[index].hsn = med.hsn || "";
          items[index].gstRate = String(med.gstRate ?? 5);
        } else {
          items[index].medicineName = "";
          items[index].batchNumber = "";
          items[index].expiryDate = "";
          items[index].mrp = "";
          items[index].ptr = "";
          items[index].rate = "";
          items[index].hsn = "";
          items[index].gstRate = "5";
        }
      }

      if (field === "batchNumber") {
        const med = medicines.find((m) => m._id === items[index].medicine);
        if (med && med.batches && med.batches.length > 0) {
          // No batch picked means FEFO at save time, so mirror that batch here.
          const selectedBatch =
            med.batches.find((b) => b.batchNumber === value) ||
            (value ? null : pickActiveBatch(med, editing?.invoiceType || invoiceType));
          if (selectedBatch) {
            items[index].expiryDate = toDateInputValue(selectedBatch.expiryDate);
            items[index].mrp = String(selectedBatch.mrp ?? "");
            items[index].ptr = String(getBatchPtr(selectedBatch, med));
            items[index].rate = String(selectedBatch.rate ?? items[index].rate);
          }
        }
      }

      return { ...prev, items };
    });
    setFormErrors((prev) => {
      const next = clearFieldError(prev, `items.${index}.${field}`);
      return ["medicine", "quantity", "free"].includes(field)
        ? clearFieldError(next, `items.${index}.batchNumber`)
        : next;
    });
  };

  const addItem = () => {
    setForm((prev) => ({
      ...prev,
      items: [...prev.items, makeEmptyItem()],
    }));
  };

  // Billing runs line after line, so finishing a line opens the next one: Enter
  // anywhere in it, or Tab off its last field, adds an empty row below and puts
  // the cursor on its medicine picker. Only from the last line, and only once a
  // medicine is on it, so neither key can pile up blank rows.
  const handleItemKeyDown = (e, index) => {
    const isLastItem = index === form.items.length - 1;
    const isEnter = e.key === "Enter";
    const isTab = e.key === "Tab" && !e.shiftKey;
    if (!isEnter && !isTab) return;
    if (!isLastItem || !form.items[index].medicine) return;
    // Tab still walks the rest of the line; only the last field opens the row.
    if (isTab && e.target !== lastFieldOfLine(e.currentTarget)) return;

    // Enter inside this form would otherwise submit the invoice.
    e.preventDefault();
    addItem();

    // The row does not exist until React commits the new items array.
    requestAnimationFrame(() => {
      const rows = itemsRef.current?.querySelectorAll(
        ".invoice-single-line-item",
      );
      rows?.[rows.length - 1]
        ?.querySelector(".searchable-select-trigger")
        ?.focus();
    });
  };

  const removeItem = (index) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index),
    }));
  };

  const formInvoiceType = editing?.invoiceType || invoiceType;
  const formIsPurchase = formInvoiceType === "purchase";

  // Carries the same text the old <select> showed, split into the row's main
  // line and its sub-line.
  const medicineOptions = useMemo(
    () =>
      medicines.map((m) => ({
        value: m._id,
        label: m.name,
        sublabel: [
          `${formIsPurchase ? "Rate" : "PTR"} ₹${getMedicineDefaultRate(m, formInvoiceType)}`,
          formIsPurchase ? null : `Stock ${getSellableQuantity(m)}`,
        ]
          .filter(Boolean)
          .join(" • "),
        searchText: [m.name, m.manufacturer, m.hsn, m.batchNumber]
          .filter(Boolean)
          .join(" "),
      })),
    [medicines, formIsPurchase, formInvoiceType],
  );

  // A sale is billed at PTR; a purchase at the supplier's rate. Either way the
  // chosen price is what lands in the line's `rate` field on the payload.
  const getLinePrice = useCallback(
    (item) => Number(formIsPurchase ? item.rate : item.ptr) || 0,
    [formIsPurchase],
  );

  const taxSummary = useMemo(
    () =>
      calculateInvoiceTax(
        form.items.map((item) => ({
          quantity: Number(item.quantity) || 0,
          rate: getLinePrice(item),
          discount: Number(item.discount) || 0,
          gstRate: Number(item.gstRate) || 5,
        })),
      ),
    [form.items, getLinePrice],
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    const activeType = editing?.invoiceType || invoiceType;
    const errors = validateInvoiceForm(form, {
      medicines,
      editingInvoice: editing,
      invoiceType: activeType,
    });
    setFormErrors(errors);
    if (hasErrors(errors)) {
      toast.error("Please fix the highlighted fields.");
      return;
    }

    // Cancelling deletes the bill on the server and releases its number.
    if (
      form.status === "cancelled" &&
      !confirm(
        "Cancelling removes this bill and puts its number back in the series. Continue?",
      )
    ) {
      return;
    }

    setSaving(true);

    const payload = {
      invoiceNumber: form.invoiceNumber,
      status: form.status,
      paymentType: form.paymentType,
      invoiceDate: toInvoiceDatePayload(form.invoiceDate),
      ...(form.status === "paid"
        ? { paidAt: form.paidAt || getTodayDateInputValue() }
        : {}),
      items: form.items.map((item) => ({
        medicine: item.medicine,
        medicineName: item.medicineName,
        batchNumber: item.batchNumber || undefined,
        expiryDate: item.expiryDate || undefined,
        mrp: item.mrp != null && item.mrp !== "" ? Number(item.mrp) : undefined,
        hsn: item.hsn || undefined,
        discount: Number(item.discount) || 0,
        gstRate: Number(item.gstRate) || 5,
        quantity: Number(item.quantity),
        free: Number(item.free) || 0,
        rate: getLinePrice(item),
      })),
    };

    if (activeType === "purchase") {
      payload.invoiceType = "purchase";
      payload.supplier = form.supplier.trim();
      payload.supplierAddress = form.supplierAddress.trim() || undefined;
      payload.supplierContact = form.supplierContact.trim();
      payload.supplierDlNo = form.supplierDlNo.trim()
        ? form.supplierDlNo.trim().toUpperCase()
        : undefined;
      payload.supplierGstin = form.supplierGstin.trim()
        ? form.supplierGstin.trim().toUpperCase()
        : undefined;
    } else {
      payload.invoiceType = "sale";
      payload.customer = form.customer;
      if (editing && form.refreshCustomerDetails) {
        payload.refreshCustomerDetails = true;
      }
    }

    try {
      const res = editing
        ? await invoicesApi.update(editing._id, payload)
        : await invoicesApi.create(payload);
      toast.success(res.message);
      const created = !editing && res?.data;
      // A new invoice goes straight to its preview; on a form page that swaps
      // the form for the preview page so back lands on the list.
      if (created && formRouteActive) {
        setModalOpen(false);
        nav.replace(`${res.data._id}/preview`);
      } else {
        closeForm();
      }
      fetchItems();

      if (created) {
        try {
          const detailRes = await invoicesApi.get(res.data._id);
          setPreviewInvoice(detailRes?.data || res.data);
        } catch {
          setPreviewInvoice(res.data);
        }
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!confirm("Delete this invoice?")) return;
    try {
      const res = await invoicesApi.remove(id);
      toast.success(res.message);
      fetchItems();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleQuickStatusUpdate = async (id, newStatus, paidAt) => {
    try {
      const res = await invoicesApi.update(id, {
        status: newStatus,
        ...(newStatus === "paid" && paidAt ? { paidAt } : {}),
      });
      toast.success(res.message || `Status updated to ${newStatus}`);
      fetchItems();
    } catch (err) {
      toast.error(err.message || "Failed to update status");
    }
  };

  const handlePrint = async (invoice) => {
    try {
      const res = await invoicesApi.get(invoice._id);
      const result = await printInvoicePdf(res.data);
      if (result?.method === "open") {
        toast.success("PDF opened — use your browser menu to print.");
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleShare = async (invoice) => {
    try {
      const res = await invoicesApi.get(invoice._id);
      const result = await shareInvoicePdf(res.data);
      if (result.method === "share") {
        toast.success("Invoice shared.");
      } else if (result.method === "share-text") {
        toast.success("Invoice details shared.");
      } else if (result.method === "open") {
        toast.success("PDF opened — use your browser menu to share.");
      } else if (result.method === "download") {
        toast.success("Sharing not supported here — PDF downloaded instead.");
      }
    } catch (err) {
      if (err?.name !== "AbortError") {
        toast.error(err.message || "Could not share invoice.");
      }
    }
  };

  const handleDownloadPdf = async (invoice) => {
    try {
      const res = await invoicesApi.get(invoice._id);
      await downloadInvoicePdf(res.data);
      toast.success("Invoice downloaded as PDF.");
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <>
      <PageHeader
        title="Invoices"
        subtitle={
          isPurchase
            ? "Create and manage purchase invoices from suppliers"
            : "Create and manage sales invoices for customers"
        }
        action={
          <button className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} />{" "}
            {isPurchase ? "New Purchase Invoice" : "New Sale Invoice"}
          </button>
        }
      />

      <div className="card">
        <div className="page-tabs">
          {INVOICE_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`page-tab${invoiceType === tab.id ? " active" : ""}`}
              onClick={() => handleTabChange(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="toolbar">
          <input
            type="text"
            placeholder={
              isPurchase
                ? "Search by invoice number or supplier..."
                : "Search by invoice number or customer name..."
            }
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <div className="toolbar-filters">
            <select
              aria-label="Filter by bill type"
              value={paymentFilter}
              onChange={(e) => {
                setPaymentFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All bill types</option>
              <option value="cash">Cash</option>
              <option value="credit">Credit</option>
            </select>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              <option value="pending">Pending</option>
              <option value="paid">Paid</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="loading">
            <LottieLoader message="Loading invoices..." compact />
          </div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            {search || paymentFilter || statusFilter
              ? `No ${isPurchase ? "purchase" : "sale"} invoices match your filters`
              : `No ${isPurchase ? "purchase" : "sale"} invoices found`}
          </div>
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Invoice #</th>
                    <th>{isPurchase ? "Supplier" : "Customer"}</th>
                    <th>Invoice Date</th>
                    <th>Items</th>
                    <th>Total</th>
                    <th>Payment</th>
                    <th>Status</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item._id}>
                      <td>
                        <strong>{item.invoiceNumber}</strong>
                      </td>
                      <td>
                        {isPurchase
                          ? item.supplier || "—"
                          : item.customer?.name || "—"}
                      </td>
                      <td>{formatCalendarDate(item.invoiceDate)}</td>
                      <td>{item.items.length}</td>
                      <td>{formatCurrency(item.total)}</td>
                      <td>{paymentTypeLabel(item.paymentType)}</td>
                      <td>
                        <QuickStatusBadge
                          item={item}
                          onStatusChange={handleQuickStatusUpdate}
                        />
                      </td>
                      <td>
                        <div className="actions-cell">
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => handlePrint(item)}
                            aria-label="Print invoice"
                            title="Print invoice"
                          >
                            <Printer size={15} />
                          </button>
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => handleShare(item)}
                            aria-label="Share invoice"
                            title="Share invoice"
                          >
                            <Share2 size={15} />
                          </button>
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => openPreview(item)}
                            aria-label="Preview invoice"
                            title="Preview invoice"
                          >
                            <Eye size={15} />
                          </button>
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => handleDownloadPdf(item)}
                            aria-label="Download PDF"
                            title="Download PDF"
                          >
                            <Download size={15} />
                          </button>
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => openEdit(item)}
                            aria-label="Edit"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => handleDelete(item._id)}
                            aria-label="Delete"
                          >
                            <Trash2 size={15} color="var(--danger)" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Pagination
              pagination={pagination}
              page={page}
              onPageChange={setPage}
              limit={limit}
              onLimitChange={(newLimit) => {
                setLimit(newLimit);
                setPage(1);
              }}
              itemLabel="invoices"
            />
          </>
        )}
      </div>

      {formOpen && (
        <Modal
          title={
            editing
              ? formIsPurchase
                ? "Edit Purchase Invoice"
                : "Edit Sale Invoice"
              : formIsPurchase
                ? "New Purchase Invoice"
                : "New Sale Invoice"
          }
          onClose={closeForm}
          large
          footer={
            <>
              <button
                className="btn btn-secondary"
                onClick={closeForm}
              >
                Cancel
              </button>
              <button
                className="btn btn-primary"
                onClick={handleSubmit}
                disabled={saving}
              >
                {saving
                  ? "Saving..."
                  : editing
                    ? "Update Invoice"
                    : "Create Invoice"}
              </button>
            </>
          }
        >
          <form onSubmit={handleSubmit} className="invoice-form">
            {formErrors.items && typeof formErrors.items === "string" && (
              <div className="form-error-banner">{formErrors.items}</div>
            )}

            <div className="invoice-form-grid">
              <div className="input-group">
                <label>Invoice Number *</label>
                <input
                  name="invoiceNumber"
                  value={form.invoiceNumber}
                  onChange={handleChange}
                  className={fieldClass(formErrors, "invoiceNumber")}
                />
                <FieldError message={formErrors.invoiceNumber} />
              </div>
              <div className="input-group">
                <label>Invoice Date *</label>
                <input
                  type="date"
                  name="invoiceDate"
                  value={form.invoiceDate}
                  onChange={handleChange}
                  className={fieldClass(formErrors, "invoiceDate")}
                />
                <FieldError message={formErrors.invoiceDate} />
              </div>
              <div className="input-group">
                <label>Status</label>
                <select
                  name="status"
                  value={form.status}
                  onChange={handleChange}
                >
                  <option value="pending">Pending</option>
                  <option value="paid">Paid</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
              {form.status === "paid" && (
                <div className="input-group">
                  <label>Payment Received On</label>
                  <input
                    type="date"
                    name="paidAt"
                    value={form.paidAt || getTodayDateInputValue()}
                    min={form.invoiceDate || undefined}
                    max={getTodayDateInputValue()}
                    onChange={handleChange}
                  />
                </div>
              )}
              {formIsPurchase ? (
                <>
                  <div className="input-group">
                    <label>Supplier Name *</label>
                    <input
                      name="supplier"
                      value={form.supplier}
                      onChange={handleChange}
                      placeholder="Distributor / supplier name"
                      className={fieldClass(formErrors, "supplier")}
                    />
                    <FieldError message={formErrors.supplier} />
                  </div>
                  <div className="input-group">
                    <label>Phone No. *</label>
                    <input
                      name="supplierContact"
                      value={form.supplierContact}
                      onChange={handleChange}
                      placeholder="10-digit mobile"
                      className={fieldClass(formErrors, "supplierContact")}
                    />
                    <FieldError message={formErrors.supplierContact} />
                  </div>
                  <div className="input-group">
                    <label>D.L. No.</label>
                    <input
                      name="supplierDlNo"
                      value={form.supplierDlNo}
                      onChange={handleChange}
                      placeholder="Drug license number"
                      className={fieldClass(formErrors, "supplierDlNo")}
                    />
                    <FieldError message={formErrors.supplierDlNo} />
                  </div>
                  <div className="input-group">
                    <label>GSTIN</label>
                    <input
                      name="supplierGstin"
                      value={form.supplierGstin}
                      onChange={handleChange}
                      placeholder="15-character GSTIN"
                      className={fieldClass(formErrors, "supplierGstin")}
                    />
                    <FieldError message={formErrors.supplierGstin} />
                  </div>
                  <div className="input-group full-width">
                    <label>Address</label>
                    <textarea
                      name="supplierAddress"
                      value={form.supplierAddress}
                      onChange={handleChange}
                      placeholder="Supplier address (optional)"
                      rows={2}
                      className={fieldClass(formErrors, "supplierAddress")}
                    />
                    <FieldError message={formErrors.supplierAddress} />
                  </div>
                </>
              ) : (
                <div className="input-group">
                  <label>Customer *</label>
                  <CustomerSearchSelect
                    customers={customers}
                    value={form.customer}
                    onChange={handleChange}
                    hasError={Boolean(formErrors.customer)}
                  />
                  <FieldError message={formErrors.customer} />
                </div>
              )}
              {!formIsPurchase &&
                editing?.customer?._id &&
                editing.customer._id === form.customer && (
                  <BilledCustomerNote
                    billed={editing.customer}
                    current={customers.find((c) => c._id === form.customer)}
                    refresh={form.refreshCustomerDetails}
                    onRefreshChange={(refreshCustomerDetails) =>
                      setForm((prev) => ({ ...prev, refreshCustomerDetails }))
                    }
                  />
                )}
              <div className="input-group">
                <label>Payment Type *</label>
                <select
                  name="paymentType"
                  value={form.paymentType}
                  onChange={handleChange}
                  required
                >
                  <option value="credit">Credit</option>
                  <option value="cash">Cash</option>
                </select>
              </div>
            </div>

            <div className="invoice-items-header">
              <strong>Medicines & Items</strong>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={addItem}
                disabled={!formIsPurchase && medicines.length === 0}
              >
                <Plus size={14} /> Add Medicine
              </button>
            </div>

            <div className="invoice-items" ref={itemsRef}>
              {!formIsPurchase && medicines.length === 0 ? (
                <div className="empty-state">
                  No active medicines in inventory. Add medicines first.
                </div>
              ) : (
                form.items.map((item, index) => (
                  <div
                    key={item._key || index}
                    className={`invoice-single-line-item${
                      formIsPurchase ? "" : " invoice-single-line-item--sale"
                    }`}
                    onKeyDown={(e) => handleItemKeyDown(e, index)}
                  >
                    <div className="input-group input-group-medicine">
                      <div className="input-group-header-row">
                        <label>Medicine *</label>
                        {!formIsPurchase &&
                        item.medicine &&
                        form.status !== "cancelled" ? (
                          <span
                            className={`invoice-stock-badge${
                              getAvailableStockForLine({
                                formItems: form.items,
                                medicines,
                                lineIndex: index,
                                editingInvoice: editing,
                                formStatus: form.status,
                              }) === 0
                                ? " invoice-stock-badge--empty"
                                : ""
                            }`}
                          >
                            Avail:{" "}
                            {getAvailableStockForLine({
                              formItems: form.items,
                              medicines,
                              lineIndex: index,
                              editingInvoice: editing,
                              formStatus: form.status,
                            })}
                          </span>
                        ) : null}
                      </div>
                      <div className="medicine-select-row">
                        <SearchSelect
                          options={medicineOptions}
                          value={item.medicine}
                          onSelect={(id) =>
                            handleItemChange(index, "medicine", id)
                          }
                          placeholder={
                            medicines.length === 0
                              ? "No medicines — add new"
                              : "Select medicine"
                          }
                          searchPlaceholder="Search medicine by name, manufacturer, HSN..."
                          noResultsLabel="No medicine found matching"
                          hasError={Boolean(
                            itemFieldError(index, "medicine"),
                          )}
                        />
                        {formIsPurchase ? (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm medicine-add-btn"
                            onClick={() => openAddMedicine(index)}
                          >
                            <Plus size={14} /> New
                          </button>
                        ) : null}
                      </div>
                      <FieldError
                        message={itemFieldError(index, "medicine")}
                      />
                    </div>

                    <div className="input-group input-group-hsn">
                      <label>Batch *</label>
                      {!formIsPurchase ? (
                        <select
                          value={item.batchNumber}
                          onChange={(e) =>
                            handleItemChange(index, "batchNumber", e.target.value)
                          }
                          disabled={!item.medicine}
                          className={fieldClass(formErrors, `items.${index}.batchNumber`)}
                        >
                          <option value="">Auto (FEFO)</option>
                          {medicines
                            .find((m) => m._id === item.medicine)
                            ?.batches?.map((b) => (
                              <option
                                key={b._id || b.batchNumber}
                                value={b.batchNumber}
                                disabled={
                                  isBatchExpired(b) &&
                                  !isBatchOnInvoice(editing, item.medicine, b.batchNumber)
                                }
                              >
                                {getBatchOptionLabel(b)}
                              </option>
                            ))}
                        </select>
                      ) : (
                        <input
                          value={item.batchNumber}
                          onChange={(e) =>
                            handleItemChange(index, "batchNumber", e.target.value)
                          }
                          placeholder="e.g. B-101"
                        />
                      )}
                      <FieldError message={itemFieldError(index, "batchNumber")} />
                    </div>

                    <div className="input-group input-group-hsn">
                      <label>HSN</label>
                      <input
                        value={item.hsn}
                        onChange={(e) =>
                          handleItemChange(index, "hsn", e.target.value)
                        }
                        placeholder="3004"
                        readOnly={Boolean(item.medicine)}
                      />
                    </div>

                    <div className="input-group input-group-qty">
                      <label>Qty *</label>
                      <input
                        type="number"
                        min="1"
                        value={item.quantity}
                        onChange={(e) =>
                          handleItemChange(index, "quantity", e.target.value)
                        }
                        className={fieldClass(
                          formErrors,
                          `items.${index}.quantity`,
                        )}
                      />
                      <FieldError
                        message={itemFieldError(index, "quantity")}
                      />
                    </div>

                    <div className="input-group input-group-free">
                      <label>Free</label>
                      <input
                        type="number"
                        min="0"
                        value={item.free}
                        onChange={(e) =>
                          handleItemChange(index, "free", e.target.value)
                        }
                      />
                    </div>

                    <div className="input-group input-group-disc">
                      <label>Disc %</label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        value={item.discount}
                        onChange={(e) =>
                          handleItemChange(index, "discount", e.target.value)
                        }
                      />
                    </div>

                    <div className="input-group input-group-gst">
                      <label>GST</label>
                      <select
                        value={item.gstRate}
                        onChange={(e) =>
                          handleItemChange(index, "gstRate", e.target.value)
                        }
                      >
                        {GST_RATE_OPTIONS.map((rate) => (
                          <option key={rate} value={rate}>
                            {rate}%
                          </option>
                        ))}
                      </select>
                    </div>

                    {!formIsPurchase ? (
                      <>
                        <div className="input-group input-group-rate">
                          <label>Rate (₹)</label>
                          <input
                            value={item.rate === "" ? "—" : item.rate}
                            readOnly
                            tabIndex={-1}
                            aria-label="Rate of the selected batch"
                          />
                        </div>

                        <div className="input-group input-group-ptr">
                          <label>PTR (₹) *</label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="0.00"
                            value={item.ptr}
                            onChange={(e) =>
                              handleItemChange(index, "ptr", e.target.value)
                            }
                            className={fieldClass(
                              formErrors,
                              `items.${index}.ptr`,
                            )}
                          />
                          <FieldError message={itemFieldError(index, "ptr")} />
                        </div>
                      </>
                    ) : (
                      <div className="input-group input-group-rate">
                        <label>Rate (₹) *</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="0.00"
                          value={item.rate}
                          onChange={(e) =>
                            handleItemChange(index, "rate", e.target.value)
                          }
                          className={fieldClass(
                            formErrors,
                            `items.${index}.rate`,
                          )}
                        />
                        <FieldError message={itemFieldError(index, "rate")} />
                      </div>
                    )}

                    {form.items.length > 1 ? (
                      <button
                        type="button"
                        className="btn btn-ghost invoice-item-remove"
                        onClick={() => removeItem(index)}
                        aria-label="Remove item"
                      >
                        <X size={16} />
                      </button>
                    ) : (
                      <div style={{ width: 36 }} />
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="invoice-total">
              <div className="invoice-total-row">
                <span>Subtotal</span>
                <span>{formatCurrency(taxSummary.subtotal)}</span>
              </div>
              <div className="invoice-total-row">
                <span>CGST</span>
                <span>{formatCurrency(taxSummary.cgst)}</span>
              </div>
              <div className="invoice-total-row">
                <span>SGST</span>
                <span>{formatCurrency(taxSummary.sgst)}</span>
              </div>
              <div className="invoice-total-row invoice-total-grand">
                <span>Grand Total</span>
                <span>{formatCurrency(taxSummary.grandTotal)}</span>
              </div>
            </div>
          </form>
        </Modal>
      )}
      {previewOpen && (
        <InvoicePreviewModal
          invoice={previewInvoice}
          onClose={closePreview}
        />
      )}
      {addMedicineOpen && (
        <AddMedicineModal
          onClose={closeAddMedicine}
          onCreated={handleMedicineCreated}
        />
      )}
    </>
  );
}
