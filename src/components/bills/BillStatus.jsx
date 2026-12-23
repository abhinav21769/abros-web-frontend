import { ageBandOf, billAge, plural } from "../../utils/billList";
import { formatRecentDate } from "../../utils/dashboardMetrics";

export default function BillStatus({ bill }) {
  if (bill.status === "cancelled") return <span className="bill-status">Cancelled</span>;
  if (bill.status === "paid") {
    const how = bill.paymentType === "cash" ? "in cash" : bill.paidAt && formatRecentDate(bill.paidAt);
    return <span className="bill-status">{how ? `Paid ${how}` : "Paid"}</span>;
  }
  const age = billAge(bill);
  return (
    <span className={`bill-status is-due is-${ageBandOf(bill)}`}>
      {age ? `Unpaid ${plural(age, "day")}` : "Unpaid"}
    </span>
  );
}
