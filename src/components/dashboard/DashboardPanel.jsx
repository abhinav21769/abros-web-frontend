import { useEffect, useState } from "react";
import { gstApi } from "../../api/client";
import useDetailPanel from "../../hooks/useDetailPanel";
import { financialYearOf } from "../../utils/dashboardData";
import { formatCalendarDate } from "../../utils/dateUtils";
import { formatCurrency } from "../../utils/gstReport";
import BillRows from "../BillRows";
import Sheet from "../ui/Sheet";

const count = (n, one, many) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

// The GST report already lists one month's sale bills, so the Dashboard does
// not have to page through every bill of the year to find them.
function SoldMonth({ month }) {
  const [loaded, setLoaded] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const [year, number] = month.id.split("-").map(Number);
    gstApi
      .quarterlySummary({
        financialYear: financialYearOf(new Date(Date.UTC(year, number - 1, 15))),
        month: number,
        periodType: "monthly",
      })
      .then((res) => active && setLoaded({ bills: res.data.invoices }))
      .catch((err) => active && setLoaded({ error: err.message }));
    return () => {
      active = false;
    };
  }, [month.id, attempt]);

  if (!loaded) return <p className="muted">Loading the bills…</p>;
  if (loaded.error) {
    return (
      <div role="alert">
        <p className="muted">{loaded.error}</p>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            setLoaded(null);
            setAttempt(attempt + 1);
          }}
        >
          Try again
        </button>
      </div>
    );
  }

  const bills = loaded.bills.map((bill) => ({ ...bill, customer: { name: bill.customerName } }));
  return (
    <>
      <p className="muted">Sold before GST on {count(bills.length, "bill", "bills")}</p>
      <BillRows bills={bills} amount="subtotal" showParty />
    </>
  );
}

function Batches({ column, onOpenMedicine }) {
  return (
    <>
      <p className="muted">
        At cost, in {count(column.batches.length, "batch", "batches")}
        {column.kind === "expired" && ". Expired batches cannot be sold."}
      </p>
      <ul className="rows">
        {column.batches.map((batch) => (
          <li key={batch.id}>
            <button
              type="button"
              className="row row-pair"
              onClick={() => onOpenMedicine(batch.medicineId)}
            >
              <span>
                <b>{batch.name}</b>
                <small>
                  {batch.batchNumber}, {count(batch.quantity, "unit", "units")},{" "}
                  {formatCalendarDate(batch.expiryDate)}
                </small>
              </span>
              <span className="row-num">{formatCurrency(batch.value)}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/** What one bar of the chart is made of, or one name's unpaid bills. */
export default function DashboardPanel({ data }) {
  const { panel, openPanel, closeAll } = useDetailPanel();

  const columns = [...data.months, data.expired, ...data.ahead];
  const column = columns.find((c) => c.kind === panel?.type && c.id === panel.id);
  const party = panel?.type === "unpaid" ? data.owes.find((o) => o.id === panel.id) : null;

  return (
    <Sheet
      open={Boolean(column || party)}
      onClose={closeAll}
      title={column?.title || party?.name || ""}
    >
      <p className="figure">{formatCurrency(column ? column.value : party?.total)}</p>
      {column?.kind === "sold" && <SoldMonth key={column.id} month={column} />}
      {column?.batches && (
        <Batches column={column} onOpenMedicine={(id) => openPanel("medicine", id)} />
      )}
      {party && (
        <>
          <p className="muted">
            Owed on {count(party.bills.length, "bill", "bills")}. This customer is no longer in your
            list.
          </p>
          <BillRows bills={party.bills} />
        </>
      )}
    </Sheet>
  );
}
