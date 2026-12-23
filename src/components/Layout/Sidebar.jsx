import { Link, useLocation } from "react-router-dom";
import { LogOut, Moon, PanelLeft, Sun } from "lucide-react";
import BrandLogo from "../BrandLogo";
import AppVersion from "../AppVersion";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { NAV_GROUPS, findActiveNav, navTarget } from "./navigation";

export function ThemeButton() {
  const { toggleTheme, isDark } = useTheme();
  const label = isDark ? "Use light theme" : "Use dark theme";
  return (
    <button type="button" className="icon-btn" onClick={toggleTheme} aria-label={label} title={label}>
      {isDark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}

export function NavLinks({ folded = false, replace = false }) {
  const active = findActiveNav(useLocation());

  return NAV_GROUPS.map(({ title, items }) => (
    <div className="nav-group" key={title}>
      <h2>{title}</h2>
      {items.map((item) => {
        const Icon = item.icon;
        const current = active?.label === item.label;
        return (
          <Link
            key={item.label}
            to={navTarget(item)}
            className={`nav-item${current ? " is-active" : ""}`}
            aria-current={current ? "page" : undefined}
            aria-label={item.label}
            title={folded ? item.label : undefined}
            replace={replace}
          >
            <Icon size={18} aria-hidden="true" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </div>
  ));
}

export function Account() {
  const { user, logout } = useAuth();
  const name = user?.name || user?.username || "";

  return (
    <div className="nav-account">
      <span className="nav-account-name">{name}</span>
      <button
        type="button"
        className="icon-btn"
        onClick={logout}
        aria-label="Sign out"
        title="Sign out"
      >
        <LogOut size={17} />
      </button>
    </div>
  );
}

export default function Sidebar({ folded, onFold }) {
  const foldLabel = folded ? "Open the menu" : "Fold the menu";

  return (
    <aside className="rail">
      <Link to="/" className="rail-brand" aria-label="Abros Healthcare, Dashboard">
        <BrandLogo size={24} />
        <b>Abros Healthcare</b>
      </Link>
      <nav className="rail-nav" aria-label="Main">
        <NavLinks folded={folded} />
      </nav>
      <div className="rail-foot">
        <Account />
        <div className="rail-tools">
          {onFold && (
            <button
              type="button"
              className="icon-btn"
              onClick={onFold}
              aria-label={foldLabel}
              aria-expanded={!folded}
              title={foldLabel}
            >
              <PanelLeft size={18} />
            </button>
          )}
          <ThemeButton />
        </div>
        <AppVersion />
      </div>
    </aside>
  );
}
