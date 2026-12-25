import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import AppLayout from "../../components/Layout/AppLayout";
import Customers from "../../pages/Customers";
import Inventory from "../../pages/Inventory";
import Invoices from "../../pages/Invoices";
import { AuthProvider } from "../../context/AuthContext";
import { ThemeProvider } from "../../context/ThemeContext";
import { ToastProvider } from "../../context/ToastContext";
import { authApi, customersApi, invoicesApi, ledgerApi, medicinesApi, setAuthToken, systemApi } from "../../api/client";

vi.mock("../../api/client", async (original) => ({
  ...(await original()),
  authApi: { me: vi.fn() },
  customersApi: { listAll: vi.fn() },
  medicinesApi: { listAll: vi.fn() },
  invoicesApi: { listAll: vi.fn(), list: vi.fn(), get: vi.fn() },
  ledgerApi: { list: vi.fn() },
  systemApi: { version: vi.fn() },
}));

const bill = {
  _id: "b1", invoiceNumber: "AH-2026-01", invoiceType: "sale", status: "pending", paymentType: "credit", total: 210,
  customer: { _id: "c1", name: "City Pharmacy" }, invoiceDate: new Date().toISOString(), createdAt: new Date().toISOString(),
  items: [{ medicine: "m1", medicineName: "Paracetamol", quantity: 2, rate: 100, gstRate: 5, amount: 200 }],
};
const medicine = {
  _id: "m1", name: "Paracetamol", packagingType: "10x10", quantity: 5,
  batches: [{ batchNumber: "B1", quantity: 5, mrp: 10, rate: 5, ptr: 6, expiryDate: new Date(Date.now() + 4e10).toISOString() }],
};

let address;
function Probe() {
  const { pathname, search } = useLocation();
  address = pathname + search;
  return null;
}

const CHANGES = /new sale|new purchase|add |edit|delete|mark paid/i;
const controls = () =>
  [...screen.queryAllByRole("button"), ...screen.queryAllByRole("link")]
    .map((el) => el.getAttribute("aria-label") || el.textContent)
    .filter((name) => CHANGES.test(name));

const open = async (path, role) => {
  authApi.me.mockResolvedValue({ data: { user: { id: "u", name: "Ravi", role } } });
  setAuthToken("token");
  render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <Probe />
            <Routes>
              <Route element={<AppLayout />}>
                <Route path="invoices/*" element={<Invoices />} />
                <Route path="customers/*" element={<Customers />} />
                <Route path="inventory/*" element={<Inventory />} />
              </Route>
            </Routes>
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
  await screen.findByText("Ravi");
};

beforeEach(() => {
  // Wide enough for the chosen record beside the list.
  window.matchMedia.mockImplementation((query) => ({
    matches: query.includes("min-width"), addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }));
  customersApi.listAll.mockResolvedValue([{ _id: "c1", name: "City Pharmacy", address: "Delhi", contact: "9800000000" }]);
  medicinesApi.listAll.mockResolvedValue([medicine]);
  invoicesApi.listAll.mockResolvedValue([bill]);
  invoicesApi.list.mockResolvedValue({ data: { items: [bill], pagination: { totalItems: 1, totalPages: 1 } } });
  ledgerApi.list.mockResolvedValue({ data: { items: [] } });
  systemApi.version.mockResolvedValue({ data: {} });
});

describe.each([
  ["/invoices", "Bill AH-2026-01"],
  ["/customers", "City Pharmacy"],
  ["/inventory", "Paracetamol"],
])("%s", (path, record) => {
  it("shows a viewer the record and nothing that changes it", async () => {
    await open(path, "viewer");
    expect(await screen.findByRole("article", { name: record })).toBeInTheDocument();
    await waitFor(() => expect(controls()).toEqual([]));
  });

  // Without this the test above would also pass on a page that shows no controls at all.
  it("shows an admin the controls", async () => {
    await open(path, "admin");
    expect(await screen.findByRole("article", { name: record })).toBeInTheDocument();
    expect(controls().length).toBeGreaterThan(2);
  });
});

it.each([
  ["/invoices/new?type=purchase", "/invoices?type=purchase"],
  ["/invoices/b1/edit", "/invoices"],
  ["/customers/new", "/customers"],
  ["/inventory/m1/batches/0/edit", "/inventory"],
])("sends a viewer from the form %s to its list", async (from, to) => {
  await open(from, "viewer");
  await waitFor(() => expect(address).toBe(to));
});
