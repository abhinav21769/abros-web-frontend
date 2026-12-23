import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import AppLayout from "../../components/Layout/AppLayout";
import Dashboard from "../../pages/Dashboard";
import { ThemeProvider } from "../../context/ThemeContext";
import { ToastProvider } from "../../context/ToastContext";
import { customersApi, dashboardApi, invoicesApi, medicinesApi } from "../../api/client";

vi.mock("../../api/client", () => ({
  dashboardApi: { stats: vi.fn(), productSales: vi.fn() },
  medicinesApi: { listAll: vi.fn(), list: vi.fn(), get: vi.fn() },
  customersApi: { list: vi.fn(), get: vi.fn() },
  invoicesApi: { listAll: vi.fn(), list: vi.fn(), update: vi.fn() },
  gstApi: { quarterlySummary: vi.fn() },
  systemApi: { version: vi.fn(() => Promise.resolve({ data: {} })) },
}));

vi.mock("../../context/AuthContext", () => ({
  useAuth: () => ({ user: { name: "Sample User" }, logout: vi.fn() }),
}));

const customer = { _id: "c1", name: "City Care Medicos", contact: "9800000010" };
const bill = {
  _id: "b1",
  invoiceNumber: "AH-2026-001",
  invoiceType: "sale",
  customer,
  total: 13114,
  status: "pending",
  invoiceDate: "2026-04-12T00:00:00+05:30",
};
const page = (items) => ({ data: { items } });

let unpaid;

beforeEach(() => {
  // jsdom has no native dialogs.
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
  };

  unpaid = [bill];
  dashboardApi.stats.mockResolvedValue({
    data: { invoices: { sales: { stats: { totalRevenue: "1000.00", pendingAmount: "13114.00" } } } },
  });
  dashboardApi.productSales.mockResolvedValue({
    data: { monthlyGrandTotals: [{ monthNumber: 4, revenue: 12490 }] },
  });
  medicinesApi.listAll.mockResolvedValue([
    {
      _id: "m1",
      name: "Diclofenac Gel",
      manufacturer: "Sample Labs",
      batches: [{ _id: "x", batchNumber: "D1", expiryDate: "2099-01-01", quantity: 0, rate: 5 }],
    },
  ]);
  invoicesApi.listAll.mockImplementation(({ invoiceType }) =>
    Promise.resolve(invoiceType === "sale" ? [...unpaid] : []),
  );
  invoicesApi.list.mockResolvedValue(page([bill]));
  customersApi.get.mockResolvedValue({ data: customer });
  customersApi.list.mockResolvedValue(page([]));
  medicinesApi.list.mockResolvedValue(page([]));
});

const show = () =>
  render(
    <ThemeProvider>
      <ToastProvider>
        <MemoryRouter>
          <Routes>
            <Route element={<AppLayout />}>
              <Route index element={<Dashboard />} />
              <Route path="invoices/*" element={<p>Bills page</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </ThemeProvider>,
  );

const section = async (name) => screen.findByRole("region", { name });

describe("Dashboard", () => {
  it("shows what is owed, by whom, and what needs attention", async () => {
    show();
    const owed = await section("Owed to you");
    expect(within(owed).getByText("1 unpaid bill, out of ₹14,114 billed with GST")).toBeInTheDocument();
    expect(within(owed).getByRole("button", { name: /City Care Medicos/ })).toBeInTheDocument();
    expect(
      within(await section("Needs attention")).getByRole("button", { name: /No stock.*Diclofenac Gel/ }),
    ).toBeInTheDocument();
  });

  it("marks a bill paid from the customer panel and updates the page", async () => {
    const user = userEvent.setup();
    invoicesApi.update.mockImplementation(() => {
      unpaid = [];
      return Promise.resolve({ message: "Invoice updated successfully." });
    });
    show();

    await user.click(
      within(await section("Owed to you")).getByRole("button", { name: /City Care Medicos/ }),
    );
    const panel = await screen.findByRole("dialog", { name: "City Care Medicos" });
    await user.click(await within(panel).findByRole("button", { name: "Mark paid" }));
    // The payment date is asked for first, as on the bills page.
    expect(invoicesApi.update).not.toHaveBeenCalled();
    await user.click(within(panel).getByRole("button", { name: "Mark as paid" }));

    expect(invoicesApi.update).toHaveBeenCalledWith("b1", {
      status: "paid",
      paidAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    expect(await within(panel).findByText("Nothing owed")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("Every sale bill is paid.")).toBeInTheDocument());
  });

  it("says when loading failed and tries again", async () => {
    const user = userEvent.setup();
    medicinesApi.listAll.mockRejectedValueOnce(new Error("Server is waking up."));
    show();

    const failed = await screen.findByText("The Dashboard did not load");
    await user.click(within(failed.parentElement).getByRole("button", { name: "Try again" }));
    expect(await section("Owed to you")).toBeInTheDocument();
  });
});

describe("Menu and search", () => {
  it("marks the current page, and leaves the stock ledger out", async () => {
    show();
    const menu = screen.getByRole("navigation", { name: "Main" });
    expect(within(menu).getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
    expect(within(menu).getByRole("link", { name: "Purchases" })).toHaveAttribute(
      "href",
      "/invoices?type=purchase",
    );
    expect(within(menu).queryByRole("link", { name: /ledger/i })).toBeNull();
    await section("Owed to you");
  });

  it("finds a customer from the keyboard and opens their panel", async () => {
    const user = userEvent.setup();
    customersApi.list.mockResolvedValue(page([{ _id: "c9", name: "Old City Store" }, customer]));
    show();
    await section("Owed to you");

    await user.keyboard("{Control>}k{/Control}");
    await user.type(screen.getByRole("combobox", { name: "Search or jump to" }), "city");
    // A name that starts with the text beats one that only contains it.
    const first = await screen.findByRole("option", { name: /^City Care Medicos/ });
    expect(first).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("dialog", { name: "City Care Medicos" })).toBeInTheDocument();
  });

  it("escapes characters the API would read as a pattern", async () => {
    const user = userEvent.setup();
    show();
    await section("Owed to you");
    await user.click(screen.getByRole("button", { name: "Search or jump to" }));
    await user.type(screen.getByRole("combobox", { name: "Search or jump to" }), "d3 (60k)");
    await waitFor(() =>
      expect(medicinesApi.list).toHaveBeenCalledWith(expect.objectContaining({ name: "d3 \\(60k\\)" })),
    );
  });
});
