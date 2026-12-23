// Shared date helpers: expiry countdowns and compact dates for list rows.

import { getCalendarParts } from "./dateUtils";

const DAY_MS = 24 * 60 * 60 * 1000;

function istDayNumber(value) {
  const parts = getCalendarParts(value);
  if (!parts) return null;
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) / DAY_MS;
}

// Whole IST calendar days from `now` until `date`: positive = in the future, 0 = today, negative = past.
export function daysUntil(date, now = new Date()) {
  const target = istDayNumber(date);
  const today = istDayNumber(now);
  if (target == null || today == null) return null;
  return target - today;
}

// "03 Nov" for the current IST year, "03 Nov 2025" otherwise: keeps recent-activity rows compact.
export function formatRecentDate(value, now = new Date()) {
  const parts = getCalendarParts(value);
  if (!parts) return "—";
  const date = new Date(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
  const sameYear = parts.year === getCalendarParts(now).year;
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}
