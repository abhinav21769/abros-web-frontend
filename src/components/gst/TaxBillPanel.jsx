import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { invoicesApi } from "../../api/client";
import { billPath } from "../../utils/dashboardData";
import { formatCalendarDate } from "../../utils/dateUtils";
import { formatAmount, formatCurrencyExact } from "../../utils/gstReport";
import { roundOffOf, taxByRate } from "../../utils/taxReturn";

// The arrow keys can run through many bills. Only the one they stop at is loaded.
const PAUSE = 150;

/** The tax of one bill, medicine by medicine. The report has only its totals. */
export default function TaxBillPanel({ row, onLeave, onBack }) {
  const [loaded, setLoaded] = useState(null);

  useEffect(() => {
    let current = true;
    const timer = setTimeout(
      () =>
        invoicesApi
          .get(row.id)
          .then(({ data }) => current && setLoaded({ rates: taxByRate(data.items) }))
          .catch((err) => current && setLoaded({ error: err.message })),
      PAUSE,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [row.id]);

  const pairs = [
    ["Taxable value", formatCurrencyExact(row.subtotal)],
    ["CGST", formatCurrencyExact(row.cgst)],
    ["SGST", formatCurrencyExact(row.sgst)],
    ["Round off", formatCurrencyExact(roundOffOf(row))],
    ["Bill total", formatCurrencyExact(row.total)],
    ["Payment", row.is.unpaid ? "Not paid yet" : "Paid"],
  ];

  return (
    <article className="record gst-panel" aria-label={`Bill ${row.invoiceNumber}`}>
      <header>
        {onBack && (
          <button type="button" className="icon-btn" onClick={onBack} aria-label="Back to the list">
            <ArrowLeft size={20} />
          </button>
        )}
        <div>
          <p className="muted">
            {row.invoiceNumber}, {formatCalendarDate(row.invoiceDate)}
          </p>
          <h2>{row.customerName}</h2>
          {row.customerGstin ? (
            <p className="code">{row.customerGstin}</p>
          ) : (
            <p className="muted">No GSTIN on this bill</p>
          )}
        </div>
      </header>

      <div className="record-total is-beside">
        <p className="figure">{formatCurrencyExact(row.gst)}</p>
        <p className="muted">GST</p>
      </div>

      <dl className="pairs">
        {pairs.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      {loaded?.rates ? (
        <table className="gst-lines">
          <thead>
            <tr>
              <th scope="col">Medicine</th>
              <th scope="col">Taxable</th>
              <th scope="col">GST</th>
            </tr>
          </thead>
          {loaded.rates.map(({ rate, subtotal, gst, lines }) => (
            <tbody key={rate}>
              <tr>
                <th scope="rowgroup">At {rate}%</th>
                <th>{formatAmount(subtotal)}</th>
                <th>{formatAmount(gst)}</th>
              </tr>
              {lines.map((line, index) => (
                <tr key={index}>
                  <td>
                    {line.name}
                    {line.hsn && <small>HSN {line.hsn}</small>}
                  </td>
                  <td>{formatAmount(line.subtotal)}</td>
                  <td>{formatAmount(line.gst)}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      ) : (
        <p className="gst-lines muted">{loaded?.error || "Loading its medicines…"}</p>
      )}

      <div className="record-actions">
        <Link className="btn btn-secondary" to={billPath({ _id: row.id })} onClick={onLeave}>
          Open this bill
        </Link>
      </div>
    </article>
  );
}
