import { Download } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useLocation, useOutletContext } from "react-router-dom";
import { gstApi } from "../api/client";
import TaxBillPanel from "../components/gst/TaxBillPanel";
import TaxPeriod from "../components/gst/TaxPeriod";
import YearSelect from "../components/sales/YearSelect";
import RecordList from "../components/ui/RecordList";
import { useToast } from "../context/ToastContext";
import useMediaQuery, { PHONE_QUERY } from "../hooks/useMediaQuery";
import useRecordList from "../hooks/useRecordList";
import useRecords from "../hooks/useRecords";
import { plural } from "../utils/billList";
import { downloadCsv } from "../utils/csvExport";
import { financialYearOf } from "../utils/dashboardData";
import { formatCalendarDate } from "../utils/dateUtils";
import {
  buildFinancialYearOptions,
  buildGstCsv,
  formatAmount,
  gstCsvFilename,
} from "../utils/gstReport";
import { salesYear } from "../utils/salesList";
import {
  currentQuarter,
  describeTaxBills,
  groupBills,
  matchesTaxBill,
  periodLabel,
  sumBills,
  taxSorts,
} from "../utils/taxReturn";

// The figures of the return above the list count all but the last.
const VIEWS = [
  { id: "", label: "All bills", counted: false },
  { id: "registered", label: "With GSTIN", counted: false },
  { id: "unregistered", label: "Without", hint: "Bills without a GSTIN", counted: false },
  { id: "unpaid", label: "Unpaid" },
];

// Every period of a year is a part of the same bills, so they are loaded once.
async function loadReport(fy) {
  const report = await gstApi.quarterlySummary({
    financialYear: fy,
    periodType: "yearly",
    quarter: "all",
  });
  return { fy, report: report.data };
}

const customerOf = (bill) => `${bill.customerName}|${bill.customerGstin}`;

/** What bills, headings and totals have in common: their figures, on the same columns. */
function Cells({ day, name, note, number, sum }) {
  return (
    <>
      <span className="gst-day">{day}</span>
      <span className="lines-name">
        {name}
        {note && <small>{note}</small>}
      </span>
      <span className="gst-number">{number}</span>
      <span className="lines-figure gst-taxable">{formatAmount(sum.subtotal)}</span>
      <span className="lines-figure gst-half">{formatAmount(sum.cgst)}</span>
      <span className="lines-figure gst-half">{formatAmount(sum.sgst)}</span>
      <span className="lines-figure gst-tax">
        <b>{formatAmount(sum.gst)}</b>
        <small>on {formatAmount(sum.subtotal)}</small>
      </span>
      <span className="lines-figure gst-bill">{sum.total.toLocaleString("en-IN")}</span>
    </>
  );
}

function BillRow({ row, underCustomer }) {
  const number = <span className="code">{row.invoiceNumber}</span>;
  const date = formatCalendarDate(row.invoiceDate);
  if (underCustomer) return <Cells name={number} note={date} sum={row} />;
  return (
    <Cells
      day={date.slice(0, 2)}
      name={<b>{row.customerName}</b>}
      note={
        <>
          <span className="gst-inline">{number}</span>
          {row.customerGstin ? <span className="code">{row.customerGstin}</span> : "No GSTIN"}
        </>
      }
      number={number}
      sum={row}
    />
  );
}

