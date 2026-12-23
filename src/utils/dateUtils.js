const IST = "Asia/Kolkata";

// Building a formatter is slow, and long lists read thousands of dates.
const formatters = new Map();

function calendarFormatter(timeZone) {
  if (!formatters.has(timeZone)) {
    formatters.set(
      timeZone,
      new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }),
    );
  }
  return formatters.get(timeZone);
}

export function getCalendarParts(value, timeZone = IST) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  const parts = calendarFormatter(timeZone).formatToParts(date);

  const get = (type) => parts.find((part) => part.type === type)?.value;
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
  };
}

export function getInvoiceMonthNumber(value) {
  const parts = getCalendarParts(value);
  if (!parts) return null;
  return Number(parts.month);
}

export function getTodayDateInputValue() {
  return toDateInputValue(new Date());
}

export function toDateInputValue(value) {
  const parts = getCalendarParts(value);
  if (!parts) return "";
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function formatCalendarDate(value) {
  const parts = getCalendarParts(value);
  if (!parts) return "";

  const date = new Date(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
  );

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function toInvoiceDatePayload(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return undefined;
  const parts = dateStr.split("T")[0].split("-");
  if (parts.length < 3) return undefined;
  const [year, month, day] = parts;
  if (!year || !month || !day) return undefined;
  return `${year}-${month}-${day}`;
}

export function formatDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}
