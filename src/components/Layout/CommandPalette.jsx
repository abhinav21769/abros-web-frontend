import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { customersApi, invoicesApi, medicinesApi } from "../../api/client";
import { useTheme } from "../../context/ThemeContext";
import useDetailPanel from "../../hooks/useDetailPanel";
import { billParty, billPath } from "../../utils/dashboardData";
import { formatCurrency } from "../../utils/gstReport";
import { getSellableQuantity } from "../../utils/invoiceStock";
import { Dialog } from "../ui/Sheet";
import { NAV_GROUPS, navTarget } from "./navigation";

const PER_GROUP = 5;
const TYPING_PAUSE_MS = 200;

const ACTIONS = [
  { title: "New sale", words: "invoice bill", to: "/invoices/new", state: { fromList: true } },
  {
    title: "New purchase",
    words: "invoice bill supplier",
    to: "/invoices/new?type=purchase",
    state: { fromList: true },
  },
  { title: "Add medicine", words: "new inventory stock", to: "/inventory/new" },
  { title: "Add customer", words: "new", to: "/customers/new" },
];

const PAGES = NAV_GROUPS.flatMap(({ items }) => items).map((item) => ({
  title: item.label,
  words: "go to open page",
  to: navTarget(item),
}));

// Names that start with the text come first, then words that start with it.
function rank(name, text) {
  const value = String(name || "").toLowerCase();
  if (value.startsWith(text)) return 0;
  return value.includes(` ${text}`) ? 1 : 2;
}

async function searchRecords(text) {
  // The API matches with a pattern, so characters like "(" need escaping.
  const pattern = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const limit = PER_GROUP * 4;
  const [byName, byBatch, customers, bills] = await Promise.all([
    medicinesApi.list({ name: pattern, limit }),
    medicinesApi.list({ batchNumber: pattern, limit: PER_GROUP }),
    customersApi.list({ name: pattern, limit }),
    invoicesApi.list({ search: pattern, limit: PER_GROUP }),
  ]);

  const best = (items) =>
    [...items]
      .sort((a, b) => rank(a.name, text) - rank(b.name, text) || a.name.localeCompare(b.name))
      .slice(0, PER_GROUP);
  const named = best(byName.data.items);
  const medicines = [
    ...named,
    ...byBatch.data.items.filter((m) => !named.some((n) => n._id === m._id)),
  ].slice(0, PER_GROUP);

  return [
    ...medicines.map((m) => ({
      id: m._id,
      group: "Medicines",
      title: m.name,
      note: `${getSellableQuantity(m).toLocaleString("en-IN")} to sell`,
      panel: "medicine",
    })),
    ...best(customers.data.items).map((c) => ({
      id: c._id,
      group: "Customers",
      title: c.name,
      note: c.contact,
      panel: "customer",
    })),
    ...bills.data.items.map((b) => ({
      id: b._id,
      group: "Bills",
      title: b.invoiceNumber,
      note: `${billParty(b)}, ${formatCurrency(b.total)}`,
      to: billPath(b),
      state: { fromList: true },
    })),
  ];
}

function PaletteBody() {
  const navigate = useNavigate();
  const { openPanel, closeTop } = useDetailPanel();
  const { isDark, toggleTheme } = useTheme();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState({ text: "", items: [] });
  const [active, setActive] = useState(0);
  const text = query.trim().toLowerCase();

  useEffect(() => {
    if (!text) return undefined;
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const items = await searchRecords(text);
        if (current) setFound({ text, items });
      } catch (err) {
        if (current) setFound({ text, items: [], error: err.message });
      }
    }, TYPING_PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [text]);

  const searching = Boolean(text) && found.text !== text;
  const list = useMemo(() => {
    const matches = (entry) => !text || `${entry.title} ${entry.words}`.toLowerCase().includes(text);
    const theme = { title: isDark ? "Use light theme" : "Use dark theme", words: "colour mode", run: toggleTheme };
    return [
      ...[...ACTIONS, theme].filter(matches).map((e) => ({ ...e, id: e.title, group: "Actions" })),
      ...PAGES.filter(matches).map((e) => ({ ...e, id: e.title, group: "Pages" })),
      ...(text ? found.items : []),
    ];
  }, [text, found, isDark, toggleTheme]);
  const selected = Math.min(active, list.length - 1);

  const choose = (entry) => {
    // Replacing the search box's own history entry keeps Back tidy.
    if (entry.panel) openPanel(entry.panel, entry.id, { replace: true });
    else if (entry.to) navigate(entry.to, { replace: true, state: entry.state });
    else {
      entry.run();
      closeTop();
    }
  };

  const onKeyDown = (e) => {
    if (list.length === 0) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = (selected + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length;
      setActive(next);
      document.getElementById(`palette-${next}`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && !searching) {
      e.preventDefault();
      choose(list[selected]);
    }
  };

  return (
    <>
      <div className="palette-input">
        <Search size={18} aria-hidden="true" />
        <input
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          placeholder="Medicine, batch, customer, bill or page"
          aria-label="Search or jump to"
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={list.length > 0 ? `palette-${selected}` : undefined}
          autoComplete="off"
          spellCheck="false"
        />
      </div>
      <div id="palette-list" className="palette-list" role="listbox" aria-label="Results">
        {list.map((entry, index) => (
          <div key={`${entry.group}-${entry.id}`} role="presentation">
            {list[index - 1]?.group !== entry.group && <h3>{entry.group}</h3>}
            <div
              id={`palette-${index}`}
              role="option"
              aria-selected={index === selected}
              className={index === selected ? "is-active" : ""}
              onPointerMove={() => setActive(index)}
              onClick={() => choose(entry)}
            >
              <b>{entry.title}</b>
              <span>{entry.note}</span>
            </div>
          </div>
        ))}
        {searching && <p className="palette-note">Searching…</p>}
        {!searching && text && found.error && (
          <p className="palette-note" role="alert">
            {found.error}
          </p>
        )}
        {!searching && text && !found.error && list.length === 0 && (
          <p className="palette-note">Nothing matches “{query.trim()}”.</p>
        )}
      </div>
    </>
  );
}

export default function CommandPalette({ open, onClose }) {
  return (
    <Dialog open={open} onClose={onClose} className="palette" label="Search or jump to">
      <PaletteBody />
    </Dialog>
  );
}
