import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { customersApi, invoicesApi, medicinesApi } from "../api/client";
import { useCanEdit } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import useDetailPanel from "../hooks/useDetailPanel";
import { formatDlNumbers } from "../utils/dlNumbers";
import { formatCurrency, formatCurrencyExact } from "../utils/gstReport";
import { getSellableQuantity } from "../utils/invoiceStock";
import BatchShelf from "./BatchShelf";
import BillRows from "./BillRows";
import PaymentDateModal from "./PaymentDateModal";
import Sheet from "./ui/Sheet";

const RECENT_PAID = 5;

const LOADERS = {
  customer: async (id) => {
    const [customer, unpaid, paid] = await Promise.all([
      customersApi.get(id),
      invoicesApi.listAll({ customer: id, invoiceType: "sale", status: "pending" }),
      invoicesApi.list({
        customer: id,
        invoiceType: "sale",
        status: "paid",
        sortBy: "invoiceDate",
        order: "desc",
        limit: RECENT_PAID,
      }),
    ]);
    return {
      customer: customer.data,
      unpaid: unpaid.sort((a, b) => new Date(a.invoiceDate) - new Date(b.invoiceDate)),
      paid: paid.data.items,
    };
  },
  medicine: async (id) => ({ medicine: (await medicinesApi.get(id)).data }),
};

function CustomerDetails({ customer, unpaid, paid, onPaid }) {
  const owed = unpaid.reduce((total, bill) => total + (Number(bill.total) || 0), 0);
  const details = [
    ["Phone", customer.contact],
    ["GSTIN", customer.gstin],
    ["Drug licence", formatDlNumbers(customer.dlNo)],
    ["Address", customer.address],
  ].filter(([, value]) => value);

  return (
    <>
      <p className="figure">{formatCurrency(owed)}</p>
      <p className="muted">
        {unpaid.length === 0
          ? "Nothing owed"
          : `Owed on ${unpaid.length} ${unpaid.length === 1 ? "bill" : "bills"}, oldest first`}
      </p>
      <BillRows bills={unpaid} onPaid={onPaid} />
      {paid.length > 0 && (
        <>
          <h3>Latest paid bills</h3>
          <BillRows bills={paid} />
        </>
      )}
      <h3>Details</h3>
      <dl className="pairs">
        {details.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function MedicineDetails({ medicine }) {
  const prices = [
    ["MRP", formatCurrencyExact(medicine.mrp)],
    ["PTR", formatCurrencyExact(medicine.ptr)],
    ["Purchase rate", formatCurrencyExact(medicine.rate)],
    ["GST", `${medicine.gstRate ?? 5}%`],
    ["HSN", medicine.hsn || "Not set"],
  ];

  return (
    <>
      <p className="figure">{getSellableQuantity(medicine).toLocaleString("en-IN")}</p>
      <p className="muted">
        units you can sell.{" "}
        {[medicine.manufacturer, medicine.packagingType].filter(Boolean).join(", ")}
      </p>
      <h3>Batches by expiry</h3>
      <BatchShelf medicine={medicine} />
      <h3>Price and tax</h3>
      <dl className="pairs">
        {prices.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {medicine.batches?.length > 1 && (
        <p className="muted">Prices are for the batch that expires first.</p>
      )}
    </>
  );
}

/** One customer or one medicine, opened from the Dashboard or from search. */
export default function DetailPanel({ onChanged }) {
  const toast = useToast();
  const canEdit = useCanEdit();
  const { panel, closeAll } = useDetailPanel();
  const [loaded, setLoaded] = useState(null);
  const [paying, setPaying] = useState(null);

  const open = Boolean(panel && LOADERS[panel.type]);
  const type = open ? panel.type : "";
  const id = open ? panel.id : "";
  const key = `${type}.${id}`;
  // What was loaded for another record must never show under this one.
  const current = loaded?.key === key ? loaded : null;

  const load = useCallback(async () => {
    try {
      return { key, data: await LOADERS[type](id) };
    } catch (err) {
      return { key, error: err.message };
    }
  }, [key, type, id]);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    load().then((result) => active && setLoaded(result));
    return () => {
      active = false;
    };
  }, [open, load]);

  const markPaid = async (paidAt) => {
    const bill = paying;
    try {
      const res = await invoicesApi.update(bill._id, { status: "paid", paidAt });
      setPaying(null);
      toast.success(res.message);
      onChanged();
      setLoaded(await load());
    } catch (err) {
      toast.error(err.message);
    }
  };

  const data = current?.data;
  const title =
    data?.customer?.name ||
    data?.medicine?.name ||
    (type === "medicine" ? "Medicine" : "Customer");

  const footer = data && canEdit && (
    <>
      {type === "medicine" && (
        <Link className="btn btn-primary" to={`/inventory/${id}/batches/new`} state={{ fromList: true }}>
          Add a batch
        </Link>
      )}
      <Link
        className="btn btn-secondary"
        to={type === "medicine" ? `/inventory/${id}/edit` : `/customers/${id}/edit`}
        state={{ fromList: true }}
      >
        {type === "medicine" ? "Edit medicine" : "Edit customer"}
      </Link>
    </>
  );

  return (
    <Sheet
      open={open}
      onClose={() => (paying ? setPaying(null) : closeAll())}
      title={title}
      footer={footer}
    >
      {!current && <p className="muted">Loading…</p>}
      {current?.error && (
        <div role="alert">
          <p className="muted">{current.error}</p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={async () => setLoaded(await load())}
          >
            Try again
          </button>
        </div>
      )}
      {data?.customer && <CustomerDetails {...data} onPaid={canEdit ? setPaying : undefined} />}
      {data?.medicine && <MedicineDetails {...data} />}
      {paying && (
        <PaymentDateModal invoice={paying} onClose={() => setPaying(null)} onConfirm={markPaid} />
      )}
    </Sheet>
  );
}
