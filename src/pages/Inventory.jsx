import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useOutletContext } from "react-router-dom";
import { Plus, Search } from "lucide-react";
import { medicinesApi } from "../api/client";
import { BatchForm, MedicineForm } from "../components/stock/StockForms";
import { BatchBars, StockAxis, StockTotal } from "../components/stock/StockLine";
import StockPanel from "../components/stock/StockPanel";
import Pagination from "../components/ui/Pagination";
import { Dialog } from "../components/ui/Sheet";
import { useToast } from "../context/ToastContext";
import useDetailPanel from "../hooks/useDetailPanel";
import useFormRoute from "../hooks/useFormRoute";
import useMediaQuery, { PHONE_QUERY } from "../hooks/useMediaQuery";
import { formatCurrencyExact } from "../utils/gstReport";
import { moveBetweenRows } from "../utils/rowKeys";
import { batchesToSave } from "../utils/stockForms";
import { batchesOf, describeStock, lineScale, matchesStock, STOCK_SORTS } from "../utils/stockList";

const BASE = "/inventory";

const VIEWS = [
  { id: "", label: "All" },
  { id: "expired", label: "Expired" },
  { id: "near", label: "Expiring" },
  { id: "low", label: "Low" },
  { id: "out", label: "Out" },
];

const NO_FILTERS = { view: "", search: "" };
const count = (value) => value.toLocaleString("en-IN");

// Which form the address asks for: /inventory/new, /inventory/:id/edit,
// /inventory/:id/batches/new or /inventory/:id/batches/:index/edit.
function formFrom([first, second, third]) {
  if (first === "new") return { kind: "medicine" };
  if (second === "edit") return { kind: "medicine", id: first };
  if (second === "batches") {
    return { kind: "batch", id: first, index: third === "new" ? -1 : Number(third) };
  }
  return null;
}

function StockRow({ row, scale, current, tabIndex, onOpen }) {
  const { medicine, held, sellable, expiredUnits, mrp, ptr, is } = row;
  return (
    <button
      type="button"
      className="ledger-row stock-row"
      aria-current={current || undefined}
      tabIndex={tabIndex}
      onClick={() => onOpen(row)}
    >
      <span className="stock-name">
        <b>{medicine.name}</b>
        <small>{[medicine.packagingType, medicine.manufacturer].filter(Boolean).join(", ")}</small>
      </span>
      <BatchBars held={held} {...scale} />
      <span className="stock-units">
        <b>{count(sellable)}</b>
        {expiredUnits > 0 ? (
          <small className="is-expired">{count(expiredUnits)} expired</small>
        ) : is.out ? (
          <small className="is-expired">Out of stock</small>
        ) : (
          is.low && <small className="is-low">Low</small>
        )}
      </span>
      <span className="stock-price">{mrp > 0 && formatCurrencyExact(mrp)}</span>
      <span className="stock-price">{ptr > 0 && formatCurrencyExact(ptr)}</span>
    </button>
  );
}

