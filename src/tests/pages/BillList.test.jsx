import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import Invoices from "../../pages/Invoices";
import { ToastProvider } from "../../context/ToastContext";
import { invoicesApi } from "../../api/client";
import { downloadInvoicePdf, printInvoicePdf, shareInvoicePdf } from "../../utils/invoiceExport";
import { getTodayDateInputValue } from "../../utils/dateUtils";

vi.mock("../../api/client", () => ({
  invoicesApi: {
    list: vi.fn(),
    listAll: vi.fn(),
    get: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  },
  customersApi: {},
  medicinesApi: {},
}));

vi.mock("../../utils/invoiceExport", () => ({
  printInvoicePdf: vi.fn(),
  shareInvoicePdf: vi.fn(),
  downloadInvoicePdf: vi.fn(),
}));

vi.mock("../../components/InvoicePreviewModal", () => ({
  default: ({ invoice }) => <p>Preview of {invoice.invoiceNumber}</p>,
}));

const daysAgo = (days) => new Date(Date.now() - days * 86400000).toISOString();
const line = { medicineName: "PARACETAMOL", batchNumber: "P-1", quantity: 10, free: 2, discount: 5, gstRate: 5, rate: 10, amount: 95 };

const sale = (n, days, status, extra = {}) => ({
  _id: `s${n}`,
  invoiceNumber: `AH-2026-00${n}`,
  invoiceType: "sale",
  customer: { _id: `c${n}`, name: `SHOP ${n}`, contact: `980000000${n}` },
  status,
  paymentType: "credit",
  invoiceDate: daysAgo(days),
  createdAt: daysAgo(days),
  total: 100 * n,
  items: [line],
  ...(status === "paid" ? { paidAt: daysAgo(days) } : {}),
  ...extra,
});

let server;
const pageOf = (items, { page = 1, limit = 20 } = {}) => ({
  data: {
    items: items.slice((page - 1) * limit, page * limit),
    pagination: { totalItems: items.length, totalPages: Math.ceil(items.length / limit) },
  },
});

// Answers as the server does: filtered, in the order given.
const answer = async (params) =>
  pageOf(
    server.filter(
      (bill) =>
        bill.invoiceType === params.invoiceType &&
        (!params.status || bill.status === params.status) &&
        (!params.search || bill.customer?.name.includes(params.search)),
    ),
    params,
  );

