import { useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { medicinesApi } from "../api/client";
import { BatchForm, MedicineForm } from "../components/stock/StockForms";
import { BatchBars, StockAxis, StockTotal } from "../components/stock/StockLine";
import StockPanel from "../components/stock/StockPanel";
import Ask from "../components/ui/Ask";
import RecordList from "../components/ui/RecordList";
import { useToast } from "../context/ToastContext";
import useRecordList from "../hooks/useRecordList";
import useRecords from "../hooks/useRecords";
import { formatCurrencyExact } from "../utils/gstReport";
import { batchesToSave } from "../utils/stockForms";
import { batchesOf, describeStock, lineScale, matchesStock, STOCK_SORTS } from "../utils/stockList";

const VIEWS = [
  { id: "", label: "All" },
  { id: "expired", label: "Expired" },
  { id: "near", label: "Expiring" },
  { id: "low", label: "Low" },
  { id: "out", label: "Out" },
];

const loadMedicines = () => medicinesApi.listAll();
const count = (value) => value.toLocaleString("en-IN");

// /inventory/new, /inventory/:id/edit, /inventory/:id/batches/new or
// /inventory/:id/batches/:index/edit.
function readForm([first, second, third]) {
  if (first === "new") return { kind: "medicine" };
  if (second === "edit") return { kind: "medicine", id: first };
  if (second === "batches") {
    return { kind: "batch", id: first, index: third === "new" ? -1 : Number(third) };
  }
  return null;
}

function whyGone(form, row) {
  if (!row) return "That medicine no longer exists.";
  const isBatch = form.kind === "batch" && form.index !== -1;
  return isBatch && !batchesToSave(row.medicine)[form.index] ? "That batch no longer exists." : "";
}

function StockRow({ row, scale }) {
  const { medicine, held, sellable, expiredUnits, mrp, ptr, is } = row;
  return (
    <>
      <span className="lines-name">
        <b>{medicine.name}</b>
        <small>{[medicine.packagingType, medicine.manufacturer].filter(Boolean).join(", ")}</small>
      </span>
      <BatchBars held={held} {...scale} />
      <span className="lines-figure">
        <b>{count(sellable)}</b>
        {expiredUnits > 0 ? (
          <small className="is-expired">{count(expiredUnits)} expired</small>
        ) : is.out ? (
          <small className="is-expired">Out of stock</small>
        ) : (
          is.low && <small className="is-low">Low</small>
        )}
      </span>
      <span className="lines-figure lines-roomy muted">{mrp > 0 && formatCurrencyExact(mrp)}</span>
      <span className="lines-figure lines-wide muted">{ptr > 0 && formatCurrencyExact(ptr)}</span>
    </>
  );
}

/** Every medicine, its batches on one line of expiry dates, and the chosen one. */
export default function Inventory() {
  const toast = useToast();
  const stock = useRecords(loadMedicines, useOutletContext()?.dataVersion ?? 0);
  const all = useMemo(
    () => (stock.items || []).map((medicine) => describeStock(medicine)),
    [stock.items],
  );
  const scale = useMemo(() => lineScale(all), [all]);
  const list = useRecordList({
    base: "/inventory",
    type: "stock",
    all,
    ready: Boolean(stock.items),
    sorts: STOCK_SORTS,
    matches: matchesStock,
    readForm,
    whyGone,
  });
  const [deleting, setDeleting] = useState(null);

  const onSaved = (medicine) => {
    stock.put(medicine);
    list.finish(medicine._id);
  };

  const remove = async () => {
    const { medicine } = deleting;
    setDeleting(null);
    try {
      const res = await medicinesApi.remove(medicine._id);
      toast.success(res.message);
      list.clearChoice();
      stock.drop(medicine._id);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const units = deleting?.held.reduce((total, batch) => total + batch.quantity, 0);
  const batchCount = deleting && batchesOf(deleting.medicine).length;

  return (
    <RecordList
      list={list}
      className="stock"
      title="Inventory"
      noun="medicine"
      searchLabel="Search stock"
      searchHint="Medicine, maker or batch"
      views={VIEWS}
      waiting={!stock.items && !stock.error}
      error={stock.error}
      onRetry={stock.retry}
      total={
        all.length > 0 ? (
          <StockTotal rows={list.found} months={scale.months} />
        ) : (
          !stock.items && !stock.error && <div className="lines-wait" />
        )
      }
      axis={<StockAxis months={scale.months} />}
      renderRow={(row) => <StockRow row={row} scale={scale} />}
      renderForm={(form, row, { key, ...shared }) =>
        form.kind === "medicine" ? (
          <MedicineForm key={key} medicine={row?.medicine} onSaved={onSaved} {...shared} />
        ) : (
          <BatchForm
            key={key}
            medicine={row.medicine}
            index={form.index}
            onSaved={onSaved}
            onGone={() => {
              stock.reload();
              list.finish();
            }}
            {...shared}
          />
        )
      }
      renderPanel={(row, onBack) => (
        <StockPanel
          key={row.id}
          row={row}
          onAddBatch={() => list.nav.open(`${row.id}/batches/new`)}
          onEdit={() => list.nav.open(`${row.id}/edit`)}
          onEditBatch={(index) => list.nav.open(`${row.id}/batches/${index}/edit`)}
          onDelete={() => setDeleting(row)}
          onBack={onBack}
        />
      )}
    >
      <Ask
        open={Boolean(deleting)}
        title={`Delete ${deleting?.medicine.name}?`}
        label="Delete this medicine?"
        yes="Delete medicine"
        danger
        onYes={remove}
        onNo={() => setDeleting(null)}
      >
        {batchCount === 1 ? "Its batch is" : `All ${batchCount} batches are`} deleted with it
        {units > 0 && `, and ${count(units)} units leave your stock`}. This cannot be undone.
      </Ask>
    </RecordList>
  );
}
