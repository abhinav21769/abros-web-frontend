import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Plus, Pencil, Trash2, Download, Eye, Printer, Share2, ChevronDown } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import Pagination from "../components/ui/Pagination";
import LottieLoader from "../components/ui/LottieLoader";
import InvoicePreviewModal from "../components/InvoicePreviewModal";
import InvoiceEditor from "../components/invoice/InvoiceEditor";
import PaymentDateModal from "../components/PaymentDateModal";
import useFormRoute from "../hooks/useFormRoute";
import { invoicesApi, customersApi, medicinesApi } from "../api/client";
import { useToast } from "../context/ToastContext";
import { downloadInvoicePdf, printInvoicePdf, shareInvoicePdf } from "../utils/invoiceExport";
import { formatCalendarDate, formatDateTime } from "../utils/dateUtils";
import { formFromInvoice, newInvoiceForm } from "../utils/invoiceForm";
import logger from "../utils/logger";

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

      {/* Portalled so the table row's stacking context cannot clip it. */}
      {pickingPaymentDate &&
        createPortal(
          <PaymentDateModal
            invoice={item}
            onClose={() => setPickingPaymentDate(false)}
            onConfirm={async (paidAt) => {
              setPickingPaymentDate(false);
              await applyStatus("paid", paidAt);
            }}
          />,
          document.body,
        )}
    </div>
  );
}

function paymentTypeLabel(paymentType) {
  return paymentType === "cash" ? "Cash" : "Credit";
}

export default function Invoices() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const invoiceType = resolveInvoiceType(searchParams.get("type"));
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  // Everything the open bill form needs, once it has loaded.
  const [draft, setDraft] = useState(null);
  const [previewInvoice, setPreviewInvoice] = useState(null);
  const loadRef = useRef(0);
  const isPurchase = invoiceType === "purchase";

  useEffect(() => {
    setPage(1);
    setSearch("");
    setPaymentFilter("");
    setStatusFilter("");
  }, [invoiceType]);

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

  const handleTabChange = (type) => {
    setSearchParams(type === "purchase" ? { type: "purchase" } : {}, {
      replace: true,
    });
  };

  // Loads what the bill form needs. Throws when it cannot open.
  const loadDraft = async (editing) => {
    const type = editing?.invoiceType || invoiceType;
    const [customers, medicines, number] = await Promise.all([
      customersApi.listAll(),
      medicinesApi.listAll({ expired: "false" }),
      editing ? null : invoicesApi.generateNumber(type),
    ]);
    if (!editing && type === "sale" && medicines.length === 0) {
      throw new Error("Add medicines to inventory before creating an invoice.");
    }
    return {
      type,
      editing,
      customers,
      medicines,
      initialForm: editing ? formFromInvoice(editing) : newInvoiceForm(number.data.invoiceNumber),
    };
  };

  // The bill form is a page of its own: /invoices/new and /invoices/:id/edit, with
  // .../add-medicine on top of either. The preview is /invoices/:id/preview. The
  // list (with its tab, search and paging) stays mounted behind them all, and the
  // `?type=purchase` query rides along on each URL.
  const nav = useFormRoute("/invoices", async ([first, second], { close }) => {
    const isForm = first === "new" || second === "edit";
    // Back on the form from the add-medicine page on top of it: it is still open.
    if (isForm && draft?.route === first) return;
    const load = ++loadRef.current;
    try {
      const invoice = first === "new" ? null : (await invoicesApi.get(first)).data;
      if (isForm) {
        const loaded = await loadDraft(invoice);
        // The user may have left, or opened another bill, in the meantime.
        if (load === loadRef.current) setDraft({ ...loaded, route: first, key: load });
      } else if (second === "preview") {
        setPreviewInvoice(invoice);
      }
    } catch (err) {
      if (load !== loadRef.current) return;
      toast.error(err.message);
      close();
    }
  });
  const [routeId, routeKind] = nav.segments;
  const formRouteActive = routeId === "new" || routeKind === "edit";
  const previewOpen = routeKind === "preview" && previewInvoice?._id === routeId;

  // A bill that has been left must not flash up when the next one opens.
  if (!formRouteActive && draft) setDraft(null);

  useEffect(() => {
    if (!formRouteActive) return undefined;
    // Whatever is still loading for the form is not wanted once it is left.
    return () => {
      loadRef.current += 1;
    };
  }, [formRouteActive]);

  // The form loads itself on arrival, however it was reached.
  const openForm = (sub) =>
    navigate(
      { pathname: `/invoices/${sub}`, search: isPurchase ? "?type=purchase" : "" },
      { state: { fromList: true } },
    );

  const openPreview = (item) => {
    setPreviewInvoice(item);
    nav.open(`${item._id}/preview`);
  };

  const handleSaved = async (saved) => {
    fetchItems();
    if (draft.editing) {
      nav.close();
      return;
    }
    // A new bill's preview takes the form's place, so back skips the form.
    nav.replace(`${saved._id}/preview`);
    try {
      setPreviewInvoice((await invoicesApi.get(saved._id)).data || saved);
    } catch {
      setPreviewInvoice(saved);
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
      <div hidden={formRouteActive}>
        <PageHeader
          title="Invoices"
          subtitle={
            isPurchase
              ? "Create and manage purchase invoices from suppliers"
              : "Create and manage sales invoices for customers"
          }
          action={
            <button className="btn btn-primary" onClick={() => openForm("new")}>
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
                              onClick={() => openForm(`${item._id}/edit`)}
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

      </div>

      {formRouteActive &&
        (draft?.route === routeId ? (
          <InvoiceEditor
            key={draft.key}
            type={draft.type}
            editing={draft.editing}
            initialForm={draft.initialForm}
            customers={draft.customers}
            medicines={draft.medicines}
            addingMedicine={nav.segments.at(-1) === "add-medicine"}
            onAddMedicine={() => nav.open(`${nav.key}/add-medicine`)}
            onAddMedicineClose={nav.close}
            onClose={nav.close}
            onSaved={handleSaved}
          />
        ) : (
          <div className="loading bill-loading">
            <LottieLoader message="Opening the bill..." compact />
          </div>
        ))}
      {previewOpen && <InvoicePreviewModal invoice={previewInvoice} onClose={nav.close} />}
    </>
  );
}
