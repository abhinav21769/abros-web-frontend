import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useToast } from "../context/ToastContext";
import { moveBetweenRows } from "../utils/rowKeys";
import useDetailPanel from "./useDetailPanel";
import useFormRoute from "./useFormRoute";
import useMediaQuery from "./useMediaQuery";

const NO_FILTERS = { view: "", search: "" };
const noForms = () => null;

/**
 * A page of records that are all loaded: which of them the list shows, which one
 * is chosen and which form is open. Filtering, sorting and paging never have to
 * ask the server. `components/ui/RecordList` draws it.
 *
 * - `all`: one row per record, with an `id` and the views it belongs to in `is`.
 * - `type`: what the chosen record is called in the address.
 * - `matches(row, search)`: whether a search finds the row. It can also answer with
 *   the part of the row it finds, and the list and the panel then show only that.
 * - `readForm(segments)`: which form the rest of the address asks for, as an
 *   object with the `id` of its record unless that is a new one.
 * - `whyGone(form, row)`: what to say when that form's address leads nowhere.
 * - `also`: what the page itself wants to find again after `remember`. Back
 *   gives it to the page as `state.list.also` of its location.
 */
export default function useRecordList({
  base,
  type,
  all,
  ready,
  sorts,
  matches,
  readForm = noForms,
  whyGone,
  also,
}) {
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const beside = useMediaQuery("(min-width: 1240px)");
  const { panel, openPanel, closeTop } = useDetailPanel();
  const nav = useFormRoute(base);
  // A form is finished as soon as it is saved. The address follows a moment
  // later, and may by then name something that was just deleted.
  const [finished, setFinished] = useState("");
  if (finished && finished !== nav.key) setFinished("");
  const form = finished && finished === nav.key ? null : readForm(nav.segments);
  // A new form in the place of a new one has the same address, but starts empty.
  const [started, setStarted] = useState(0);

  // How the list was when one of its links was followed, now that Back came here.
  const [before] = useState(location.state?.list);
  const [filters, setFilters] = useState(before?.filters || NO_FILTERS);
  const [sort, setSort] = useState(before?.sort || sorts[0].id);
  const [page, setPage] = useState(before?.page || 1);
  const [limit, setLimit] = useState(before?.limit || 20);
  const [chosen, setChosen] = useState(before?.chosen || "");
  const topRef = useRef(null);
  const rowsRef = useRef(null);
  const guardRef = useRef(null);

  const onGuard = useCallback((ask) => {
    guardRef.current = ask;
  }, []);

  const found = useMemo(() => {
    const { compare } = sorts.find(({ id }) => id === sort);
    return all
      .flatMap((row) => {
        const match = matches(row, filters.search);
        return match === true ? row : match || [];
      })
      .filter((row) => !filters.view || row.is[filters.view])
      .sort(compare);
  }, [all, filters, sort, sorts, matches]);

  const lastPage = Math.max(1, Math.ceil(found.length / limit));
  const shownPage = Math.min(page, lastPage);
  const rows = found.slice((shownPage - 1) * limit, shownPage * limit);

  // Beside the list a record is only a selection. Over it, on a smaller screen,
  // it is in the address, so the Back button closes it. Forms always are.
  const linked = panel?.type === type ? panel.id : "";
  const openId = form ? form.id : linked || (beside && chosen);
  const isOpen = (row) => row.id === openId;
  const shown = openId ? found.find(isOpen) || all.find(isOpen) : beside && !form ? rows[0] : undefined;

  const gone = ready && form?.id ? whyGone(form, shown) : "";
  const { close: closeForm } = nav;
  useEffect(() => {
    if (!gone) return;
    toast.error(gone);
    closeForm();
    // Told once, when the address turns out to lead nowhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gone]);

  // Runs `action`, after asking when a form with unsaved work is in the way.
  const guard = (action) => (guardRef.current ? guardRef.current(action) : action());

  const open = (id) =>
    guard(() => {
      setChosen(id);
      if (form) navigate(base, { replace: true });
      else if (!beside) openPanel(type, id);
      else if (linked) openPanel(type, id, { replace: true });
    });

  const clearChoice = () => {
    // A form that is open stays open, whatever the list shows.
    if (form) return;
    setChosen("");
    if (linked) closeTop();
  };

  const change = (next) => {
    setFilters((prev) => ({ ...prev, ...next }));
    setPage(1);
    clearChoice();
  };

  const goTo = (next) => {
    setPage(next);
    clearChoice();
    if (topRef.current?.getBoundingClientRect().top < 0) topRef.current.scrollIntoView();
  };

  /** Closes the open form. `id`: the record it saved, to show in its place. */
  const finish = (id) => {
    if (id) setChosen(id);
    setFinished(nav.key);
    // Over the list, a new record takes the place of the form it was made in.
    if (id && !form.id && !beside) {
      navigate(
        { pathname: base, search: `?view=${type}.${id}` },
        { replace: true, state: { panelDepth: location.state?.fromList ? 1 : 0 } },
      );
    } else {
      nav.close();
    }
  };

  return {
    refs: { topRef, rowsRef },
    nav,
    guard,
    /** The open form hands over what asks before it is left. */
    onGuard,
    form,
    gone,
    beside,
    all,
    found,
    rows,
    shown,
    openId,
    linked,
    filters,
    change,
    showAll: () => change(NO_FILTERS),
    sort,
    sorts,
    sortBy: (id) => {
      setSort(id);
      goTo(1);
    },
    page: shownPage,
    lastPage,
    limit,
    goTo,
    showPerPage: (next) => {
      setLimit(next);
      goTo(1);
    },
    open,
    /** Tells one form from the next. */
    formKey: `${nav.key} ${started}`,
    openNew: () =>
      guard(() => {
        setStarted((n) => n + 1);
        if (form) nav.replace("new");
        else nav.open("new");
      }),
    closeTop,
    clearChoice,
    finish,
    onRowKeys: (event) => {
      const moved = moveBetweenRows(event, rowsRef.current);
      if (moved >= 0 && beside && !form) open(rows[moved].id);
    },
    /** For links that leave the page: Back then finds the list as it was. */
    remember: () =>
      navigate(
        { pathname: location.pathname, search: location.search },
        {
          replace: true,
          state: {
            ...location.state,
            list: { filters, sort, page: shownPage, limit, chosen: shown?.id, also },
          },
        },
      ),
  };
}
