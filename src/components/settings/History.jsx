import { ChevronDown, Search } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { activityApi } from "../../api/client";
import useRecords from "../../hooks/useRecords";
import { describeActivity, describeChanges, formatMoment } from "../../utils/activityText";
import { formatCalendarDate } from "../../utils/dateUtils";
import { formatCurrencyExact } from "../../utils/gstReport";
import { getLineTotalWithGst } from "../../utils/invoiceTax";
import Pagination from "../ui/Pagination";

const VIEWS = [
  { id: "", label: "Everything" },
  { id: "bill", label: "Bills" },
  { id: "user", label: "People" },
];
const TYPING_PAUSE_MS = 250;

function Changes({ changes }) {
  return (
    <dl className="settings-changes">
      {describeChanges(changes).map(({ label, from, to }, index) => (
        <div key={index}>
          <dt>{label}</dt>
          <dd>
            {from !== undefined && (
              <>
                <s>{from}</s> <span aria-hidden="true">→</span>
                <span className="sr-only">, now</span>{" "}
              </>
            )}
            {to}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The bill as it was when it was deleted. */
function DeletedBill({ id }) {
  const load = useCallback(async () => (await activityApi.get(id)).data, [id]);
  const { items: entry, error, retry } = useRecords(load, 0);
  const bill = entry?.snapshot;

  if (error) {
    return (
      <p className="muted" role="alert">
        {error}{" "}
        <button type="button" className="text-btn" onClick={retry}>
          Try again
        </button>
      </p>
    );
  }
  if (!bill) return <p className="muted">Loading the bill…</p>;
  return (
    <>
      <p className="muted">
        {bill.customerDetails?.name || bill.supplier || "No name"}, {formatCalendarDate(bill.invoiceDate)},{" "}
        {bill.status === "paid" ? "paid" : "unpaid"}
      </p>
      <ul className="bill-medicines">
        {bill.items.map((line, index) => (
          <li key={index}>
            <span>
              <b>{line.medicineName}</b>
              <small>
                {line.quantity}
                {line.free > 0 && ` + ${line.free} free`}
                {line.batchNumber && (
                  <>
                    , <span className="code">{line.batchNumber}</span>
                  </>
                )}
              </small>
            </span>
            <span className="row-num">{formatCurrencyExact(getLineTotalWithGst(line))}</span>
          </li>
        ))}
      </ul>
      <p>
        Total <b>{formatCurrencyExact(bill.total)}</b>
      </p>
    </>
  );
}

function Entry({ entry }) {
  const [open, setOpen] = useState(false);
  const isDeletedBill = entry.subject === "bill" && entry.action === "deleted";
  const what = (
    <>
      <span>
        <b>{entry.actor.name}</b> {describeActivity(entry)}
      </span>
      <small className="muted">{formatMoment(entry.createdAt)}</small>
    </>
  );

  if (!isDeletedBill && !entry.changes?.length) return <li className="settings-entry">{what}</li>;
  return (
    <li>
      <button
        type="button"
        className="settings-entry"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
      >
        {what}
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && (
        <div className="settings-detail">
          {isDeletedBill ? <DeletedBill id={entry._id} /> : <Changes changes={entry.changes} />}
        </div>
      )}
    </li>
  );
}

/** Who made, changed or deleted a bill or an account. For admins only. */
export default function History() {
  const [subject, setSubject] = useState("");
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(typed.trim());
      setPage(1);
    }, TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  const load = useCallback(
    async () => (await activityApi.list({ page, limit, subject, search })).data,
    [page, limit, subject, search],
  );
  const { items: found, error, retry } = useRecords(load, 0);

  return (
    <section aria-labelledby="history-title">
      <div className="settings-head">
        <h2 id="history-title">History</h2>
      </div>
      <div className="ledger-bar">
        <div className="dash-filter" role="group" aria-label="Show">
          {VIEWS.map(({ id, label }) => (
            <button
              key={label}
              type="button"
              aria-pressed={subject === id}
              onClick={() => {
                setSubject(id);
                setPage(1);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="ledger-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="Bill number or person"
            aria-label="Search the history"
          />
        </label>
      </div>

      {error ? (
        <div className="ledger-note" role="alert">
          <p className="muted">{error}</p>
          <button type="button" className="btn btn-secondary" onClick={retry}>
            Try again
          </button>
        </div>
      ) : !found ? (
        <p className="ledger-note muted" role="status">
          Loading the history…
        </p>
      ) : found.items.length === 0 ? (
        <p className="ledger-note muted">
          {search || subject ? "Nothing matches." : "Nothing yet. Changes show here from now on."}
        </p>
      ) : (
        <>
          <ul className="settings-history">
            {found.items.map((entry) => (
              <Entry key={entry._id} entry={entry} />
            ))}
          </ul>
          <Pagination
            pagination={found.pagination}
            page={page}
            onPageChange={setPage}
            limit={limit}
            onLimitChange={(next) => {
              setLimit(next);
              setPage(1);
            }}
            itemLabel="changes"
          />
        </>
      )}
    </section>
  );
}
