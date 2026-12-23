const STEPS = { ArrowDown: 1, ArrowUp: -1 };

/**
 * Moves focus between the rows of a list with the arrow, Home and End keys.
 * Returns the index it moved to, or -1 when the key was not for the list.
 */
export function moveBetweenRows(event, list) {
  const rows = [...list.querySelectorAll(".ledger-row")];
  const from = rows.indexOf(document.activeElement);
  const to = { Home: 0, End: rows.length - 1 }[event.key] ?? from + STEPS[event.key];
  if (from < 0 || !rows[to]) return -1;
  event.preventDefault();
  rows[to].focus();
  return to;
}
