import { ArrowLeft, Download, Eye, Pencil, Printer, Share2 } from "lucide-react";
import { useCanEdit } from "../../context/AuthContext";
import useDetailPanel from "../../hooks/useDetailPanel";
import { otherUnpaid, plural, sumTotals } from "../../utils/billList";
import { billParty } from "../../utils/dashboardData";
import { formatCalendarDate } from "../../utils/dateUtils";
import { formatCurrency, formatCurrencyExact } from "../../utils/gstReport";
import { calculateInvoiceTax, getLineTotalWithGst } from "../../utils/invoiceTax";
import BillStatus from "./BillStatus";

const TOOLS = [
  { id: "preview", label: "Preview", Icon: Eye },
  { id: "print", label: "Print", Icon: Printer },
  { id: "share", label: "Share", Icon: Share2 },
  { id: "download", label: "PDF", Icon: Download },
  { id: "edit", label: "Edit", Icon: Pencil },
];

function OtherBills({ bill, unpaid, isPurchase }) {
  const { openPanel } = useDetailPanel();
  const others = otherUnpaid(bill, unpaid);
  if (others.length === 0) return null;

  const amount = formatCurrency(sumTotals(others));
  const on = `on ${plural(others.length, "other bill")}`;
  const customerId = bill.customer?._id;
  return (
    <p className="bill-others">
      {isPurchase ? "You also owe them" : "They also owe"} <b>{amount}</b>{" "}
      {customerId ? (
        <button type="button" className="text-btn" onClick={() => openPanel("customer", customerId)}>
          {on}
        </button>
      ) : (
        on
      )}
    </p>
  );
}

/** One bill beside the list, or over it when there is no room beside. */
export default function BillPanel({ bill, unpaid, busy, onAction, onBack }) {
  const canEdit = useCanEdit();
  const isPurchase = bill.invoiceType === "purchase";
  const totals = calculateInvoiceTax(bill.items);
  const pairs = [
    ["Before GST", formatCurrencyExact(totals.subtotal)],
    ["CGST and SGST", formatCurrencyExact(totals.cgst + totals.sgst)],
    ["Round off", formatCurrencyExact(totals.roundOff)],
    [
      "Payment",
      `${bill.paymentType === "cash" ? "Cash" : "Credit"}${
        bill.status === "paid" && bill.paidAt ? `, paid ${formatCalendarDate(bill.paidAt)}` : ""
      }`,
    ],
  ];

  return (
    <article className="record" aria-label={`Bill ${bill.invoiceNumber}`}>
      <header>
        {onBack && (
          <button type="button" className="icon-btn" onClick={onBack} aria-label="Back to the list">
            <ArrowLeft size={20} />
          </button>
        )}
        <div>
          <p className="muted">
            {bill.invoiceNumber}, {formatCalendarDate(bill.invoiceDate)}
          </p>
          <h2>{billParty(bill)}</h2>
        </div>
      </header>

      <div className="record-total">
        <p className={`figure${bill.status === "cancelled" ? " is-void" : ""}`}>
          {formatCurrency(bill.total)}
        </p>
        <BillStatus bill={bill} />
      </div>

      {canEdit && bill.status === "pending" && (
        <button
          type="button"
          className="btn btn-primary bill-pay"
          disabled={Boolean(busy)}
          onClick={() => onAction("pay")}
        >
          {isPurchase ? "Mark paid and add stock" : "Mark paid"}
        </button>
      )}

      <div className="bill-tools">
        {TOOLS.filter(({ id }) => canEdit || id !== "edit").map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            disabled={Boolean(busy)}
            aria-busy={busy === id || undefined}
            onClick={() => onAction(id)}
          >
            <Icon size={18} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      <ul className="bill-medicines">
        {bill.items.map((line, index) => (
          <li key={index}>
            <span>
              <b>{line.medicineName}</b>
              <small>
                {line.quantity}
                {line.free > 0 && ` + ${line.free} free`}
                {line.discount > 0 && `, ${line.discount}% off`}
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

      <dl className="pairs">
        {pairs.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      <OtherBills bill={bill} unpaid={unpaid} isPurchase={isPurchase} />

      {canEdit && (
        <button
          type="button"
          className="record-delete"
          disabled={Boolean(busy)}
          onClick={() => onAction("delete")}
        >
          Delete this bill
        </button>
      )}
    </article>
  );
}