const widths = (matching) => {
  window.matchMedia.mockImplementation((query) => ({
    matches: matching.some((part) => query.includes(part)),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
};
const WIDE = ["1240px"];
const PHONE = ["max-width: 767px"];

let address;
let goBack;
function Probe() {
  const location = useLocation();
  const navigate = useNavigate();
  address = location.pathname + location.search;
  goBack = () => navigate(-1);
  return null;
}

const open = async (path = "/invoices") => {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <Probe />
        <Routes>
          <Route path="invoices/*" element={<Invoices />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
  await waitFor(() => expect(screen.queryByText("Loading the bills…")).toBeNull());
  return user;
};

const rows = () => [...document.querySelectorAll(".ledger-row")];
const parties = () => rows().map((row) => row.querySelector("b").textContent);
const panel = () => within(screen.getByRole("article", { name: /^Bill / }));
const show = (user, name) => user.click(within(screen.getByRole("group", { name: "Show" })).getByRole("button", { name }));
const listed = () => invoicesApi.list.mock.calls.map(([params]) => params).filter((p) => p.limit !== 1);

beforeEach(() => {
  widths(WIDE);
  server = [sale(5, 0, "paid", { paymentType: "cash" }), sale(4, 3, "pending"), sale(3, 45, "pending"), sale(2, 200, "pending"), sale(1, 210, "paid")];
  invoicesApi.list.mockImplementation(answer);
  invoicesApi.listAll.mockImplementation(async (params) => (await answer({ ...params, limit: 1000 })).data.items);
  invoicesApi.get.mockImplementation(async (id) => {
    const found = server.find((bill) => bill._id === id);
    if (!found) throw new Error("Invoice not found.");
    return { data: found };
  });
  invoicesApi.update.mockImplementation(async (id, body) => {
    server = server.map((bill) => (bill._id === id ? { ...bill, ...body } : bill));
    return { message: "Updated." };
  });
  invoicesApi.remove.mockImplementation(async (id) => {
    server = server.filter((bill) => bill._id !== id);
    return { message: "Deleted." };
  });
});

afterEach(() => widths([]));

describe("what the list shows", () => {
  it("says how long each unpaid bill has waited and how the others were settled", async () => {
    await open();
    expect(parties()).toEqual(["SHOP 5", "SHOP 4", "SHOP 3", "SHOP 2", "SHOP 1"]);
    const status = rows().map((row) => row.querySelector(".bill-status").textContent);
    expect(status[0]).toBe("Paid in cash");
    expect(status[1]).toBe("Unpaid 3 days");
    expect(status[4]).toMatch(/^Paid \d\d \w+/);
  });

  it("starts the next page at its first bill", async () => {
    server = Array.from({ length: 25 }, (_, i) => sale(i, i, "paid"));
    const user = await open();
    const start = document.querySelector(".ledger-bar").previousElementSibling;
    start.getBoundingClientRect = () => ({ top: -600 });
    await user.click(screen.getByRole("button", { name: "Next page" }));
    await waitFor(() => expect(rows()).toHaveLength(5));
    expect(start.scrollIntoView.mock.contexts).toEqual([start]);
  });

  it("adds up what is unpaid by age", async () => {
    await open();
    const ages = within(await screen.findByRole("region", { name: "Unpaid bills by age" }));
    expect(ages.getByText("₹900")).toBeInTheDocument();
    expect(ages.getByText("to collect on 3 bills")).toBeInTheDocument();
    expect(ages.getByRole("button", { name: /₹400\s*Up to 30 days\s*1 bill/ })).toBeEnabled();
    expect(ages.getByRole("button", { name: /₹0\s*61 to 90 days\s*0 bills/ })).toBeDisabled();
  });

  // Many bills share a date; paging by it repeats some and skips others.
  it("never asks the server to page by bill date", async () => {
    const user = await open();
    await show(user, "Paid");
    await waitFor(() => expect(listed().at(-1)).toMatchObject({ status: "paid" }));
    listed().forEach((params) => expect(params).not.toHaveProperty("sortBy"));
  });

  it("offers Cancelled only when there is such a bill", async () => {
    await open();
    await screen.findByRole("region", { name: "Unpaid bills by age" });
    expect(screen.queryByRole("button", { name: "Cancelled" })).toBeNull();
  });

  it("offers it when an old one was kept", async () => {
    server.push(sale(9, 300, "cancelled"));
    const user = await open();
    await user.click(await screen.findByRole("button", { name: "Cancelled" }));
    await waitFor(() => expect(parties()).toEqual(["SHOP 9"]));
  });
});

describe("filtering", () => {
  it("shows every unpaid bill, oldest first, and narrows by age", async () => {
    const user = await open();
    await user.click(await screen.findByRole("button", { name: "Unpaid 3" }));
    expect(parties()).toEqual(["SHOP 2", "SHOP 3", "SHOP 4"]);

    await user.click(screen.getByRole("button", { name: /31 to 60 days/ }));
    expect(parties()).toEqual(["SHOP 3"]);
    await user.type(screen.getByRole("searchbox"), "shop 4");
    expect(screen.getByText("No bills match.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Show all bills" }));
    await waitFor(() => expect(rows()).toHaveLength(5));
    expect(screen.getByRole("searchbox")).toHaveValue("");
  });

  it("goes back to the first page when the search changes", async () => {
    server = Array.from({ length: 25 }, (_, i) => sale(i + 1, i, "paid"));
    const user = await open();
    await user.click(screen.getByRole("button", { name: "2" }));
    await waitFor(() => expect(rows()).toHaveLength(5));
    await user.type(screen.getByRole("searchbox"), "SHOP 2");
    await waitFor(() => expect(listed().at(-1)).toMatchObject({ search: "SHOP 2", page: 1 }));
  });

  it("ignores a slow answer to an earlier search", async () => {
    const user = await open();
    let late;
    invoicesApi.list.mockImplementationOnce(() => new Promise((resolve) => (late = resolve)));
    await show(user, "Paid");
    await waitFor(() => expect(late).toBeDefined());
    await user.selectOptions(screen.getByRole("combobox", { name: "Payment type" }), "cash");
    await waitFor(() => expect(listed().at(-1)).toMatchObject({ paymentType: "cash" }));
    await waitFor(() => expect(document.querySelector(".is-waiting")).toBeNull());
    const before = parties();
    await act(async () => late(pageOf([sale(8, 1, "paid")])));
    expect(parties()).toEqual(before);
  });
});

describe("the bill beside the list", () => {
  it("starts on the first bill, and the arrow keys move it", async () => {
    const user = await open();
    expect(panel().getByRole("heading", { name: "SHOP 5" })).toBeInTheDocument();
    expect(rows().filter((row) => row.tabIndex === 0)).toHaveLength(1);

    act(() => rows()[0].focus());
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(rows()[2]).toHaveFocus();
    expect(panel().getByRole("heading", { name: "SHOP 3" })).toBeInTheDocument();
    expect(address).toBe("/invoices");
  });

  it("prices each medicine with GST, as the printed bill does", async () => {
    await open();
    expect(panel().getByText("PARACETAMOL")).toBeInTheDocument();
    expect(panel().getByText(/10 \+ 2 free, 5% off/)).toBeInTheDocument();
    expect(panel().getByText("₹99.76")).toBeInTheDocument();
    expect(panel().getByText("₹95.00")).toBeInTheDocument();
  });

  it("marks a bill paid on the day chosen and keeps showing it", async () => {
    const user = await open();
    await user.click(await screen.findByRole("button", { name: "Unpaid 3" }));
    await user.click(panel().getByRole("button", { name: "Mark paid" }));
    await user.click(screen.getByRole("button", { name: "Mark as paid" }));

    await waitFor(() =>
      expect(invoicesApi.update).toHaveBeenCalledWith("s2", { status: "paid", paidAt: getTodayDateInputValue() }),
    );
    await waitFor(() => expect(parties()).toEqual(["SHOP 3", "SHOP 4"]));
    expect(panel().getByRole("heading", { name: "SHOP 2" })).toBeInTheDocument();
    expect(panel().queryByRole("button", { name: "Mark paid" })).toBeNull();
    expect(screen.getByText("to collect on 2 bills")).toBeInTheDocument();
  });

  it("asks before deleting", async () => {
    const user = await open();
    await user.click(panel().getByRole("button", { name: "Delete this bill" }));
    expect(screen.getByRole("heading", { name: "Delete AH-2026-005?" })).toBeInTheDocument();
    expect(screen.getByText(/go back into stock/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Keep it" }));
    expect(invoicesApi.remove).not.toHaveBeenCalled();

    await user.click(panel().getByRole("button", { name: "Delete this bill" }));
    await user.click(screen.getByRole("button", { name: "Delete bill" }));
    await waitFor(() => expect(parties()).toEqual(["SHOP 4", "SHOP 3", "SHOP 2", "SHOP 1"]));
    expect(invoicesApi.remove).toHaveBeenCalledExactlyOnceWith("s5");
  });

  it("steps back a page when the last bill on it is deleted", async () => {
    server = Array.from({ length: 21 }, (_, i) => sale(i + 1, i, "paid"));
    const user = await open();
    await user.click(screen.getByRole("button", { name: "2" }));
    await waitFor(() => expect(parties()).toEqual(["SHOP 21"]));
    await user.click(panel().getByRole("button", { name: "Delete this bill" }));
    await user.click(screen.getByRole("button", { name: "Delete bill" }));
    await waitFor(() => expect(rows()).toHaveLength(20));
  });

  it("prints, shares and downloads the full bill", async () => {
    printInvoicePdf.mockResolvedValue({ method: "print" });
    shareInvoicePdf.mockRejectedValue(Object.assign(new Error("Share cancelled"), { name: "AbortError" }));
    const user = await open();
    await user.click(panel().getByRole("button", { name: "Print" }));
    await waitFor(() => expect(printInvoicePdf).toHaveBeenCalledWith(server[0]));
    await user.click(panel().getByRole("button", { name: "Share" }));
    await waitFor(() => expect(shareInvoicePdf).toHaveBeenCalled());
    await user.click(panel().getByRole("button", { name: "PDF" }));
    expect(await screen.findByText("Invoice downloaded as PDF.")).toBeInTheDocument();
    expect(downloadInvoicePdf).toHaveBeenCalledWith(server[0]);
    expect(screen.queryByText("Share cancelled")).toBeNull();
  });

  it("opens the preview and comes back", async () => {
    const user = await open();
    await user.click(panel().getByRole("button", { name: "Preview" }));
    expect(screen.getByText("Preview of AH-2026-005")).toBeInTheDocument();
    expect(address).toBe("/invoices/s5/preview");
    act(() => goBack());
    expect(screen.queryByText("Preview of AH-2026-005")).toBeNull();
  });
});

describe("on a phone", () => {
  beforeEach(() => widths(PHONE));

  it("opens a bill over the list, and Back closes it", async () => {
    const user = await open();
    expect(screen.queryByRole("article")).toBeNull();
    await user.click(rows()[1]);
    expect(panel().getByRole("heading", { name: "SHOP 4" })).toBeInTheDocument();
    expect(address).toBe("/invoices?view=bill.s4");
    act(() => goBack());
    expect(screen.queryByRole("article")).toBeNull();
    expect(address).toBe("/invoices");
  });

  it("does not carry an unanswered payment question to the next bill", async () => {
    const user = await open();
    await user.click(rows()[1]);
    await user.click(panel().getByRole("button", { name: "Mark paid" }));
    expect(screen.getByText("Mark invoice as paid")).toBeInTheDocument();
    act(() => goBack());
    await user.click(rows()[2]);
    expect(screen.queryByText("Mark invoice as paid")).toBeNull();
  });

  it("opens a bill that is not on this page from its address", async () => {
    server = Array.from({ length: 25 }, (_, i) => sale(i + 1, i, "paid"));
    await open("/invoices?view=bill.s24");
    expect(await screen.findByRole("heading", { name: "SHOP 24" })).toBeInTheDocument();
  });

  it("says so when the bill is gone", async () => {
    await open("/invoices?view=bill.gone");
    expect(await screen.findByText("Invoice not found.")).toBeInTheDocument();
  });

  it("leaves New sale to the tab bar", async () => {
    await open();
    expect(screen.getByRole("heading", { name: "Invoices" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New sale" })).toBeNull();
  });

  it("keeps New purchase on the page, since the tab bar has none", async () => {
    await open("/invoices?type=purchase");
    expect(screen.getByRole("heading", { name: "Purchases" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New purchase" })).toBeInTheDocument();
    expect(await screen.findByText("No purchases yet.")).toBeInTheDocument();
  });
});

describe("purchases", () => {
  it("says what paying and deleting do to stock", async () => {
    const buy = (n, status) => ({ ...sale(n, n, status), invoiceType: "purchase", customer: undefined, supplier: `MAKER ${n}` });
    server = [buy(1, "pending"), buy(2, "paid")];
    const user = await open("/invoices?type=purchase");
    expect(panel().getByRole("button", { name: "Mark paid and add stock" })).toBeInTheDocument();
    expect(await screen.findByText("to pay on 1 bill")).toBeInTheDocument();

    await user.click(rows()[1]);
    await user.click(panel().getByRole("button", { name: "Delete this bill" }));
    expect(screen.getByText(/stock it added is taken out again/)).toBeInTheDocument();
  });
});

describe("when loading fails", () => {
  it("offers to try the list again", async () => {
    invoicesApi.list.mockRejectedValue(new Error("Server is down."));
    const user = await open();
    expect(screen.getByText("Server is down.")).toBeInTheDocument();
    invoicesApi.list.mockImplementation(answer);
    await user.click(screen.getAllByRole("button", { name: "Try again" }).at(-1));
    await waitFor(() => expect(rows()).toHaveLength(5));
  });

  it("still lists bills when the unpaid total cannot be read", async () => {
    invoicesApi.listAll.mockRejectedValue(new Error("Server is down."));
    await open();
    expect(await screen.findByText(/Could not load what is unpaid/)).toBeInTheDocument();
    expect(rows()).toHaveLength(5);
  });
});
