import { Download } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useLocation, useOutletContext } from "react-router-dom";
import { dashboardApi } from "../api/client";
import BuyerPanel from "../components/sales/BuyerPanel";
import { SalesAxis, SalesBars, SalesTotal } from "../components/sales/SalesYear";
import YearSelect from "../components/sales/YearSelect";
import RecordList from "../components/ui/RecordList";
import { useToast } from "../context/ToastContext";
import useMediaQuery, { PHONE_QUERY } from "../hooks/useMediaQuery";
import useRecordList from "../hooks/useRecordList";
import useRecords from "../hooks/useRecords";
import {
  buyerSorts,
  changeNote,
  comparesYearBefore,
  describeBuyers,
  matchesBuyer,
  reportedBuyer,
} from "../utils/buyerList";
import { downloadCsv } from "../utils/csvExport";
import { buildCustomerSalesCsv } from "../utils/customerSales";
import { financialYearOf } from "../utils/dashboardData";
import { formatCurrency } from "../utils/gstReport";
import { salesYear, shareOf, sumMonths } from "../utils/salesList";

const VIEWS = [
  {
    id: "less",
    label: "Buying less",
    hint: "At least a third less in the last three full months than in the three before",
  },
  {
    id: "stopped",
    label: "Stopped a medicine",
    short: "Stopped",
    hint: "Bought it in three months or more, but not in this one or the last, while they still buy others",
  },
];

async function loadReport(fy) {
  const [report, before] = await Promise.all([
    dashboardApi.customerProductSales({ financialYear: fy }),
    comparesYearBefore(fy) ? dashboardApi.customerProductSales({ financialYear: fy - 1 }) : null,
  ]);
  return { fy, report: report.data, before: before?.data };
}

function BuyerRow({ row, year, period, whole }) {
  const bought = sumMonths(row.months, period);
  const medicines = row.medicines.filter(({ months }) => sumMonths(months, period).units > 0).length;
  const stopped = row.stopped.length > 0 && `${row.stopped.length} stopped`;
  return (
    <>
      <span className="lines-name">
        <b>{row.name}</b>
        <small>
          {stopped && <em>{stopped}, </em>}
          {row.deleted ? "Deleted" : row.address}
        </small>
      </span>
      <SalesBars row={row} year={year} period={period} />
      <span className="lines-figure lines-roomy">
        <b>{medicines || ""}</b>
        {stopped && <small className="is-warning">{stopped}</small>}
      </span>
      <span className="lines-figure lines-wide muted">
        {bought.units > 0 && shareOf(bought.value, whole)}
      </span>
      <span className="lines-figure">
        {bought.units > 0 ? <b>{formatCurrency(bought.value)}</b> : <small>Nothing</small>}
        {!period && row.change != null && (
          <small className={row.is.less ? "is-warning" : undefined}>{changeNote(row.change)}</small>
        )}
      </span>
    </>
  );
}

/** Every customer, what they bought in each month of a financial year, and the chosen one. */
export default function CustomerProductSales() {
  const toast = useToast();
  const phone = useMediaQuery(PHONE_QUERY);
  const dataVersion = useOutletContext()?.dataVersion ?? 0;
  // How the page was when one of its links was followed, now that Back came here.
  const { state } = useLocation();
  const [before] = useState(state?.list?.also);
  const [fy, setFy] = useState(before?.fy ?? financialYearOf());
  const [picked, setPicked] = useState(before?.picked ?? null);

  const sales = useRecords(
    useCallback(() => loadReport(fy), [fy]),
    dataVersion,
  );
  // After another year is chosen the old one is still there for a moment.
  const loaded = sales.items?.fy === fy ? sales.items : undefined;

  const year = useMemo(() => salesYear(fy), [fy]);
  const period = useMemo(() => picked && new Set(picked.months), [picked]);
  const all = useMemo(() => (loaded ? describeBuyers(loaded) : []), [loaded]);
  const sumOf = (within) => all.reduce((sum, row) => sum + sumMonths(row.months, within).value, 0);
  const whole = sumOf();
  const wholePeriod = period ? sumOf(period) : whole;

  const list = useRecordList({
    base: "/customer-product-sales",
    type: "buyer",
    all,
    ready: Boolean(loaded),
    sorts: useMemo(() => buyerSorts(period, year.isNow), [period, year]),
    matches: matchesBuyer,
    also: { fy, picked },
  });

  const chooseYear = (next) => {
    setFy(next);
    setPicked(null);
    list.change({ view: "" });
    // Who fell is only known of the current year.
    if (list.sort === "fell") list.sortBy("most");
  };

  const reported = list.found.map(reportedBuyer).filter(Boolean);
  const exportCsv = () => {
    const { headers, rows } = buildCustomerSalesCsv(reported);
    const label = `FY ${year.label}`;
    downloadCsv(`Customer_Product_Monthly_Sales_${label.replace(/\s+/g, "_")}.csv`, headers, rows);
    toast.success(`Exported customer sales for ${label} to CSV`);
  };

  return (
    <RecordList
      list={list}
      className="sold buyers"
      title="Customer sales"
      actions={
        <div className="sold-tools">
          <YearSelect fy={fy} years={loaded?.report.availableFinancialYears} onChoose={chooseYear} />
          <button
            type="button"
            className="btn btn-secondary"
            aria-label="Export CSV"
            disabled={reported.length === 0}
            onClick={exportCsv}
          >
            <Download size={16} aria-hidden="true" />
            {!phone && " Export CSV"}
          </button>
        </div>
      }
      noun="customer"
      searchLabel="Search sales"
      searchHint="Customer or medicine"
      views={[
        { id: "", label: "All" },
        ...(year.isNow
          ? VIEWS.map(({ short, ...view }) => (phone && short ? { ...view, label: short } : view))
          : []),
      ]}
      waiting={!sales.error && !loaded}
      error={sales.error}
      onRetry={sales.retry}
      total={
        all.length > 0 ? (
          <SalesTotal
            rows={list.found}
            label="Sales to these customers"
            noun="customer"
            year={year}
            picked={picked}
            period={period}
            onPick={setPicked}
          />
        ) : (
          !loaded && !sales.error && <div className="lines-wait" />
        )
      }
      axis={
        <SalesAxis year={year} picked={picked} period={period} name="Customer" sum="Bought">
          <span className="lines-figure lines-roomy">Medicines</span>
          <span className="lines-figure lines-wide">Share</span>
        </SalesAxis>
      }
      renderRow={(row) => <BuyerRow row={row} year={year} period={period} whole={wholePeriod} />}
      renderPanel={(row, onBack) => (
        <BuyerPanel
          key={row.id}
          row={row}
          year={year}
          period={period}
          whole={whole}
          onLeave={list.remember}
          onBack={onBack}
        />
      )}
    />
  );
}