/** The GST on the sale bills of a month, a quarter or a year, as it goes into the return. */
export default function GstReturns() {
  const toast = useToast();
  const phone = useMediaQuery(PHONE_QUERY);
  const dataVersion = useOutletContext()?.dataVersion ?? 0;
  // How the page was when one of its links was followed, now that Back came here.
  const { state } = useLocation();
  const [before] = useState(state?.list?.also);
  const [fy, setFy] = useState(before?.fy ?? financialYearOf());
  const year = useMemo(() => salesYear(fy), [fy]);
  const [picked, setPicked] = useState(before ? before.picked : () => currentQuarter(year));

  const tax = useRecords(
    useCallback(() => loadReport(fy), [fy]),
    dataVersion,
  );
  // After another year is chosen the old one is still there for a moment.
  const loaded = tax.items?.fy === fy ? tax.items : undefined;

  const period = useMemo(() => picked && new Set(picked.months), [picked]);
  const ofYear = useMemo(() => (loaded ? describeTaxBills(loaded.report, year) : []), [loaded, year]);
  const all = useMemo(
    () => (period ? ofYear.filter((bill) => period.has(bill.month)) : ofYear),
    [ofYear, period],
  );

  const list = useRecordList({
    base: "/gst-returns",
    type: "tax",
    all,
    ready: Boolean(loaded),
    sorts: taxSorts,
    matches: matchesTaxBill,
    also: { fy, picked },
  });

  const pick = (next) => {
    setPicked(next);
    list.goTo(1);
  };
  const chooseYear = (next) => {
    setFy(next);
    pick(currentQuarter(salesYear(next)));
  };
  const showUnpaid = () => {
    list.change({ view: "unpaid" });
    // On a phone the bills start further down than the screen shows.
    if (phone) list.refs.topRef.current.scrollIntoView();
  };

  const exportCsv = () => {
    const { headers, rows } = buildGstCsv(list.found, formatCalendarDate);
    downloadCsv(gstCsvFilename({ label: periodLabel(year, picked) }), headers, rows);
    toast.success(`Exported ${plural(rows.length, "bill")} to CSV`);
  };

  // The headings add up everything the list found, also what is on another page.
  const byCustomer = list.sort === "customer";
  const groupOf = byCustomer ? customerOf : (bill) => bill.month;
  const groups = groupBills(list.found, groupOf);
  // One month has its name and its figures above the list already.
  const grouped = byCustomer || picked?.months.length !== 1;
  const narrowed = Boolean(list.filters.view || list.filters.search.trim());

  const renderHeading = (row, above) => {
    if (!grouped || (above && groupOf(above) === groupOf(row))) return null;
    const bills = groups.get(groupOf(row));
    return (
      <li className="gst-heading">
        <Cells
          name={byCustomer ? row.customerName : year.months[row.month].title}
          note={byCustomer && (row.customerGstin || "No GSTIN")}
          number={plural(bills.length, "bill")}
          sum={sumBills(bills)}
        />
      </li>
    );
  };

  return (
    <RecordList
      list={list}
      className={`sold gst ${byCustomer ? "by-customer" : ""}`}
      title="GST returns"
      actions={
        <div className="sold-tools">
          <YearSelect fy={fy} years={buildFinancialYearOptions()} onChoose={chooseYear} />
          <button
            type="button"
            className="btn btn-secondary"
            aria-label="Export CSV"
            disabled={list.found.length === 0}
            onClick={exportCsv}
          >
            <Download size={16} aria-hidden="true" />
            {!phone && " Export CSV"}
          </button>
        </div>
      }
      noun="bill"
      searchLabel="Search bills"
      searchHint="Bill, customer or GSTIN"
      views={VIEWS}
      waiting={!tax.error && !loaded}
      error={tax.error}
      onRetry={tax.retry}
      empty={`No sale bills in ${picked ? picked.title : `FY ${year.label}`}.`}
      total={
        loaded ? (
          <TaxPeriod
            year={year}
            ofYear={ofYear}
            bills={all}
            picked={picked}
            period={period}
            onPick={pick}
            onUnpaid={showUnpaid}
          />
        ) : (
          !tax.error && <div className="lines-wait" />
        )
      }
      axis={
        <>
          <div className="lines-axis" aria-hidden="true">
            <span className="gst-first">{byCustomer ? "Customer" : "Date and customer"}</span>
            <span className="gst-number">{!byCustomer && "Bill number"}</span>
            <span className="lines-figure gst-taxable">Taxable</span>
            <span className="lines-figure gst-half">CGST</span>
            <span className="lines-figure gst-half">SGST</span>
            <span className="lines-figure gst-tax">GST</span>
            <span className="lines-figure gst-bill">Bill total</span>
          </div>
          {narrowed && (
            <div className="gst-found" role="status">
              <Cells name={`${plural(list.found.length, "bill")} found`} sum={sumBills(list.found)} />
            </div>
          )}
        </>
      }
      renderHeading={renderHeading}
      renderRow={(row) => <BillRow row={row} underCustomer={byCustomer} />}
      renderPanel={(row, onBack) => (
        <TaxBillPanel key={row.id} row={row} onLeave={list.remember} onBack={onBack} />
      )}
    />
  );
}
