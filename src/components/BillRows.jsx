import { Link } from "react-router-dom";
import { billParty, billPath } from "../utils/dashboardData";
import { formatRecentDate } from "../utils/dashboardMetrics";
import { formatCurrency } from "../utils/gstReport";

export function BillLink({ bill, className, onClick, children }) {
  // `fromList` makes closing the bill come back here instead of to the bills page.
  return (
    <Link to={billPath(bill)} state={{ fromList: true }} className={className} onClick={onClick}>
      {children}
    </Link>
  );
}

/** Bills in a side panel. `showParty` leads with who the bill is for. */
export default function BillRows({ bills, amount = "total", showParty = false, onPaid }) {
  return (
    <ul className="rows">
      {bills.map((bill) => (
        <li key={bill._id}>
          <BillLink bill={bill} className="row row-pair">
            <span>
              <b>{showParty ? billParty(bill) : bill.invoiceNumber}</b>
              <small>
                {showParty && `${bill.invoiceNumber}, `}
                {formatRecentDate(bill.invoiceDate)}
              </small>
            </span>
            <span className="row-num">{formatCurrency(bill[amount])}</span>
          </BillLink>
          {onPaid && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onPaid(bill)}>
              Mark paid
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
