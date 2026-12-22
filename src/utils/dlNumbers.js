// The API keeps a customer's drug licences in one string, "A, B".
// Twin of the backend's utils/dlNumbers.js.
export function parseDlNumbers(value) {
  return [
    ...new Set(
      String(value ?? "")
        .split(/[,\n]/)
        .map((part) => part.trim().toUpperCase())
        .filter(Boolean),
    ),
  ];
}

export function formatDlNumbers(value) {
  return parseDlNumbers(value).join(", ");
}
