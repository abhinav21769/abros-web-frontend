import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { Plus, Search } from "lucide-react";
import { invoicesApi } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import useDetailPanel from "../../hooks/useDetailPanel";
import useMediaQuery, { PHONE_QUERY } from "../../hooks/useMediaQuery";
import { ageBandOf, groupByMonth, matchesBill, oldestFirst, plural } from "../../utils/billList";
import { billParty } from "../../utils/dashboardData";
import { formatCalendarDate } from "../../utils/dateUtils";
import { formatCurrency } from "../../utils/gstReport";
import { downloadInvoicePdf, printInvoicePdf, shareInvoicePdf } from "../../utils/invoiceExport";
import PaymentDateModal from "../PaymentDateModal";
import Pagination from "../ui/Pagination";
import { Dialog } from "../ui/Sheet";
import BillPanel from "./BillPanel";
import BillStatus from "./BillStatus";
import UnpaidAges from "./UnpaidAges";

const VIEWS = [
  { id: "", label: "All" },
  { id: "pending", label: "Unpaid" },
  { id: "paid", label: "Paid" },
  { id: "cancelled", label: "Cancelled" },
];

const NO_FILTERS = { view: "", band: "", search: "", paymentType: "" };

const SHARED = {
  share: "Invoice shared.",
  "share-text": "Invoice details shared.",
  open: "PDF opened — use your browser menu to share.",
  download: "Sharing not supported here — PDF downloaded instead.",
};

// What the panel's Print, Share and PDF do; each returns what to say afterwards.
const PDF_ACTIONS = {
  print: async (bill) =>
    (await printInvoicePdf(bill))?.method === "open"
      ? "PDF opened — use your browser menu to print."
      : "",
  share: async (bill) => SHARED[(await shareInvoicePdf(bill)).method],
  download: async (bill) => {
    await downloadInvoicePdf(bill);
    return "Invoice downloaded as PDF.";
  },
};

/** What deleting a bill does to stock, which depends on whether it holds any. */
function stockNote(bill) {
  if (bill.invoiceType === "purchase") {
    return bill.status === "paid" ? "The stock it added is taken out again. " : "";
  }
  return bill.status === "cancelled" ? "" : "Its medicines go back into stock. ";
}

function BillRow({ bill, sameDay, current, tabIndex, onOpen }) {
  const names = bill.items.map((line) => line.medicineName).join(", ");
  return (
    <button
      type="button"
      className={`ledger-row${bill.status === "cancelled" ? " is-void" : ""}`}
      data-id={bill._id}
      aria-current={current || undefined}
      tabIndex={tabIndex}
      onClick={() => onOpen(bill)}
    >
      <span className={`ledger-day${sameDay ? " is-same" : ""}`}>
        {formatCalendarDate(bill.invoiceDate).slice(0, 2)}
      </span>
      <b>{billParty(bill)}</b>
      <span className="ledger-number">{bill.invoiceNumber}</span>
      <span className="ledger-count">{plural(bill.items.length, "medicine")}</span>
      <span className="ledger-names">{names}</span>
      <BillStatus bill={bill} />
      <span className="ledger-amount">{formatCurrency(bill.total)}</span>
    </button>
  );
}

/**
 * The bills of one kind, sale or purchase, with the chosen one beside them.
 * `covered` says that the bill form or the preview is on top; `version` changes
 * when a bill was saved elsewhere and the list has to load again.
 */
