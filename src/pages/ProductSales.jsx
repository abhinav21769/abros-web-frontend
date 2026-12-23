import { Download } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useLocation, useOutletContext } from "react-router-dom";
import { dashboardApi, medicinesApi } from "../api/client";
import SalesPanel from "../components/sales/SalesPanel";
import { SalesAxis, SalesBars, SalesTotal } from "../components/sales/SalesYear";
import RecordList from "../components/ui/RecordList";
import { Dialog } from "../components/ui/Sheet";
import { useToast } from "../context/ToastContext";
import useMediaQuery, { PHONE_QUERY } from "../hooks/useMediaQuery";
import useRecordList from "../hooks/useRecordList";
import useRecords from "../hooks/useRecords";
import { plural } from "../utils/billList";
import { downloadCsv } from "../utils/csvExport";
import { financialYearOf } from "../utils/dashboardData";
import { formatCurrency } from "../utils/gstReport";
import { buildProductSalesCsv, exportColumns } from "../utils/productSales";
import {
  describeSales,
  LOW_DAYS,
  matchesSales,
  needsYearBefore,
  salesSorts,
  salesYear,
  stockNote,
  sumMonths,
} from "../utils/salesList";

const MEASURES = [
  { id: "value", label: "Value" },
  { id: "units", label: "Units" },
];
const VIEWS = [
  { id: "low", label: "Running out", hint: `Gone within ${LOW_DAYS} days, as it sells now` },
  { id: "quiet", label: "Not selling", hint: "In stock, but no sale this month or last" },
];

const loadMedicines = () => medicinesApi.listAll();

async function loadReport(fy) {
  const [report, before] = await Promise.all([
    dashboardApi.productSales({ financialYear: fy }),
    needsYearBefore(fy) ? dashboardApi.productSales({ financialYear: fy - 1 }) : null,
  ]);
  return { fy, report: report.data, before: before?.data };
}

function SalesRow({ row, year, measure, period }) {
  const sold = sumMonths(row.months, period);
  const note = stockNote(row);
  const warns = row.is.low || row.is.quiet;
  return (
    <>
      <span className="lines-name">
        <b>{row.name}</b>
        <small>
          {row.medicine?.packagingType}
          {warns && <em>, {note}</em>}
        </small>
      </span>
      <SalesBars row={row} year={year} measure={measure} period={period} />
      {year.isNow && (
        <span className="lines-figure lines-roomy">
          {row.inStock != null && <b>{row.inStock.toLocaleString("en-IN")}</b>}
          <small className={warns ? "is-warning" : undefined}>{note}</small>
        </span>
      )}
      <span className="lines-figure lines-wide muted">{row.customers.length || ""}</span>
      <span className="lines-figure">
        {sold.units === 0 ? (
          <small>None sold</small>
        ) : measure === "value" ? (
          <>
            <b>{formatCurrency(sold.value)}</b>
            <small>{plural(sold.units, "unit")}</small>
          </>
        ) : (
          <>
            <b>{sold.units.toLocaleString("en-IN")}</b>
            <small>{formatCurrency(sold.value)}</small>
          </>
        )}
      </span>
    </>
  );
}

