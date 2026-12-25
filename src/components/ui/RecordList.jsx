import { Fragment } from "react";
import { Plus, Search } from "lucide-react";
import { useCanEdit } from "../../context/AuthContext";
import useMediaQuery, { PHONE_QUERY } from "../../hooks/useMediaQuery";
import Pagination from "./Pagination";
import { Dialog } from "./Sheet";

const count = (value) => value.toLocaleString("en-IN");

/**
 * The page `useRecordList` runs: a total, filters, one row per record, and the
 * chosen record beside the list, or over it when there is no room beside.
 *
 * - `noun`: what one record is called, and `nouns` more of them.
 * - `views`: the filters. One with `known: false` cannot be counted yet, and one
 *   with `counted: false` is counted elsewhere on the page.
 * - `tally`: how many records there are, on a page without `views`.
 * - `actions`: what goes beside the title, instead of the button that adds a record.
 * - `total` and `axis` sit above the rows, on the same columns.
 * - `empty`: what to say when there are no records at all.
 * - `renderHeading(row, above)`: an `li` between a row and the one above it, or null.
 * - `question`: a dialog that belongs to the open record, with `onAnswer` to close it.
 */
export default function RecordList({
  list,
  className,
  title,
  actions,
  noun,
  nouns = `${noun}s`,
  searchLabel,
  searchHint,
  views,
  tally,
  waiting,
  error,
  onRetry,
  total,
  axis,
  empty = `No ${nouns} yet.`,
  renderHeading,
  renderRow,
  renderPanel,
  renderForm,
  question,
  onAnswer,
  children,
}) {
  const phone = useMediaQuery(PHONE_QUERY);
  const canEdit = useCanEdit();
  const { refs, nav, form, beside, all, rows, shown, openId, linked, filters } = list;
  const { topRef, rowsRef } = refs;
  const ready = !waiting && !error;

  const failed = error && (
    <div className="ledger-note" role="alert">
      <p className="muted">{error}</p>
      <button type="button" className="btn btn-secondary" onClick={onRetry}>
        Try again
      </button>
    </div>
  );

  const record = (onBack) => {
    if (failed && openId && !beside) return <div className="record">{failed}</div>;
    if (form && (list.gone || (form.id && !shown))) return <p className="record muted">Loading…</p>;
    if (form) return renderForm(form, shown, { key: list.formKey, onGuard: list.onGuard, onClose: nav.close });
    if (shown) return renderPanel(shown, onBack);
    return (
      <div className="record">
        {onBack && (
          <button type="button" className="btn btn-secondary" onClick={onBack}>
            Back to the list
          </button>
        )}
        <p className="muted">
          {!openId || failed
            ? `The ${noun} you choose opens here.`
            : waiting
              ? "Loading…"
              : `This ${noun} is no longer in the list.`}
        </p>
      </div>
    );
  };

  // One row takes the Tab key and the arrows move between them, so the panel is
  // one Tab away from the list. Without a panel beside it every row is a stop.
  const tabStop = (rows.find((row) => row.id === shown?.id) || rows[0])?.id;

  return (
    <div className={`ledger ${className}`}>
      <div className="ledger-main">
        <div className="ledger-head">
          <h1>{title}</h1>
          {actions ||
            (canEdit && (
              <button type="button" className="btn btn-secondary" onClick={list.openNew}>
                <Plus size={16} aria-hidden="true" />{" "}
                {phone ? noun[0].toUpperCase() + noun.slice(1) : `Add ${noun}`}
              </button>
            ))}
        </div>

        {total}

        {/* Where the list starts: the bar itself stays in view, so it cannot tell. */}
        <div ref={topRef} />
        {/* The filters and the dates stay in view together: the bars are read by the dates. */}
        <div className="ledger-top">
          <div className="ledger-bar">
            {views ? (
              <div className="dash-filter" role="group" aria-label="Show">
                {views.map(({ id, label, hint, known = true, counted = true }) => {
                  const size = id ? all.filter((row) => row.is[id]).length : all.length;
                  return (
                    <button
                      key={label}
                      type="button"
                      title={hint}
                      aria-pressed={filters.view === id}
                      disabled={(size === 0 || !known) && filters.view !== id}
                      onClick={() => list.change({ view: id })}
                    >
                      {label} {ready && known && counted && count(size)}
                    </button>
                  );
                })}
              </div>
            ) : (
              // A phone has no room for it, and says it under the list as well.
              <p className={phone ? "sr-only" : "ledger-tally"} role="status">
                {ready && tally}
              </p>
            )}
            <label className="ledger-search">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={filters.search}
                onChange={(e) => list.change({ search: e.target.value })}
                placeholder={phone ? searchLabel : searchHint}
                aria-label={searchLabel}
              />
            </label>
            <select aria-label="Sort by" value={list.sort} onChange={(e) => list.sortBy(e.target.value)}>
              {list.sorts.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          {rows.length > 0 && axis}
        </div>

        {waiting ? (
          <p className="ledger-note muted" role="status">
            Loading {nouns}…
          </p>
        ) : failed ? (
          failed
        ) : rows.length === 0 ? (
          <div className="ledger-note">
            <p className="muted">{all.length === 0 ? empty : `No ${nouns} match.`}</p>
            {all.length > 0 && (
              <button type="button" className="text-btn" onClick={list.showAll}>
                Show all {nouns}
              </button>
            )}
          </div>
        ) : (
          <>
            <ul className="lines-rows" ref={rowsRef} onKeyDown={list.onRowKeys}>
              {rows.map((row, index) => (
                <Fragment key={row.id}>
                  {renderHeading?.(row, rows[index - 1])}
                  <li>
                    <button
                      type="button"
                      className="ledger-row lines-row"
                      aria-current={shown?.id === row.id || undefined}
                      tabIndex={beside && tabStop !== row.id ? -1 : undefined}
                      onClick={() => list.open(row.id)}
                    >
                      {renderRow(row)}
                    </button>
                  </li>
                </Fragment>
              ))}
            </ul>
            <Pagination
              pagination={{ totalItems: list.found.length, totalPages: list.lastPage }}
              page={list.page}
              onPageChange={list.goTo}
              limit={list.limit}
              onLimitChange={list.showPerPage}
              itemLabel={nouns}
            />
          </>
        )}
      </div>

      {beside && (
        <aside className="ledger-side" aria-label={`Chosen ${noun}`}>
          <div>{record()}</div>
        </aside>
      )}

      <Dialog
        open={!beside && Boolean(form || linked)}
        // Escape closes the question before the record under it.
        onClose={() => {
          if (question) onAnswer();
          else if (!form) list.closeTop();
          else list.guard(nav.close);
        }}
        className="sheet-side record-sheet"
        label={noun[0].toUpperCase() + noun.slice(1)}
      >
        {!beside && record(list.closeTop)}
        {question}
      </Dialog>
      {beside && question}

      {children}
    </div>
  );
}
