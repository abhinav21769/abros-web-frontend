import { useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { customersApi, invoicesApi } from "../api/client";
import CustomerForm from "../components/customers/CustomerForm";
import CustomerPanel from "../components/customers/CustomerPanel";
import { BillBars, CustomerAxis, CustomerTotal } from "../components/customers/CustomerYear";
import PaymentDateModal from "../components/PaymentDateModal";
import Ask from "../components/ui/Ask";
import RecordList from "../components/ui/RecordList";
import { useToast } from "../context/ToastContext";
import useRecordList from "../hooks/useRecordList";
import useRecords from "../hooks/useRecords";
import { plural } from "../utils/billList";
import {
  CUSTOMER_SORTS,
  daysAgo,
  describeCustomers,
  matchesCustomer,
  QUIET_DAYS,
} from "../utils/customerList";
import { formatCurrency } from "../utils/gstReport";

const VIEWS = [
  { id: "", label: "All" },
  { id: "owing", label: "Owing", byBills: true },
  { id: "quiet", label: "Quiet", byBills: true, hint: `No bill for ${QUIET_DAYS} days` },
  { id: "unlicensed", label: "No licence" },
];

const loadCustomers = () => customersApi.listAll();
const loadSales = () => invoicesApi.listAll({ invoiceType: "sale" });

// /customers/new or /customers/:id/edit.
function readForm([first, second]) {
  if (first === "new") return {};
  return second === "edit" ? { id: first } : null;
}

const whyGone = (form, row) => (row ? "" : "That customer no longer exists.");

function CustomerRow({ row, line, fullBar }) {
  const { customer, recent, known, last, billed, owed, unpaid, is } = row;
  return (
    <>
      <span className="lines-name">
        <b>{customer.name}</b>
        <small>
          {is.unlicensed && <em>No drug licence, </em>}
          {customer.address}
        </small>
      </span>
      <BillBars bills={recent} line={line} fullBar={fullBar} />
      <span className={`lines-figure lines-roomy ${last != null && is.quiet ? "is-quiet" : "muted"}`}>
        {known && (last == null ? "No bills" : daysAgo(last))}
      </span>
      <span className="lines-figure lines-wide muted">{billed > 0 && formatCurrency(billed)}</span>
      <span className="lines-figure">
        {unpaid.length > 0 ? (
          <>
            <b>{formatCurrency(owed)}</b>
            <small>{unpaid[0].age === 0 ? "from today" : `for ${plural(unpaid[0].age, "day")}`}</small>
          </>
        ) : (
          last != null && <small>Paid up</small>
        )}
      </span>
    </>
  );
}

/** Every customer, their bills on one line of twelve months, and the chosen one. */
export default function Customers() {
  const toast = useToast();
  const dataVersion = useOutletContext()?.dataVersion ?? 0;
  const customers = useRecords(loadCustomers, dataVersion);
  // The list is there, and can be searched, before all the bills have arrived.
  const sales = useRecords(loadSales, dataVersion);
  const { rows: all, line, fullBar } = useMemo(
    () => describeCustomers(customers.items, sales.items),
    [customers.items, sales.items],
  );
  const list = useRecordList({
    base: "/customers",
    type: "people",
    all,
    ready: Boolean(customers.items),
    sorts: CUSTOMER_SORTS,
    matches: matchesCustomer,
    readForm,
    whyGone,
  });
  const [paying, setPaying] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const known = Boolean(sales.items);
  const views = VIEWS.map((view) => ({ ...view, known: known || !view.byBills }));
  const waitingForBills = !known && !sales.error;
  const viewNeedsBills = !views.find(({ id }) => id === list.filters.view)?.known;

  const markPaid = async (paidAt) => {
    try {
      const res = await invoicesApi.update(paying._id, { status: "paid", paidAt });
      sales.put({ ...sales.items.find((bill) => bill._id === paying._id), status: "paid", paidAt });
      setPaying(null);
      toast.success(res.message);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const remove = async () => {
    const { customer } = deleting;
    setDeleting(null);
    try {
      const res = await customersApi.remove(customer._id);
      toast.success(res.message);
      list.clearChoice();
      customers.drop(customer._id);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const billsNote = sales.error ? (
    <div role="alert">
      <p className="muted">The bills could not be loaded. {sales.error}</p>
      <button type="button" className="text-btn" onClick={sales.retry}>
        Try again
      </button>
    </div>
  ) : (
    <p className="muted" role="status">
      Loading bills…
    </p>
  );

  return (
    <RecordList
      list={list}
      className="people"
      title="Customers"
      noun="customer"
      searchLabel="Search customers"
      searchHint="Name, phone, place or GSTIN"
      views={views}
      waiting={!customers.error && (!customers.items || (viewNeedsBills && waitingForBills))}
      error={customers.error}
      onRetry={customers.retry}
      total={
        known && all.length > 0 ? (
          <CustomerTotal rows={list.found} line={line} />
        ) : (
          !customers.error && (all.length > 0 || !customers.items) && (
            <div className="lines-wait">{sales.error && billsNote}</div>
          )
        )
      }
      axis={<CustomerAxis line={line} />}
      renderRow={(row) => <CustomerRow row={row} line={line} fullBar={fullBar} />}
      renderForm={(form, row, { key, ...shared }) => (
        <CustomerForm
          key={key}
          customer={row?.customer}
          onSaved={(customer) => {
            customers.put(customer);
            list.finish(customer._id);
          }}
          {...shared}
        />
      )}
      renderPanel={(row, onBack) => (
        <CustomerPanel
          key={row.id}
          row={row}
          billsNote={billsNote}
          onPay={setPaying}
          onEdit={() => list.nav.open(`${row.id}/edit`)}
          onDelete={() => setDeleting(row)}
          onLeave={list.remember}
          onBack={onBack}
        />
      )}
      question={
        paying && (
          <PaymentDateModal invoice={paying} onClose={() => setPaying(null)} onConfirm={markPaid} />
        )
      }
      onAnswer={() => setPaying(null)}
    >
      <Ask
        open={Boolean(deleting)}
        title={`Delete ${deleting?.customer.name}?`}
        label="Delete this customer?"
        yes="Delete customer"
        danger
        onYes={remove}
        onNo={() => setDeleting(null)}
      >
        {deleting?.bills.length > 0 &&
          (deleting.bills.length === 1
            ? "The bill you made for them stays, with these details on it. "
            : `The ${plural(deleting.bills.length, "bill")} you made for them stay, with these details on them. `)}
        {deleting?.owed > 0 && `They still owe ${formatCurrency(deleting.owed)}. `}
        This cannot be undone.
      </Ask>
    </RecordList>
  );
}
