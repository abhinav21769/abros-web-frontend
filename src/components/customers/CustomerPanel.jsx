import { ArrowLeft, Phone, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { useCanEdit } from "../../context/AuthContext";
import { plural } from "../../utils/billList";
import { buysMost } from "../../utils/customerList";
import { formatRecentDate } from "../../utils/dashboardMetrics";
import { formatCurrency, formatCurrencyExact } from "../../utils/gstReport";
import { BillLink } from "../BillRows";

const PAID_SHOWN = 3;

function UnpaidBills({ bills, onPay, onLeave }) {
  return (
    <>
      <h3>To collect, oldest first</h3>
      <ul className="people-unpaid">
        {bills.map((bill) => (
          <li key={bill._id}>
            <BillLink bill={bill} onClick={onLeave}>
              <span>
                <b>{formatCurrency(bill.total)}</b>
                <small className={`lines-key is-${bill.band}`}>
                  {formatRecentDate(bill.invoiceDate)}, {bill.age === 0 ? "today" : plural(bill.age, "day")}
                </small>
              </span>
              <span className="code">{bill.invoiceNumber}</span>
            </BillLink>
            {onPay && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                aria-label={`Mark ${bill.invoiceNumber} paid`}
                onClick={() => onPay(bill)}
              >
                Mark paid
              </button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function BuysMost({ bills }) {
  return (
    <>
      <h3>
        Buys most <span>Last price</span>
      </h3>
      <ul className="people-buys">
        {buysMost(bills).map((item) => (
          <li key={item.id}>
            <span>
              <b>{item.name}</b>
              <small>
                {plural(item.units, "unit")} on {plural(item.bills, "bill")}
              </small>
            </span>
            <span>
              {formatCurrencyExact(item.rate)}
              {item.discount > 0 && <small>less {item.discount}%</small>}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function PaidBills({ bills, onLeave }) {
  return (
    <>
      <h3>Latest paid</h3>
      <ul className="people-paid">
        {bills.map((bill) => (
          <li key={bill._id}>
            <BillLink bill={bill} onClick={onLeave}>
              <span className="muted">{formatRecentDate(bill.invoiceDate)}</span>
              <span className="code">{bill.invoiceNumber}</span>
              <b>{formatCurrency(bill.total)}</b>
            </BillLink>
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * One customer beside the list, or over it when there is no room beside.
 * `onLeave` is called before a link here leaves the page. `billsNote` stands in
 * for the bills until they are known.
 */
export default function CustomerPanel({ row, billsNote, onPay, onEdit, onDelete, onLeave, onBack }) {
  const canEdit = useCanEdit();
  const { customer, licences, known, bills, recent, unpaid, owed } = row;
  const paid = bills.filter((bill) => !bill.band).slice(0, PAID_SHOWN);

  return (
    <article className="record people-panel" aria-label={customer.name}>
      <header>
        {onBack && (
          <button type="button" className="icon-btn" onClick={onBack} aria-label="Back to the list">
            <ArrowLeft size={20} />
          </button>
        )}
        <div>
          <p className="muted">{customer.address}</p>
          <h2>{customer.name}</h2>
        </div>
      </header>

      {known ? (
        <div className="record-total is-beside">
          <p className="figure">{formatCurrency(owed)}</p>
          <p className="muted">
            {unpaid.length > 0
              ? `owed on ${plural(unpaid.length, "bill")}`
              : bills.length > 0
                ? "owed, all paid up"
                : "owed, no bills yet"}
          </p>
        </div>
      ) : (
        <div className="record-total">{billsNote}</div>
      )}

      <div className="record-actions">
        {canEdit && (
          <Link
            className="btn btn-primary"
            to="/invoices/new"
            state={{ fromList: true, customer: customer._id }}
            onClick={onLeave}
          >
            <Plus size={16} aria-hidden="true" /> New sale
          </Link>
        )}
        {customer.contact && (
          <a className="btn btn-secondary" href={`tel:${customer.contact}`} aria-label={`Call ${customer.contact}`}>
            <Phone size={16} aria-hidden="true" /> {customer.contact}
          </a>
        )}
      </div>

      {unpaid.length > 0 && <UnpaidBills bills={unpaid} onPay={canEdit ? onPay : undefined} onLeave={onLeave} />}
      {recent.length > 0 && <BuysMost bills={recent} />}
      {paid.length > 0 && <PaidBills bills={paid} onLeave={onLeave} />}

      <h3 className="people-details">
        Details
        {canEdit && (
          <button type="button" className="text-btn" onClick={onEdit} aria-label="Edit this customer">
            Edit
          </button>
        )}
      </h3>
      <dl className="pairs">
        {!customer.contact && (
          <div>
            <dt>Phone</dt>
            <dd>Not set</dd>
          </div>
        )}
        <div>
          <dt>GSTIN</dt>
          <dd>{customer.gstin ? <span className="code">{customer.gstin}</span> : "Not set"}</dd>
        </div>
        <div>
          <dt>Drug licence</dt>
          <dd>
            {licences.length > 0
              ? licences.map((number) => (
                  <span key={number} className="code">
                    {number}
                  </span>
                ))
              : "Not set"}
          </dd>
        </div>
      </dl>

      {canEdit && (
        <button type="button" className="record-delete" onClick={onDelete}>
          Delete this customer
        </button>
      )}
    </article>
  );
}