/** Every medicine, what it sold in each month of a financial year, and the chosen one. */
export default function ProductSales() {
  const toast = useToast();
  const phone = useMediaQuery(PHONE_QUERY);
  const dataVersion = useOutletContext()?.dataVersion ?? 0;
  // How the page was when one of its links was followed, now that Back came here.
  const { state } = useLocation();
  const [before] = useState(state?.list?.also);
  const [fy, setFy] = useState(before?.fy ?? financialYearOf());
  const [measure, setMeasure] = useState(before?.measure ?? "value");
  const [picked, setPicked] = useState(before?.picked ?? null);
  const [exporting, setExporting] = useState(false);

  const sales = useRecords(
    useCallback(() => loadReport(fy), [fy]),
    dataVersion,
  );
  const stock = useRecords(loadMedicines, dataVersion);
  // After another year is chosen the old one is still there for a moment.
  const loaded = sales.items?.fy === fy ? sales.items : undefined;

  const year = useMemo(() => salesYear(fy), [fy]);
  const period = useMemo(() => picked && new Set(picked.months), [picked]);
  const all = useMemo(
    () => (loaded ? describeSales({ ...loaded, medicines: stock.items }) : []),
    [loaded, stock.items],
  );
  const whole = all.reduce((sum, row) => sum + row.total.value, 0);

  const list = useRecordList({
    base: "/product-sales",
    type: "sold",
    all,
    ready: Boolean(loaded),
    sorts: useMemo(() => salesSorts(measure, period), [measure, period]),
    matches: matchesSales,
    also: { fy, measure, picked },
  });

  // Only the panel names the customers, so on a phone they wait for the first one.
  const [named, setNamed] = useState(false);
  if (!named && (list.beside || list.linked)) setNamed(true);
  const buyers = useRecords(
    useCallback(
      async () =>
        named && {
          fy,
          customers: (await dashboardApi.customerProductSales({ financialYear: fy })).data.customers,
        },
      [named, fy],
    ),
    dataVersion,
  );
  const customers = {
    ...buyers,
    items: buyers.items?.fy === fy ? buyers.items.customers : undefined,
  };

  const years = loaded?.report.availableFinancialYears || [
    ...new Set([financialYearOf(), fy]),
  ].map((value) => ({ value, label: `FY ${salesYear(value).label}` }));

  const chooseYear = (next) => {
    setFy(next);
    setPicked(null);
    list.change({ view: "" });
  };

  const exportCsv = (breakdown) => {
    setExporting(false);
    const { headers, rows } = buildProductSalesCsv(
      list.found.map((row) => row.product || { medicineName: row.name }),
      breakdown,
      exportColumns(breakdown, picked?.months),
    );
    const label = `FY ${year.label}`;
    const kind = breakdown === "monthly" ? "Monthly" : "Quarterly";
    downloadCsv(`${kind}_Product_Sales_${label.replace(/\s+/g, "_")}.csv`, headers, rows);
    toast.success(`Exported ${kind.toLowerCase()} sales report for ${label} to CSV`);
  };

  const measures = (
    <div className="dash-filter sold-measure" role="group" aria-label="Show sales in">
      {MEASURES.map(({ id, label }) => (
        <button key={id} type="button" aria-pressed={measure === id} onClick={() => setMeasure(id)}>
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <RecordList
      list={list}
      className={`sold ${year.isNow ? "" : "is-past"}`}
      title="Product sales"
      actions={
        <div className="sold-tools">
          {!phone && measures}
          <select
            aria-label="Financial year"
            value={fy}
            onChange={(e) => chooseYear(Number(e.target.value))}
          >
            {years.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-secondary"
            aria-label="Export CSV"
            disabled={list.found.length === 0}
            // One month has no quarters to choose.
            onClick={() => (picked?.months.length === 1 ? exportCsv("monthly") : setExporting(true))}
          >
            <Download size={16} aria-hidden="true" />
            {!phone && " Export CSV"}
          </button>
        </div>
      }
      noun="medicine"
      searchLabel="Search sales"
      searchHint="Medicine or customer"
      views={[
        { id: "", label: "All" },
        ...(year.isNow ? VIEWS.map((view) => ({ ...view, known: Boolean(stock.items) })) : []),
      ]}
      waiting={!sales.error && !loaded}
      error={sales.error}
      onRetry={sales.retry}
      total={
        all.length > 0 ? (
          <SalesTotal
            rows={list.found}
            year={year}
            measure={measure}
            picked={picked}
            period={period}
            onPick={setPicked}
            beside={phone && measures}
          />
        ) : (
          !loaded && !sales.error && <div className="lines-wait" />
        )
      }
      axis={<SalesAxis year={year} picked={picked} period={period} />}
      renderRow={(row) => <SalesRow row={row} year={year} measure={measure} period={period} />}
      renderPanel={(row, onBack) => (
        <SalesPanel
          key={row.id}
          row={row}
          year={year}
          period={period}
          whole={whole}
          stock={stock}
          customers={customers}
          onLeave={list.remember}
          onBack={onBack}
        />
      )}
    >
      <Dialog
        open={exporting}
        onClose={() => setExporting(false)}
        className="ask sold-export"
        label="Export CSV"
      >
        <h2>Export {plural(list.found.length, "medicine")}</h2>
        <p>
          The units and value each one sold in {picked ? picked.title : year.label}, with a column for
          every month or every quarter.
        </p>
        <div className="ask-actions">
          <button type="button" className="text-btn" onClick={() => setExporting(false)}>
            Cancel
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => exportCsv("monthly")}>
            By month
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => exportCsv("quarterly")}
            data-autofocus
          >
            By quarter
          </button>
        </div>
      </Dialog>
    </RecordList>
  );
}
