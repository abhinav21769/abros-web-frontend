import { plural, sumByAge, sumTotals } from "../../utils/billList";
import { formatCurrency } from "../../utils/gstReport";

/** What is still unpaid, by how long it has waited. Each age filters the list. */
export default function UnpaidAges({ unpaid, active, isPurchase, onPick }) {
  return (
    <section className="ages" aria-label="Unpaid bills by age">
      <div className="ages-total">
        <p className="figure">{formatCurrency(sumTotals(unpaid))}</p>
        <p className="muted">
          {isPurchase ? "to pay" : "to collect"} on {plural(unpaid.length, "bill")}
        </p>
      </div>
      <div className="ages-bands">
        {sumByAge(unpaid).map((band) => (
          <button
            key={band.id}
            type="button"
            className={`age is-${band.id}`}
            aria-pressed={active === band.id}
            disabled={band.count === 0}
            onClick={() => onPick(active === band.id ? "" : band.id)}
          >
            <span className="age-plot" aria-hidden="true">
              <i style={{ height: `${band.share * 100}%` }} />
            </span>
            <b>{formatCurrency(band.amount)}</b>
            <small>{band.label}</small>
            <small>{plural(band.count, "bill")}</small>
          </button>
        ))}
      </div>
    </section>
  );
}
