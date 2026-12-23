import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { dashboardApi, invoicesApi, medicinesApi } from "../api/client";
import { BillLink } from "../components/BillRows";
import DashboardPanel from "../components/dashboard/DashboardPanel";
import MonthChart from "../components/dashboard/MonthChart";
import { useToast } from "../context/ToastContext";
import useDetailPanel from "../hooks/useDetailPanel";
import {
  billParty,
  buildDashboard,
  financialYearLabel,
  financialYearOf,
  NEAR_EXPIRY_DAYS,
} from "../utils/dashboardData";
import { formatRecentDate } from "../utils/dashboardMetrics";
import { formatCurrency } from "../utils/gstReport";

const ATTENTION_SHOWN = 8;
const NAMES_SHOWN = 5;
const LATEST_SHOWN = 9;

const ATTENTION_KINDS = [
  { id: "expired", label: "Expired" },
  { id: "expiring", label: "Expiring" },
  { id: "out", label: "No stock" },
  { id: "low", label: "Low" },
];

const STATUS_LABELS = { paid: "Paid", pending: "Pending", cancelled: "Cancelled" };

const units = (n) => `${n.toLocaleString("en-IN")} ${n === 1 ? "unit" : "units"}`;

const heading = (now) =>
  now.toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Kolkata",
  });

async function loadDashboard() {
  const now = new Date();
  const [stats, sales, medicines, unpaidSales, unpaidPurchases, latest] = await Promise.all([
    dashboardApi.stats(NEAR_EXPIRY_DAYS),
    dashboardApi.productSales({ financialYear: financialYearOf(now) }),
    medicinesApi.listAll(),
    invoicesApi.listAll({ invoiceType: "sale", status: "pending" }),
    invoicesApi.listAll({ invoiceType: "purchase", status: "pending" }),
    invoicesApi.list({ sortBy: "createdAt", order: "desc", limit: LATEST_SHOWN }),
  ]);

  return buildDashboard({
    stats: stats.data,
    monthlyTotals: sales.data.monthlyGrandTotals,
    medicines,
    unpaidSales,
    unpaidPurchases,
    latest: latest.data.items,
    now,
  });
}

