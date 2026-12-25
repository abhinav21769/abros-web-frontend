import {
  BarChart3,
  Landmark,
  LayoutDashboard,
  Lock,
  Package,
  ReceiptText,
  Settings,
  TrendingUp,
  Truck,
  Users,
} from "lucide-react";

export const NAV_GROUPS = [
  {
    title: "Workspace",
    items: [
      { label: "Dashboard", path: "/", icon: LayoutDashboard },
      { label: "Invoices", path: "/invoices", icon: ReceiptText, type: "sale" },
      { label: "Purchases", path: "/invoices", icon: Truck, type: "purchase" },
      { label: "Inventory", path: "/inventory", icon: Package },
      { label: "Customers", path: "/customers", icon: Users },
    ],
  },
  {
    title: "Reports",
    items: [
      { label: "Product sales", path: "/product-sales", icon: BarChart3 },
      { label: "Customer sales", path: "/customer-product-sales", icon: TrendingUp },
      { label: "GST returns", path: "/gst-returns", icon: Landmark },
    ],
  },
  {
    title: "Private",
    items: [
      { label: "Customer services", path: "/customer-services", icon: Lock },
      { label: "Settings", path: "/settings", icon: Settings },
    ],
  },
];

// Routed, but deliberately left out of the menu.
const UNLISTED = [{ title: "Reports", items: [{ label: "Stock ledger", path: "/ledger" }] }];

export const navTarget = (item) =>
  item.type === "purchase" ? `${item.path}?type=purchase` : item.path;

/** Whether an address is the page a bill is written on, which fills the window. */
export const isInvoiceForm = (pathname) => /^\/invoices\/(new|[^/]+\/edit)(\/|$)/.test(pathname);

/** Whether an address is a form that adds or changes a record. */
export const isEditForm = (pathname) => /^\/[^/]+\/(.+\/)?(new|edit)(\/|$)/.test(pathname);

function isActive(item, { pathname, search }) {
  if (item.path === "/") return pathname === "/";
  if (pathname !== item.path && !pathname.startsWith(`${item.path}/`)) return false;
  if (!item.type) return true;
  const type = new URLSearchParams(search).get("type") === "purchase" ? "purchase" : "sale";
  return item.type === type;
}

/** The menu entry the current address belongs to, with its group's title. */
export function findActiveNav(location) {
  for (const { title, items } of [...NAV_GROUPS, ...UNLISTED]) {
    const item = items.find((entry) => isActive(entry, location));
    if (item) return { ...item, group: title };
  }
  return null;
}
