import { useEffect, useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";

/**
 * A field you type into to pick from a list: the top match is highlighted as you
 * type, Enter picks it, and the arrow keys move the highlight. Tab picks it too
 * and carries on to the next field.
 *
 * `options` are `{ value, label, searchText, details }`. `searchText` is what the
 * filter matches on, so a caller that wants a phone number or GSTIN to be
 * searchable puts those in it. `details` are the row's other columns: strings, or
 * `{ text, tone }` to colour one.
 *
 * `text` is shown when `value` is no longer among the options. With
 * `enterMovesOn`, Enter on a filled, closed field is left to the caller.
 */
export default function SearchSelect({
  label,
  options,
  value,
  text = "",
  onSelect,
  placeholder = "",
  noResultsLabel = "No match for",
  hasError = false,
  describedBy,
  enterMovesOn = false,
  className = "",
}) {
  const id = useId();
  const inputRef = useRef(null);
  const listRef = useRef(null);
  // What has been typed; null while the list is closed.
  const [search, setSearch] = useState(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const isOpen = search !== null;

  const selectedLabel = useMemo(
    () => options.find((o) => o.value === value)?.label || text,
    [options, value, text],
  );

  const filtered = useMemo(() => {
    const term = (search || "").toLowerCase().trim();
    if (!term) return options;
    return options.filter((o) => (o.searchText || o.label || "").toLowerCase().includes(term));
  }, [options, search]);

  // A filter that shrinks the list can leave activeIndex past the end, so the
  // highlight is clamped here rather than chased with an effect.
  const activeOption = filtered.length ? Math.min(activeIndex, filtered.length - 1) : -1;

  useEffect(() => {
    if (!isOpen) return;
    listRef.current?.scrollIntoView({ block: "nearest" });
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || activeOption < 0) return;
    listRef.current?.children[activeOption]?.scrollIntoView({ block: "nearest" });
  }, [isOpen, activeOption]);

  const openWith = (typed) => {
    setSearch(typed);
    setActiveIndex(0);
  };

  const pick = (option) => {
    // Drawn at once: a Tab that follows has to find the fields this unlocks.
    flushSync(() => {
      setSearch(null);
      onSelect(option.value);
    });
    // So that typing again replaces the name instead of adding to it.
    inputRef.current?.select();
  };

  const handleKeyDown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!isOpen) {
        openWith("");
        return;
      }
      if (!filtered.length) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActiveIndex((activeOption + step + filtered.length) % filtered.length);
      return;
    }

    if (e.key === "Enter") {
      if (!isOpen && enterMovesOn && selectedLabel) return;
      // Enter picks an option here; it must not reach the line's own handler.
      e.preventDefault();
      e.stopPropagation();
      if (!isOpen) openWith("");
      else if (activeOption >= 0) pick(filtered[activeOption]);
      return;
    }

    if (e.key === "Tab" && !e.shiftKey && isOpen && search.trim() && activeOption >= 0) {
      pick(filtered[activeOption]);
      return;
    }

    if (e.key === "Escape" && isOpen) {
      e.preventDefault();
      e.stopPropagation();
      setSearch(null);
    }
  };

  return (
    <div className={`picker ${className}`.trim()}>
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-label={label}
        aria-expanded={isOpen}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={isOpen && activeOption >= 0 ? `${id}-${activeOption}` : undefined}
        aria-invalid={hasError || undefined}
        aria-describedby={describedBy}
        autoComplete="off"
        spellCheck="false"
        placeholder={selectedLabel || placeholder}
        value={isOpen ? search : selectedLabel}
        title={isOpen ? undefined : selectedLabel || undefined}
        onFocus={(e) => e.target.select()}
        onClick={() => !isOpen && openWith("")}
        onChange={(e) => openWith(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={() => setSearch(null)}
      />

      {isOpen && (
        <ul
          id={`${id}-list`}
          ref={listRef}
          role="listbox"
          aria-label={label}
          // Keeps focus in the field while the mouse is on the list.
          onMouseDown={(e) => e.preventDefault()}
        >
          {filtered.map((option, index) => (
            <li
              key={option.value}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === activeOption}
              className={index === activeOption ? "is-active" : ""}
              onMouseMove={() => setActiveIndex(index)}
              onClick={() => pick(option)}
            >
              <b>{option.label}</b>
              {(option.details || []).map((detail, column) => (
                <span key={column} className={detail?.tone}>
                  {detail?.text ?? detail}
                </span>
              ))}
            </li>
          ))}
          {filtered.length === 0 && (
            <li className="is-empty" role="presentation">
              {noResultsLabel} “{search}”
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