function Attention({ items, onOpen }) {
  const [kind, setKind] = useState("all");
  const [all, setAll] = useState(false);
  const kinds = ATTENTION_KINDS.map((k) => ({
    ...k,
    count: items.filter((item) => item.kind === k.id).length,
  })).filter((k) => k.count > 0);
  // Acting on the last item of a kind must not leave an empty list behind.
  const active = kinds.some((k) => k.id === kind) ? kind : "all";
  const matching = active === "all" ? items : items.filter((item) => item.kind === active);
  const shown = all ? matching : matching.slice(0, ATTENTION_SHOWN);

  return (
    <section aria-labelledby="attention-title">
      <div className="dash-head">
        <h2 id="attention-title">Needs attention</h2>
        {kinds.length > 1 && (
          <div className="dash-filter" role="group" aria-label="Show">
            {[{ id: "all", label: "All", count: items.length }, ...kinds].map((k) => (
              <button
                type="button"
                key={k.id}
                aria-pressed={active === k.id}
                onClick={() => setKind(k.id)}
              >
                {k.label} {k.count}
              </button>
            ))}
          </div>
        )}
      </div>
      {items.length === 0 ? (
        <p className="muted">No expired, expiring or low stock.</p>
      ) : (
        <ul className="rows rows-attention">
          {shown.map((item) => (
            <li key={item.id}>
              <button type="button" className="row" onClick={() => onOpen(item.medicineId)}>
                <span className={`row-tag is-${item.kind}`}>
                  {item.kind === "expiring"
                    ? formatRecentDate(item.expiryDate)
                    : ATTENTION_KINDS.find((k) => k.id === item.kind).label}
                </span>
                <b>{item.name}</b>
                <span className="row-note">
                  {item.kind === "out" && (item.manufacturer || "Nothing left")}
                  {item.kind === "low" && `${units(item.quantity)} left`}
                  {item.batchNumber && `${item.batchNumber}, ${units(item.quantity)}`}
                </span>
                <span className="row-num">{item.value ? formatCurrency(item.value) : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {matching.length > ATTENTION_SHOWN && (
        <button type="button" className="text-btn" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show ${matching.length - ATTENTION_SHOWN} more`}
        </button>
      )}
    </section>
  );
}

function Latest({ bills }) {
  return (
    <section aria-labelledby="latest-title">
      <div className="dash-head">
        <h2 id="latest-title">Latest bills</h2>
        <Link to="/invoices" className="text-btn">
          All bills
        </Link>
      </div>
      {bills.length === 0 ? (
        <p className="muted">No bills yet.</p>
      ) : (
        <ul className="rows rows-latest">
          {bills.map((bill) => (
            <li key={bill._id}>
              <BillLink bill={bill} className="row">
                <span className="code">{bill.invoiceNumber}</span>
                <b>{billParty(bill)}</b>
                <span className="row-note">{formatRecentDate(bill.invoiceDate)}</span>
                <span className={`status is-${bill.status}`}>
                  {STATUS_LABELS[bill.status] || bill.status}
                </span>
                <span className="row-num">{formatCurrency(bill.total)}</span>
              </BillLink>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function OwedToYou({ data, onOpen }) {
  const [all, setAll] = useState(false);
  const { owes, owed, owedBills, billed } = data;
  const rest = owes.slice(NAMES_SHOWN);

  return (
    <section aria-labelledby="owed-title">
      <h2 id="owed-title">Owed to you</h2>
      <p className="figure">{formatCurrency(owed)}</p>
      <p className="muted">
        {owedBills === 0
          ? "Every sale bill is paid."
          : `${owedBills} unpaid ${owedBills === 1 ? "bill" : "bills"}, out of ${formatCurrency(billed)} billed with GST`}
      </p>
      {owes.length > 1 && (
        <div className="owed-bar" aria-hidden="true">
          {owes.map((o, i) => (
            <i key={o.id} style={{ flexGrow: o.total, opacity: Math.max(0.24, 1 - i * 0.13) }} />
          ))}
        </div>
      )}
      <ul className="rows">
        {(all ? owes : owes.slice(0, NAMES_SHOWN)).map((o) => (
          <li key={o.id}>
            <button type="button" className="row row-pair" onClick={() => onOpen(o)}>
              <span>
                <b>{o.name}</b>
                <small>
                  {o.bills.length} {o.bills.length === 1 ? "bill" : "bills"}, oldest{" "}
                  {formatRecentDate(o.bills[0].invoiceDate)}
                </small>
              </span>
              <span className="row-num">{formatCurrency(o.total)}</span>
            </button>
          </li>
        ))}
      </ul>
      {rest.length > 0 && (
        <button type="button" className="text-btn" onClick={() => setAll(!all)}>
          {all
            ? "Show fewer"
            : `Show ${rest.length} more, ${formatCurrency(rest.reduce((t, o) => t + o.total, 0))}`}
        </button>
      )}
    </section>
  );
}

function OwedToSuppliers({ total, bills }) {
  const [all, setAll] = useState(false);
  const extra = bills.length - NAMES_SHOWN;

  return (
    <section aria-labelledby="suppliers-title">
      <h2 id="suppliers-title">You owe suppliers</h2>
      <p className="figure is-small">{formatCurrency(total)}</p>
      {bills.length === 0 && <p className="muted">Every purchase is paid.</p>}
      <ul className="rows">
        {(all ? bills : bills.slice(0, NAMES_SHOWN)).map((bill) => (
          <li key={bill._id}>
            <BillLink bill={bill} className="row row-pair">
              <span>
                <b>{billParty(bill)}</b>
                <small>
                  {bill.invoiceNumber}, {formatRecentDate(bill.invoiceDate)}
                </small>
              </span>
              <span className="row-num">{formatCurrency(bill.total)}</span>
            </BillLink>
          </li>
        ))}
      </ul>
      {extra > 0 && (
        <button type="button" className="text-btn" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show ${extra} more`}
        </button>
      )}
    </section>
  );
}

export default function Dashboard() {
  const toast = useToast();
  // Changes when a bill is marked paid in a side panel.
  const dataVersion = useOutletContext()?.dataVersion ?? 0;
  const { openPanel } = useDetailPanel();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(true);
  const now = new Date();

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // Only the newest request may fill the page: a bill marked paid while an
    // earlier one is still running must not be undone by its older answer.
    let newest = true;
    loadDashboard()
      .then((loaded) => {
        if (!newest) return;
        setData(loaded);
        setError("");
      })
      .catch((err) => {
        if (!newest) return;
        setError(err.message);
        toast.error(err.message);
      })
      .finally(() => {
        if (newest) setRefreshing(false);
      });
    return () => {
      newest = false;
    };
  }, [toast, dataVersion, attempt]);

  const refresh = () => {
    setRefreshing(true);
    setAttempt((count) => count + 1);
  };

  const openMedicine = (id) => openPanel("medicine", id);

  return (
    <div className="dash">
      <header className="dash-title">
        <h1>{heading(now)}</h1>
        <div>
          <span>Financial year {financialYearLabel(financialYearOf(now))}</span>
          <button
            type="button"
            className="icon-btn"
            onClick={refresh}
            disabled={refreshing}
            aria-label="Refresh"
            title="Refresh"
          >
            <RefreshCw size={17} className={refreshing ? "spin" : ""} />
          </button>
        </div>
      </header>

      {!data && !error && (
        <div className="dash-loading" role="status">
          <span className="sr-only">Loading the Dashboard</span>
          <i />
          <i />
          <i />
        </div>
      )}
      {!data && error && (
        <div className="dash-error" role="alert">
          <h2>The Dashboard did not load</h2>
          <p className="muted">{error}</p>
          <button type="button" className="btn btn-primary" onClick={refresh} disabled={refreshing}>
            {refreshing ? "Trying…" : "Try again"}
          </button>
        </div>
      )}

      {data && (
        <>
          <MonthChart data={data} onOpen={(column) => openPanel(column.kind, column.id)} />
          <div className="dash-split">
            <div>
              <Attention items={data.attention} onOpen={openMedicine} />
              <Latest bills={data.latest} />
            </div>
            <aside>
              <OwedToYou
                data={data}
                onOpen={(o) =>
                  o.customerId ? openPanel("customer", o.customerId) : openPanel("unpaid", o.id)
                }
              />
              <OwedToSuppliers total={data.toPay} bills={data.toPayBills} />
            </aside>
          </div>
          <DashboardPanel data={data} />
        </>
      )}
    </div>
  );
}