/** Every medicine, its batches on one line of expiry dates, and the chosen one. */
export default function Inventory() {
  const toast = useToast();
  const navigate = useNavigate();
  const { state: cameFrom } = useLocation();
  const phone = useMediaQuery(PHONE_QUERY);
  const beside = useMediaQuery("(min-width: 1240px)");
  const { panel, openPanel, closeTop } = useDetailPanel();
  const dataVersion = useOutletContext()?.dataVersion ?? 0;
  const nav = useFormRoute(BASE);
  // A form is finished as soon as it is saved. The address follows a moment
  // later, and may by then name a batch that was just deleted.
  const [finished, setFinished] = useState("");
  if (finished && finished !== nav.key) setFinished("");
  const form = finished && finished === nav.key ? null : formFrom(nav.segments);

  // All medicines at once: the totals and counts need them, and so filtering,
  // sorting and paging never have to ask the server.
  const [loaded, setLoaded] = useState(null);
  const [reloads, setReloads] = useState(0);
  const reload = useCallback(() => setReloads((n) => n + 1), []);

  const [filters, setFilters] = useState(NO_FILTERS);
  const [sort, setSort] = useState("name");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [chosen, setChosen] = useState("");
  const [deleting, setDeleting] = useState(null);
  const top = useRef(null);
  const list = useRef(null);
  const leavingRef = useRef(null);

  useEffect(() => {
    let current = true;
    medicinesApi
      .listAll()
      .then((medicines) => current && setLoaded({ medicines }))
      .catch((err) => current && setLoaded({ error: err.message }));
    return () => {
      current = false;
    };
  }, [dataVersion, reloads]);

  const all = useMemo(
    () => (loaded?.medicines || []).map((medicine) => describeStock(medicine)),
    [loaded],
  );
  const scale = useMemo(() => lineScale(all), [all]);
  const found = useMemo(() => {
    const { compare } = STOCK_SORTS.find(({ id }) => id === sort);
    return all
      .filter((row) => (!filters.view || row.is[filters.view]) && matchesStock(row, filters.search))
      .sort(compare);
  }, [all, filters, sort]);

  const lastPage = Math.max(1, Math.ceil(found.length / limit));
  const shownPage = Math.min(page, lastPage);
  const rows = found.slice((shownPage - 1) * limit, shownPage * limit);

  // Beside the list a medicine is only a selection. Over it, on a smaller screen,
  // it is in the address, so the Back button closes it. Forms always are.
  const linked = panel?.type === "stock" ? panel.id : "";
  const openId = form ? form.id : linked || (beside && chosen);
  const shown = openId ? all.find((row) => row.id === openId) : beside && !form ? rows[0] : undefined;

  const missing =
    Boolean(loaded?.medicines && form?.id) &&
    (!shown || (form.kind === "batch" && form.index !== -1 && !batchesToSave(shown.medicine)[form.index]));
  const { close: closeForm } = nav;
  useEffect(() => {
    if (!missing) return;
    toast.error(shown ? "That batch no longer exists." : "That medicine no longer exists.");
    closeForm();
    // Told once, when the address turns out to lead nowhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missing]);

  const open = (row) => {
    const choose = () => {
      setChosen(row.id);
      if (form) navigate(BASE, { replace: true });
      else if (!beside) openPanel("stock", row.id);
      else if (linked) openPanel("stock", row.id, { replace: true });
    };
    if (leavingRef.current) leavingRef.current(choose);
    else choose();
  };

  const clearChoice = () => {
    // A form that is open stays open, whatever the list shows.
    if (form) return;
    setChosen("");
    if (linked) closeTop();
  };

  const change = (next) => {
    setFilters((prev) => ({ ...prev, ...next }));
    setPage(1);
    clearChoice();
  };

  const goTo = (next) => {
    setPage(next);
    clearChoice();
    if (top.current?.getBoundingClientRect().top < 0) top.current.scrollIntoView();
  };

  const onRowKeys = (event) => {
    const moved = moveBetweenRows(event, list.current);
    if (moved >= 0 && beside && !form) open(rows[moved]);
  };

  const put = (medicine) => {
    // A medicine can be added before the list is there, or after it failed to load.
    if (!loaded?.medicines) {
      setLoaded(null);
      reload();
      return;
    }
    setLoaded((prev) => ({
      medicines: [...prev.medicines.filter((item) => item._id !== medicine._id), medicine],
    }));
  };

  const onSaved = (medicine) => {
    put(medicine);
    setChosen(medicine._id);
    setFinished(nav.key);
    nav.close();
  };

  const onAdded = (medicine) => {
    put(medicine);
    setChosen(medicine._id);
    // Over the list, the new medicine takes the place of the form.
    if (beside) nav.close();
    else {
      navigate(
        { pathname: BASE, search: `?view=stock.${medicine._id}` },
        { replace: true, state: { panelDepth: cameFrom?.fromList ? 1 : 0 } },
      );
    }
  };

  const remove = async () => {
    const { medicine } = deleting;
    setDeleting(null);
    try {
      const res = await medicinesApi.remove(medicine._id);
      toast.success(res.message);
      clearChoice();
      setLoaded((prev) => ({
        medicines: prev.medicines.filter((item) => item._id !== medicine._id),
      }));
    } catch (err) {
      toast.error(err.message);
    }
  };

  const failed = loaded?.error && (
    <div className="ledger-note" role="alert">
      <p className="muted">{loaded.error}</p>
      <button
        type="button"
        className="btn btn-secondary"
        onClick={() => {
          setLoaded(null);
          reload();
        }}
      >
        Try again
      </button>
    </div>
  );

  const record = (onBack) => {
    if (failed && openId && !beside) return <div className="record">{failed}</div>;
    if (form && (missing || (form.id && !shown))) return <p className="record muted">Loading…</p>;
    if (form?.kind === "medicine") {
      return (
        <MedicineForm
          key={nav.key}
          medicine={shown?.medicine}
          leavingRef={leavingRef}
          onSaved={form.id ? onSaved : onAdded}
          onClose={nav.close}
        />
      );
    }
    if (form) {
      return (
        <BatchForm
          key={nav.key}
          medicine={shown.medicine}
          index={form.index}
          leavingRef={leavingRef}
          onSaved={onSaved}
          onGone={() => {
            setFinished(nav.key);
            reload();
            nav.close();
          }}
          onClose={nav.close}
        />
      );
    }
    if (shown) {
      return (
        <StockPanel
          key={shown.id}
          row={shown}
          onAddBatch={() => nav.open(`${shown.id}/batches/new`)}
          onEdit={() => nav.open(`${shown.id}/edit`)}
          onEditBatch={(index) => nav.open(`${shown.id}/batches/${index}/edit`)}
          onDelete={() => setDeleting(shown)}
          onBack={onBack}
        />
      );
    }
    return (
      <div className="record">
        {onBack && (
          <button type="button" className="btn btn-secondary" onClick={onBack}>
            Back to the list
          </button>
        )}
        <p className="muted">
          {!openId || failed
            ? "The medicine you choose opens here."
            : loaded
              ? "This medicine is no longer in your inventory."
              : "Loading…"}
        </p>
      </div>
    );
  };

  const units = deleting?.held.reduce((total, batch) => total + batch.quantity, 0);
  const batchCount = deleting && batchesOf(deleting.medicine).length;
  // One row takes the Tab key and the arrows move between them, so the panel is
  // one Tab away from the list. Without a panel beside it every row is a stop.
  const tabStop = (rows.find((row) => row.id === shown?.id) || rows[0])?.id;

  return (
    <div className="ledger stock">
      <div className="ledger-main">
        <div className="ledger-head">
          <h1>Inventory</h1>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => (leavingRef.current ? leavingRef.current(() => nav.replace("new")) : nav.open("new"))}
          >
            <Plus size={16} aria-hidden="true" /> {phone ? "Medicine" : "Add medicine"}
          </button>
        </div>

        {!loaded ? (
          <div className="stock-wait" />
        ) : (
          all.length > 0 && <StockTotal rows={found} months={scale.months} />
        )}

        {/* Where the list starts: the bar itself stays in view, so it cannot tell. */}
        <div ref={top} />
        {/* The filters and the years stay in view together: the bars are read by the years. */}
        <div className="stock-top">
          <div className="ledger-bar">
            <div className="dash-filter" role="group" aria-label="Show">
              {VIEWS.map(({ id, label }) => {
                const total = id ? all.filter((row) => row.is[id]).length : all.length;
                return (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={filters.view === id}
                    disabled={total === 0 && filters.view !== id}
                    onClick={() => change({ view: id })}
                  >
                    {label} {loaded?.medicines && count(total)}
                  </button>
                );
              })}
            </div>
            <label className="ledger-search">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={filters.search}
                onChange={(e) => change({ search: e.target.value })}
                placeholder={phone ? "Search stock" : "Medicine, maker or batch"}
                aria-label="Search stock"
              />
            </label>
            <select
              aria-label="Sort by"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                goTo(1);
              }}
            >
              {STOCK_SORTS.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          {rows.length > 0 && <StockAxis months={scale.months} />}
        </div>

        {!loaded ? (
          <p className="ledger-note muted" role="status">
            Loading your stock…
          </p>
        ) : failed ? (
          failed
        ) : rows.length === 0 ? (
          <div className="ledger-note">
            <p className="muted">{all.length === 0 ? "No medicines yet." : "No medicines match."}</p>
            {all.length > 0 && (
              <button type="button" className="text-btn" onClick={() => change(NO_FILTERS)}>
                Show all medicines
              </button>
            )}
          </div>
        ) : (
          <>
            <ul className="stock-rows" ref={list} onKeyDown={onRowKeys}>
              {rows.map((row) => (
                <li key={row.id}>
                  <StockRow
                    row={row}
                    scale={scale}
                    current={shown?.id === row.id}
                    tabIndex={beside && tabStop !== row.id ? -1 : undefined}
                    onOpen={open}
                  />
                </li>
              ))}
            </ul>
            <Pagination
              pagination={{ totalItems: found.length, totalPages: lastPage }}
              page={shownPage}
              onPageChange={goTo}
              limit={limit}
              onLimitChange={(next) => {
                setLimit(next);
                goTo(1);
              }}
              itemLabel="medicines"
            />
          </>
        )}
      </div>

      {beside && (
        <aside className="ledger-side" aria-label="Chosen medicine">
          <div>{record()}</div>
        </aside>
      )}

      <Dialog
        open={!beside && Boolean(form || linked)}
        onClose={() => {
          if (!form) closeTop();
          else if (leavingRef.current) leavingRef.current(nav.close);
          else nav.close();
        }}
        className="sheet-side record-sheet"
        label="Medicine"
      >
        {!beside && record(closeTop)}
      </Dialog>

      <Dialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        className="ask"
        label="Delete this medicine?"
      >
        <h2>Delete {deleting?.medicine.name}?</h2>
        <p>
          {batchCount === 1 ? "Its batch is" : `All ${batchCount} batches are`} deleted with it
          {units > 0 && `, and ${count(units)} units leave your stock`}. This cannot be undone.
        </p>
        <div className="ask-actions">
          <button type="button" className="btn btn-danger" onClick={remove}>
            Delete medicine
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setDeleting(null)}
            data-autofocus
          >
            Keep it
          </button>
        </div>
      </Dialog>
    </div>
  );
}
