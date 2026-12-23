import { useEffect, useState } from "react";

/**
 * Every record of one kind, loaded at once and again whenever `version` changes.
 * `items` is undefined until they are there. `load` has to be the same function
 * on every render.
 */
export default function useRecords(load, version) {
  const [state, setState] = useState({});
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let current = true;
    load()
      .then((items) => current && setState({ items }))
      .catch((err) => current && setState({ error: err.message }));
    return () => {
      current = false;
    };
  }, [load, version, tries]);

  const reload = () => setTries((n) => n + 1);
  const retry = () => {
    setState({});
    reload();
  };

  return {
    ...state,
    /** Loads again behind the records on screen. */
    reload,
    /** Loads again from nothing, after an error. */
    retry,
    /** Shows a record that was just saved, without loading the others again. */
    put: (record) => {
      // One can be saved before the others are there, or after they failed to load.
      if (!state.items) retry();
      else {
        setState((prev) => ({
          items: [...prev.items.filter((item) => item._id !== record._id), record],
        }));
      }
    },
    drop: (id) => setState((prev) => ({ items: prev.items.filter((item) => item._id !== id) })),
  };
}
