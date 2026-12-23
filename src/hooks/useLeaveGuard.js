import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

// Back and Forward reach the window's listeners in the order they were added, so
// this one is added when the app loads, ahead of the router's. It is the only way
// to stop the router from acting on a step that is about to be undone.
let onPopState = null;
window.addEventListener("popstate", (e) => onPopState?.(e));

/**
 * Asks before unsaved work is left behind, however the user leaves: the Back
 * button, a link in the menu, or closing the tab.
 *
 * `stays(pathname)` says which addresses still belong to the work, so a dialog
 * with its own address on top of it does not trigger the question.
 *
 * Returns `{ asking, leave, stay, guard, release }`. While `asking`, show the
 * question and answer it with `leave()` or `stay()`. `guard(action)` puts the same
 * question in front of an action of the page's own, and `release()` lets the next
 * navigation through once the work is saved.
 */
export default function useLeaveGuard(dirty, stays) {
  const navigate = useNavigate();
  const location = useLocation();
  const [pending, setPending] = useState(null);
  const armed = useRef(dirty);
  // Going back takes a moment, and the page may be drawn again before it happens.
  const released = useRef(false);
  const entry = useRef(0);
  const staysRef = useRef(stays);

  useEffect(() => {
    armed.current = dirty && !released.current;
    staysRef.current = stays;
  });

  // The router numbers its history entries, which tells Back from Forward.
  useEffect(() => {
    entry.current = window.history.state?.idx ?? 0;
  }, [location]);

  useEffect(() => {
    let undoing = false;

    // The address has already changed by now. Put it back, unseen by the router.
    const onPop = (e) => {
      if (undoing) {
        undoing = false;
        e.stopImmediatePropagation();
        return;
      }
      if (!armed.current || staysRef.current(window.location.pathname)) return;
      const steps = (e.state?.idx ?? entry.current - 1) - entry.current;
      if (steps === 0) return;
      e.stopImmediatePropagation();
      undoing = true;
      window.history.go(-steps);
      setPending(() => () => window.history.go(steps));
    };

    const onClick = (e) => {
      if (!armed.current || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target.closest?.("a[href]");
      if (!link || link.target || link.origin !== window.location.origin) return;
      if (staysRef.current(link.pathname)) return;
      e.preventDefault();
      e.stopPropagation();
      const to = link.pathname + link.search;
      setPending(() => () => navigate(to));
    };

    const onUnload = (e) => {
      if (armed.current) e.preventDefault();
    };

    onPopState = onPop;
    document.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      onPopState = null;
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [navigate]);

  const release = useCallback(() => {
    released.current = true;
    armed.current = false;
  }, []);

  const guard = useCallback((action) => {
    if (armed.current) setPending(() => action);
    else action();
  }, []);

  const stay = useCallback(() => setPending(null), []);

  const leave = useCallback(() => {
    release();
    setPending(null);
    pending?.();
  }, [pending, release]);

  return { asking: Boolean(pending), leave, stay, guard, release };
}
