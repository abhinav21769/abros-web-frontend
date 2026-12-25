import { Link, Navigate, useLocation } from "react-router-dom";
import History from "../components/settings/History";
import PasswordForm from "../components/settings/PasswordForm";
import People from "../components/settings/People";
import { useCanEdit } from "../context/AuthContext";

const TABS = [
  { path: "/settings", label: "Password", Page: PasswordForm },
  { path: "/settings/people", label: "People", Page: People, adminOnly: true },
  { path: "/settings/history", label: "History", Page: History, adminOnly: true },
];

export default function Settings() {
  const { pathname } = useLocation();
  const isAdmin = useCanEdit();
  const tabs = TABS.filter(({ adminOnly }) => isAdmin || !adminOnly);
  const current = tabs.find(({ path }) => path === pathname.replace(/\/$/, ""));
  if (!current) return <Navigate to="/settings" replace />;

  const { Page } = current;
  return (
    <div className="settings">
      <div className="ledger-head">
        <h1>Settings</h1>
      </div>
      {tabs.length > 1 && (
        <nav className="settings-tabs" aria-label="Settings">
          {tabs.map(({ path, label }) => (
            <Link key={path} to={path} aria-current={path === current.path ? "page" : undefined}>
              {label}
            </Link>
          ))}
        </nav>
      )}
      <Page />
    </div>
  );
}