export default function BillList({ type, hidden, covered, version, onNew, onEdit, onPreview }) {
  const toast = useToast();
  const isPurchase = type === "purchase";
  const phone = useMediaQuery(PHONE_QUERY);
  const beside = useMediaQuery("(min-width: 1240px)");
  const { panel, openPanel, closeTop } = useDetailPanel();
  const dataVersion = useOutletContext()?.dataVersion ?? 0;

  const [filters, setFilters] = useState(NO_FILTERS);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [reloads, setReloads] = useState(0);
  const refresh = `${version}.${dataVersion}.${reloads}`;
  const reload = () => setReloads((n) => n + 1);

  // One page from the server, and separately every unpaid bill: the ages need
  // them all, and so the Unpaid list never has to ask for a page.
  const [loaded, setLoaded] = useState(null);
  const [ledger, setLedger] = useState(null);

  const [chosen, setChosen] = useState(null);
  const [fetched, setFetched] = useState(null);
  const [busy, setBusy] = useState("");
  const [paying, setPaying] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const top = useRef(null);
  const rows = useRef(null);

  const { view, band, search, paymentType } = filters;
  const showsUnpaid = view === "pending";
  const query = JSON.stringify([view, search.trim(), paymentType, page, limit]);

  useEffect(() => {
    if (showsUnpaid) return undefined;
    let current = true;
    const params = { page, limit, invoiceType: type };
    if (search.trim()) params.search = search.trim();
    if (paymentType) params.paymentType = paymentType;
    if (view) params.status = view;

    const timer = setTimeout(
      () =>
        invoicesApi
          .list(params)
          .then(({ data }) => {
            if (!current) return;
            // The last bill of the last page may just have been deleted.
            if (data.items.length === 0 && page > 1) setPage(page - 1);
            else setLoaded({ query, ...data });
          })
          .catch((err) => current && setLoaded({ query, error: err.message })),
      search ? 200 : 0,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [showsUnpaid, type, view, search, paymentType, page, limit, query, refresh]);

  useEffect(() => {
    let current = true;
    Promise.all([
      invoicesApi.listAll({ invoiceType: type, status: "pending" }),
      // Cancelling removes a bill, so only old records can still be cancelled.
      invoicesApi.list({ invoiceType: type, status: "cancelled", page: 1, limit: 1 }),
    ])
      .then(
        ([unpaid, cancelled]) =>
          current &&
          setLedger({
            unpaid: oldestFirst(unpaid),
            hasCancelled: cancelled.data.pagination?.totalItems > 0,
          }),
      )
      .catch((err) => current && setLedger({ unpaid: [], error: err.message }));
    return () => {
      current = false;
    };
  }, [type, refresh]);

  const unpaid = useMemo(() => ledger?.unpaid || [], [ledger]);
  const matching = useMemo(
    () =>
      showsUnpaid
        ? unpaid.filter(
            (bill) => (!band || ageBandOf(bill) === band) && matchesBill(bill, { search, paymentType }),
          )
        : [],
    [showsUnpaid, unpaid, band, search, paymentType],
  );
  const lastPage = Math.max(1, Math.ceil(matching.length / limit));
  const shownPage = showsUnpaid ? Math.min(page, lastPage) : page;

  const source = showsUnpaid ? ledger : loaded;
  const waiting = showsUnpaid ? !ledger : loaded?.query !== query;
  const pagination = showsUnpaid
    ? { totalItems: matching.length, totalPages: lastPage }
    : loaded?.pagination;
  const months = useMemo(
    () =>
      groupByMonth(
        showsUnpaid
          ? matching.slice((shownPage - 1) * limit, shownPage * limit)
          : loaded?.items || [],
        { oldest: showsUnpaid },
      ),
    [showsUnpaid, matching, shownPage, limit, loaded],
  );
  const bills = useMemo(() => months.flatMap((month) => month.bills), [months]);

  // Beside the list a bill is only a selection. Over it, on a smaller screen, it
  // is in the address, so the Back button closes it.
  const linked = panel?.type === "bill" ? panel.id : "";
  const openId = linked || (beside ? chosen?._id : "") || "";
  const listed = [...bills, ...unpaid].find((bill) => bill._id === openId);
  const known = [listed, fetched?.bill, chosen].find((bill) => bill?._id === openId);
  const shown = openId ? known : beside ? bills[0] : undefined;
  const missing = Boolean(openId && !listed && loaded && ledger);

  // A bill that is on another page, or that has just left this list by being paid.
  useEffect(() => {
    if (!missing) return undefined;
    let current = true;
    invoicesApi
      .get(openId)
      .then((res) => current && setFetched({ id: openId, bill: res.data }))
      .catch((err) => current && setFetched({ id: openId, error: err.message }));
    return () => {
      current = false;
    };
  }, [missing, openId, refresh]);

  const open = useCallback(
    (bill) => {
      setChosen(bill);
      // Back closes a bill along with a payment question left open on it.
      setPaying(null);
      if (!beside) openPanel("bill", bill._id);
      else if (linked) openPanel("bill", bill._id, { replace: true });
    },
    [beside, linked, openPanel],
  );

  const change = (next) => {
    setFilters((prev) => ({ ...prev, ...next }));
    setPage(1);
    setChosen(null);
    if (linked) closeTop();
  };

  const goTo = (next) => {
    setPage(next);
    setChosen(null);
    // The new page starts at its first bill, not wherever the last one ended.
    if (top.current?.getBoundingClientRect().top < 0) top.current.scrollIntoView();
  };

  const moveBetweenRows = (event) => {
    const list = [...rows.current.querySelectorAll(".ledger-row")];
    const from = list.indexOf(document.activeElement);
    const to = { ArrowDown: from + 1, ArrowUp: from - 1, Home: 0, End: list.length - 1 }[event.key];
    if (from < 0 || to === undefined || !list[to]) return;
    event.preventDefault();
    list[to].focus();
    if (beside) open(bills[to]);
  };

  const act = async (action) => {
    const bill = shown;
    if (action === "preview") return onPreview(bill);
    if (action === "edit") return onEdit(bill);
    if (action === "pay") return setPaying(bill);
    if (action === "delete") return setDeleting(bill);

    setBusy(action);
    try {
      const said = await PDF_ACTIONS[action]((await invoicesApi.get(bill._id)).data);
      if (said) toast.success(said);
    } catch (err) {
      // Closing the phone's own share menu is not a failure.
      if (err?.name !== "AbortError") toast.error(err.message || "Could not open the PDF.");
    } finally {
      setBusy("");
    }
    return undefined;
  };

  const markPaid = async (paidAt) => {
    try {
      const res = await invoicesApi.update(paying._id, { status: "paid", paidAt });
      toast.success(res.message);
      // It may leave this list now; the panel keeps showing it as paid.
      setChosen({ ...paying, status: "paid", paidAt });
      setPaying(null);
      reload();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const remove = async () => {
    const bill = deleting;
    setDeleting(null);
    setBusy("delete");
    try {
      const res = await invoicesApi.remove(bill._id);
      toast.success(res.message);
      setChosen(null);
      if (linked) closeTop();
      reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy("");
    }
  };

  const filtered = Boolean(view || search || paymentType);
  const views = VIEWS.filter(({ id }) => id !== "cancelled" || ledger?.hasCancelled || view === id);
  const empty =
    showsUnpaid && unpaid.length === 0
      ? `Nothing to ${isPurchase ? "pay" : "collect"}. Every bill is paid.`
      : filtered
        ? "No bills match."
        : `No ${isPurchase ? "purchases" : "sale bills"} yet.`;
  // One row takes the Tab key and the arrows move between them, so the panel is
  // one Tab away from the list. Without a panel beside it every row is a stop.
  const tabStop = (bills.find((bill) => bill._id === shown?._id) || bills[0])?._id;

  const panelFor = (onBack) =>
    shown ? (
      <BillPanel bill={shown} unpaid={unpaid} busy={busy} onAction={act} onBack={onBack} />
    ) : (
      <div className="bill-panel">
        {onBack && (
          <button type="button" className="btn btn-secondary" onClick={onBack}>
            Back to the list
          </button>
        )}
        <p className="muted">
          {fetched?.id === openId && fetched.error
            ? fetched.error
            : openId
              ? "Loading the bill…"
              : "The bill you choose opens here."}
        </p>
      </div>
    );

  const payment = paying && paying._id === shown?._id && (
    <PaymentDateModal invoice={paying} onClose={() => setPaying(null)} onConfirm={markPaid} />
  );

  return (
    <div className="ledger" hidden={hidden}>
      <div className="ledger-main">
        <div className="ledger-head">
          <h1>{isPurchase ? "Purchases" : "Invoices"}</h1>
          {/* A phone has New sale in its tab bar already. */}
          {(isPurchase || !phone) && (
            <button type="button" className="btn btn-primary" onClick={onNew}>
              <Plus size={16} aria-hidden="true" /> {isPurchase ? "New purchase" : "New sale"}
            </button>
          )}
        </div>

        {!ledger && <div className="ages-wait" />}
        {ledger?.error && (
          <p className="ages-note muted" role="alert">
            Could not load what is unpaid.{" "}
            <button type="button" className="text-btn" onClick={reload}>
              Try again
            </button>
          </p>
        )}
        {unpaid.length > 0 && (
          <UnpaidAges
            unpaid={unpaid}
            active={band}
            isPurchase={isPurchase}
            onPick={(id) => change({ band: id, view: id ? "pending" : "" })}
          />
        )}
        {ledger && !ledger.error && unpaid.length === 0 && bills.length > 0 && (
          <p className="ages-note muted">
            Nothing to {isPurchase ? "pay" : "collect"}. Every bill is paid.
          </p>
        )}

        <div className="ledger-bar" ref={top}>
          <div className="dash-filter" role="group" aria-label="Show">
            {views.map(({ id, label }) => (
              <button
                key={label}
                type="button"
                aria-pressed={view === id}
                onClick={() => change({ view: id, band: "" })}
              >
                {label}
                {id === "pending" && unpaid.length > 0 && ` ${unpaid.length.toLocaleString("en-IN")}`}
              </button>
            ))}
          </div>
          <label className="ledger-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => change({ search: e.target.value })}
              placeholder={
                phone ? "Search bills" : `Bill, ${isPurchase ? "supplier" : "customer"} or phone`
              }
              aria-label="Search bills"
            />
          </label>
          <select
            aria-label="Payment type"
            value={paymentType}
            onChange={(e) => change({ paymentType: e.target.value })}
          >
            <option value="">Credit and cash</option>
            <option value="credit">Credit only</option>
            <option value="cash">Cash only</option>
          </select>
        </div>

        {source?.error ? (
          <div className="ledger-note" role="alert">
            <p className="muted">{source.error}</p>
            <button type="button" className="btn btn-secondary" onClick={reload}>
              Try again
            </button>
          </div>
        ) : !source ? (
          <p className="ledger-note muted" role="status">
            Loading the bills…
          </p>
        ) : bills.length === 0 && !waiting ? (
          <div className="ledger-note">
            <p className="muted">{empty}</p>
            {filtered && (
              <button type="button" className="text-btn" onClick={() => change(NO_FILTERS)}>
                Show all bills
              </button>
            )}
          </div>
        ) : (
          <div
            className={`ledger-rows${waiting ? " is-waiting" : ""}`}
            ref={rows}
            onKeyDown={moveBetweenRows}
            aria-busy={waiting}
          >
            {months.map((month) => (
              <section key={month.key} aria-label={month.title}>
                <h2>{month.title}</h2>
                <ul>
                  {month.bills.map((bill, index) => (
                    <li key={bill._id}>
                      <BillRow
                        bill={bill}
                        sameDay={
                          index > 0 &&
                          formatCalendarDate(month.bills[index - 1].invoiceDate) ===
                            formatCalendarDate(bill.invoiceDate)
                        }
                        current={shown?._id === bill._id}
                        tabIndex={beside && tabStop !== bill._id ? -1 : undefined}
                        onOpen={open}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}

        {source && !source.error && (
          <Pagination
            pagination={pagination}
            page={shownPage}
            onPageChange={goTo}
            limit={limit}
            onLimitChange={(next) => {
              setLimit(next);
              goTo(1);
            }}
            itemLabel="bills"
          />
        )}
      </div>

      {beside && (
        <aside className="ledger-side" aria-label="Chosen bill">
          <div>{panelFor()}</div>
        </aside>
      )}

      <Dialog
        open={!beside && !covered && Boolean(linked)}
        // Escape closes the payment question before the bill under it.
        onClose={() => (paying ? setPaying(null) : closeTop())}
        className="sheet-side bill-sheet-side"
        label="Bill"
      >
        {panelFor(closeTop)}
        {payment}
      </Dialog>
      {beside && payment}

      <Dialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        className="ask"
        label="Delete this bill?"
      >
        <h2>Delete {deleting?.invoiceNumber}?</h2>
        <p>
          {deleting && stockNote(deleting)}
          If it is the latest bill, the next one takes its number. This cannot be undone.
        </p>
        <div className="ask-actions">
          <button type="button" className="btn btn-danger" onClick={remove}>
            Delete bill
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
