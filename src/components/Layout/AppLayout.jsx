import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, Navigate, Outlet, useLocation } from "react-router-dom";
import { Ellipsis, LayoutDashboard, Package, Plus, ReceiptText, Search } from "lucide-react";
import Sidebar, { Account, NavLinks, ThemeButton } from "./Sidebar";
import CommandPalette from "./CommandPalette";
import { findActiveNav, isEditForm, isInvoiceForm } from "./navigation";
import AppVersion from "../AppVersion";
import BrandLogo from "../BrandLogo";
import DetailPanel from "../DetailPanel";
import Sheet from "../ui/Sheet";
import { useCanEdit } from "../../context/AuthContext";
import useDetailPanel from "../../hooks/useDetailPanel";
import useMediaQuery, { PHONE_QUERY } from "../../hooks/useMediaQuery";

const MENU_KEY = "abros_menu";
const SHORTCUT = /mac|iphone|ipad/i.test(navigator.platform || "") ? "⌘ K" : "Ctrl K";

// Closing the bill then returns to the page it was started from.
const FROM_HERE = { fromList: true };

// Search would open on top of a half-filled form and could navigate away from it.
const isFormOpen = () =>
  Boolean(document.querySelector(".modal-overlay, .mobile-page, .bill-page"));

function PhoneTabs({ canEdit, onMore }) {
  const active = findActiveNav(useLocation())?.label;
  const tab = (label, to, Icon, name) => (
    <Link to={to} className={active === label ? "is-active" : ""} aria-current={active === label ? "page" : undefined}>
      <Icon size={21} aria-hidden="true" />
      {name}
    </Link>
  );

  return (
    <nav className="phone-tabs" aria-label="Main">
      {tab("Dashboard", "/", LayoutDashboard, "Home")}
      {tab("Invoices", "/invoices", ReceiptText, "Bills")}
      {canEdit && (
        <Link to="/invoices/new" state={FROM_HERE} className="phone-tab-new">
          <Plus size={22} aria-hidden="true" />
          New sale
        </Link>
      )}
      {tab("Inventory", "/inventory", Package, "Stock")}
      <button type="button" onClick={onMore}>
        <Ellipsis size={21} aria-hidden="true" />
        More
      </button>
    </nav>
  );
}

export default function AppLayout() {
  const location = useLocation();
  const canEdit = useCanEdit();
  const phone = useMediaQuery(PHONE_QUERY);
  const roomy = useMediaQuery("(min-width: 1180px)");
  const [menu, setMenu] = useState(() => localStorage.getItem(MENU_KEY));
  const { panel, openPanel, closeTop } = useDetailPanel();
  const searching = panel?.type === "search";
  // Bumped when a panel changes a bill, so the page underneath reloads its figures.
  const [dataVersion, setDataVersion] = useState(0);

  // Writing a bill takes the whole window: no top bar, and the menu stays folded.
  const billing = isInvoiceForm(location.pathname);
  const folded = !phone && (billing || (menu ? menu === "folded" : !roomy));
  const active = findActiveNav(location);
  const outlet = useMemo(() => ({ dataVersion }), [dataVersion]);
  const onChanged = useCallback(() => setDataVersion((n) => n + 1), []);

  const toggleMenu = () => {
    const next = folded ? "open" : "folded";
    localStorage.setItem(MENU_KEY, next);
    setMenu(next);
  };

  useEffect(() => {
    const onKey = (e) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      if (searching) closeTop();
      else if (!isFormOpen()) openPanel("search");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [searching, openPanel, closeTop]);

  if (!canEdit && isEditForm(location.pathname)) {
    const list = `/${location.pathname.split("/")[1]}`;
    return <Navigate to={{ pathname: list, search: location.search }} replace />;
  }

  return (
    <div className={`shell${folded ? " is-folded" : ""}${billing ? " is-billing" : ""}`}>
      <a className="skip-link" href="#main">
        Skip to the page
      </a>
      {!phone && <Sidebar folded={folded} onFold={billing ? undefined : toggleMenu} />}

      <div className="shell-stage">
        {!billing && (
          <header className="shell-top">
            {phone ? (
              <Link to="/" className="shell-brand">
                <BrandLogo size={24} />
                <b>Abros Healthcare</b>
              </Link>
            ) : (
              active && (
                <p className="shell-crumb">
                  {active.group} / <b>{active.label}</b>
                </p>
              )
            )}
            <button
              type="button"
              className="shell-search"
              onClick={() => openPanel("search")}
              aria-label="Search or jump to"
            >
              <Search size={17} aria-hidden="true" />
              <span>Search or jump to</span>
              <kbd>{SHORTCUT}</kbd>
            </button>
            {phone ? (
              <ThemeButton />
            ) : (
              // The bills page has its own button for this.
              canEdit &&
              active?.path !== "/invoices" && (
                <Link to="/invoices/new" state={FROM_HERE} className="btn btn-primary">
                  <Plus size={16} aria-hidden="true" /> New sale
                </Link>
              )
            )}
          </header>
        )}
        <main id="main" className="shell-main">
          <Outlet context={outlet} />
        </main>
      </div>

      {phone && !billing && <PhoneTabs canEdit={canEdit} onMore={() => openPanel("menu")} />}

      <Sheet open={phone && panel?.type === "menu"} onClose={closeTop} title="Menu" className="sheet-menu">
        <nav aria-label="All pages">
          <NavLinks replace />
        </nav>
        <Account />
        <AppVersion />
      </Sheet>
      <CommandPalette open={searching} onClose={closeTop} />
      <DetailPanel onChanged={onChanged} />
    </div>
  );
}
