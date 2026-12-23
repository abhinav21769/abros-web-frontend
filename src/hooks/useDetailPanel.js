import { useCallback, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";

const PARAM = "view";

/**
 * Side panels, the search box and the phone menu live in the address
 * (`?view=customer.<id>`), so the browser's Back button closes them before it
 * leaves the page, and a reload keeps them. `panelDepth` counts panels opened
 * from one another: `closeAll` returns straight to the page underneath, while
 * Back and `closeTop` step through them one at a time.
 */
export default function useDetailPanel() {
  const location = useLocation();
  const navigate = useNavigate();
  const raw = new URLSearchParams(location.search).get(PARAM) || "";
  const depth = location.state?.panelDepth || 0;

  const panel = useMemo(() => {
    const dot = raw.indexOf(".");
    return dot > 0 ? { type: raw.slice(0, dot), id: raw.slice(dot + 1) } : null;
  }, [raw]);

  const openPanel = useCallback(
    (type, id = "open", { replace = false } = {}) => {
      const params = new URLSearchParams(location.search);
      params.set(PARAM, `${type}.${id}`);
      navigate(
        { pathname: location.pathname, search: `?${params}` },
        { replace, state: { ...location.state, panelDepth: replace ? depth : depth + 1 } },
      );
    },
    [navigate, location, depth],
  );

  const closeBy = useCallback(
    (steps) => {
      if (steps > 0) {
        navigate(-steps);
        return;
      }
      // Opened from a pasted link: there is nothing behind it to go back to.
      const params = new URLSearchParams(location.search);
      params.delete(PARAM);
      navigate({ pathname: location.pathname, search: params.toString() }, { replace: true });
    },
    [navigate, location],
  );

  const closeTop = useCallback(() => closeBy(Math.min(depth, 1)), [closeBy, depth]);
  const closeAll = useCallback(() => closeBy(depth), [closeBy, depth]);

  return { panel, openPanel, closeTop, closeAll };
}
