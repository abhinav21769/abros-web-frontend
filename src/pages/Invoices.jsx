import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import BillList from "../components/bills/BillList";
import LottieLoader from "../components/ui/LottieLoader";
import InvoicePreviewModal from "../components/InvoicePreviewModal";
import InvoiceEditor from "../components/invoice/InvoiceEditor";
import useFormRoute from "../hooks/useFormRoute";
import { invoicesApi, customersApi, medicinesApi } from "../api/client";
import { useToast } from "../context/ToastContext";
import { formFromInvoice, newInvoiceForm } from "../utils/invoiceForm";

export default function Invoices() {
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { state } = useLocation();
  const invoiceType = searchParams.get("type") === "purchase" ? "purchase" : "sale";
  // Bumped when a bill is saved, so the list loads again.
  const [version, setVersion] = useState(0);
  // Everything the open bill form needs, once it has loaded.
  const [draft, setDraft] = useState(null);
  const [previewInvoice, setPreviewInvoice] = useState(null);
  const loadRef = useRef(0);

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
      initialForm: editing
        ? formFromInvoice(editing)
        : newInvoiceForm(
            number.data.invoiceNumber,
            // Started from a customer's page, unless they were deleted since.
            customers.some(({ _id }) => _id === state?.customer) ? state.customer : "",
          ),
    };
  };

  // The bill form is a page of its own: /invoices/new and /invoices/:id/edit, with
  // .../add-medicine on top of either. The preview is /invoices/:id/preview. The
  // list (with its filters and page) stays mounted behind them all, and the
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
      {
        pathname: `/invoices/${sub}`,
        search: invoiceType === "purchase" ? "?type=purchase" : "",
      },
      { state: { fromList: true } },
    );

  const openPreview = (item) => {
    setPreviewInvoice(item);
    nav.open(`${item._id}/preview`);
  };

  const handleSaved = async (saved) => {
    setVersion((n) => n + 1);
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

  return (
    <>
      <BillList
        key={invoiceType}
        type={invoiceType}
        hidden={formRouteActive}
        covered={nav.segments.length > 0}
        version={version}
        onNew={() => openForm("new")}
        onEdit={(bill) => openForm(`${bill._id}/edit`)}
        onPreview={openPreview}
      />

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
