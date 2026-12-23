import { useCallback, useSyncExternalStore } from "react";

export const PHONE_QUERY = "(max-width: 767px)";

export default function useMediaQuery(query) {
  const subscribe = useCallback(
    (callback) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", callback);
      return () => list.removeEventListener("change", callback);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => Boolean(window.matchMedia(query).matches));
}
