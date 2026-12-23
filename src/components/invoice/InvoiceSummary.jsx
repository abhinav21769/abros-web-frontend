import { useEffect, useState } from "react";
import { invoicesApi } from "../../api/client";
import { formatCalendarDate } from "../../utils/dateUtils";
import { formatCurrency, formatCurrencyExact } from "../../utils/gstReport";

/** What the customer owes on other bills; nothing is shown if it cannot be read. */
function CustomerDebt({ customer, exceptBill }) {
  const [loaded, setLoaded] = useState(null);

  useEffect(() => {
    let current = true;
    invoicesApi
      .listAll({ customer: customer._id, invoiceType: "sale", status: "pending" })
      .then((bills) => current && setLoaded({ customer: customer._id, bills }))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [customer._id]);

  if (loaded?.customer !== customer._id) return null;
  const bills = loaded.bills.filter((bill) => bill._id !== exceptBill);
  const owed = bills.reduce((total, bill) => total + (Number(bill.total) || 0), 0);
  const oldest = bills.reduce(
    (first, bill) => (!first || new Date(bill.invoiceDate) < new Date(first) ? bill.invoiceDate : first),
    "",
  );

  return (
    <section>
      <h2>{exceptBill ? "Owes on other bills" : "Already owes"}</h2>
      {bills.length === 0 ? (
        <p className="muted">Nothing. {customer.name} has no other unpaid bills.</p>
      ) : (
        <>
          <p className="figure is-small">{formatCurrency(owed)}</p>
          <p className="muted">
            {bills.length} unpaid {bills.length === 1 ? "bill" : "bills"}, oldest{" "}
            {formatCalendarDate(oldest)}
          </p>
        </>
      )}
    </section>
  );
}

export default function InvoiceSummary({ totals, stockLeft, customer, exceptBill }) {
  const rows = [
    ["Before GST", totals.subtotal],
    ["CGST", totals.cgst],
    ["SGST", totals.sgst],
    ["Round off", totals.roundOff],
  ];

  return (
    <aside className="bill-summary" aria-label="Bill summary">
      <section>
        <h2>Total</h2>
        <p className="figure">{formatCurrency(totals.grandTotal)}</p>
        <dl className="pairs">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{formatCurrencyExact(value)}</dd>
            </div>
          ))}
        </dl>
      </section>

      {stockLeft.length > 0 && (
        <section>
          <h2>Left in stock after this bill</h2>
          <dl className="pairs">
            {stockLeft.map(({ key, name, batchNumber, left }) => (
              <div key={key}>
                <dt>
                  {name} <span className="code">{batchNumber || "all batches"}</span>
                </dt>
                <dd className={left < 0 ? "is-expired" : ""}>
                  {left < 0 ? "Not enough" : left.toLocaleString("en-IN")}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {customer && <CustomerDebt customer={customer} exceptBill={exceptBill} />}
    </aside>
  );
}
