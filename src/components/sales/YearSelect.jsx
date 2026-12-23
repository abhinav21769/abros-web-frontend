import { financialYearOf } from "../../utils/dashboardData";
import { salesYear } from "../../utils/salesList";

/** Chooses a financial year. `years` are the ones the report offers, once it is there. */
export default function YearSelect({ fy, years, onChoose }) {
  const offered =
    years ||
    [...new Set([financialYearOf(), fy])].map((value) => ({ value, label: `FY ${salesYear(value).label}` }));
  return (
    <select aria-label="Financial year" value={fy} onChange={(e) => onChoose(Number(e.target.value))}>
      {offered.map(({ value, label }) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </select>
  );
}
