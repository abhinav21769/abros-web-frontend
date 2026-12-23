import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Invoices from "../../pages/Invoices";
import { ToastProvider } from "../../context/ToastContext";
import { customersApi, invoicesApi, medicinesApi } from "../../api/client";
import * as form from "./invoiceFormDriver";

// How the bill page behaves while it is being filled in. What it sends to the
// server is covered by InvoiceForm.test.jsx.

vi.mock("../../api/client", () => ({
  invoicesApi: {
    list: vi.fn(),
    listAll: vi.fn(),
    generateNumber: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    get: vi.fn(),
  },
  customersApi: { listAll: vi.fn() },
  medicinesApi: { listAll: vi.fn(), create: vi.fn() },
}));

vi.mock("../../components/InvoicePreviewModal", () => ({
  default: ({ invoice }) => <p>Preview of {invoice.invoiceNumber}</p>,
}));

const inDays = (days) => new Date(Date.now() + days * 86400000).toISOString();
const batch = (batchNumber, days, quantity, ptr) => ({
  _id: batchNumber,
  batchNumber,
  expiryDate: inDays(days),
  quantity,
  ptr,
  rate: 10,
  mrp: 20,
});

const medicines = [
  {
    _id: "m1",
    name: "PARACETAMOL 650",
    hsn: "300490",
    gstRate: 5,
    batches: [batch("P-1", 400, 100, 11.5), batch("P-2", 60, 20, 13.25), batch("P-OLD", -5, 9, 9)],
  },
  { _id: "m2", name: "AZITHROMYCIN", hsn: "30042", gstRate: 5, batches: [batch("A-1", 300, 50, 95)] },
];

const open = async (path, kind) => {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <Routes>
          <Route path="invoices/*" element={<Invoices />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
  await form.ready(kind);
  return user;
};

const leaveQuestion = () => screen.queryByRole("heading", { name: "Leave this bill?" });

beforeEach(() => {
  invoicesApi.list.mockResolvedValue({ data: { items: [], pagination: { total: 0, pages: 1 } } });
  invoicesApi.listAll.mockResolvedValue([]);
  invoicesApi.generateNumber.mockImplementation(async (type) => ({
    data: { invoiceNumber: type === "purchase" ? "PO-2026-001" : "AH-2026-001" },
  }));
  customersApi.listAll.mockResolvedValue([{ _id: "c1", name: "CITY CARE", contact: "9800000010" }]);
  medicinesApi.listAll.mockResolvedValue(structuredClone(medicines));
});

describe("writing a bill", () => {
  it("starts on the customer, or the supplier of a purchase", async () => {
    await open("/invoices/new", "sale");
    // The cursor moves just after the page is drawn.
    await waitFor(() => expect(form.customer()).toHaveFocus());
    expect(form.header("invoiceNumber")).toHaveValue("AH-2026-001");
  });

  it("starts on the first medicine when it was started from a customer", async () => {
    const user = await open({ pathname: "/invoices/new", state: { customer: "c1" } }, "sale");
    expect(form.customer()).toHaveValue("CITY CARE");
    await waitFor(() => expect(form.medicine(0)).toHaveFocus());
    // Nothing was typed yet, so there is nothing to ask about.
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(leaveQuestion()).toBeNull();
    expect(await screen.findByRole("heading", { name: "Invoices" })).toBeInTheDocument();
  });

  it("starts empty when that customer has been deleted since", async () => {
    await open({ pathname: "/invoices/new", state: { customer: "gone" } }, "sale");
    expect(form.customer()).toHaveValue("");
    await waitFor(() => expect(form.customer()).toHaveFocus());
  });

  it("takes the number series from the address", async () => {
    await open("/invoices/new?type=purchase", "purchase");
    await waitFor(() => expect(form.header("supplier")).toHaveFocus());
    expect(form.header("invoiceNumber")).toHaveValue("PO-2026-001");
  });

  it("warns about stock at once, and about the rest only after trying to save", async () => {
    const user = await open("/invoices/new", "sale");
    await form.pickMedicine(user, 0, "para");
    await form.fill(user, 0, "quantity", "101");

    expect(screen.getByText("Only 100 unit(s) available in stock.")).toBeInTheDocument();
    expect(screen.queryByText("Customer is required.")).toBeNull();

    await form.save(user);
    expect(screen.getByRole("alert")).toHaveTextContent("2 things to fix");
    expect(form.customer()).toHaveFocus();
    expect(invoicesApi.create).not.toHaveBeenCalled();
  });

  it("changes the batch and its price from the shelf, but not to an expired one", async () => {
    const user = await open("/invoices/new", "sale");
    await form.pickMedicine(user, 0, "para");
    expect(form.field(0, "batchNumber")).toHaveValue("P-1");
    expect(screen.getByRole("button", { name: /P-OLD/ })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: /P-2/ }));
    expect(form.field(0, "batchNumber")).toHaveValue("P-2");
    expect(form.field(0, "ptr")).toHaveValue(13.25);
  });

  it("does not stack up empty lines", async () => {
    const user = await open("/invoices/new", "sale");
    await user.click(screen.getByRole("button", { name: "Add a line" }));
    expect(form.lines()).toHaveLength(1);
    expect(form.medicine(0)).toHaveFocus();

    await form.pickMedicine(user, 0, "para");
    await user.click(screen.getByRole("button", { name: "Add a line" }));
    expect(form.lines()).toHaveLength(2);
    expect(form.medicine(1)).toHaveFocus();
  });

  it("leaves Enter alone on an earlier line", async () => {
    const user = await open("/invoices/new", "sale");
    await form.pickMedicine(user, 0, "para");
    await user.keyboard("{Enter}azi{Enter}");
    expect(form.lines()).toHaveLength(2);

    await user.click(form.field(0, "quantity"));
    await user.keyboard("{Enter}");
    expect(form.lines()).toHaveLength(2);
    expect(form.field(0, "quantity")).toHaveFocus();
  });

  it("saves from the keyboard and shows the preview", async () => {
    invoicesApi.create.mockResolvedValue({ message: "Saved", data: { _id: "i1" } });
    invoicesApi.get.mockResolvedValue({ data: { _id: "i1", invoiceNumber: "AH-2026-001" } });
    const user = await open("/invoices/new", "sale");
    await form.pickCustomer(user, "city");
    await form.pickMedicine(user, 0, "para");
    await user.keyboard("{Control>}{Enter}{/Control}");

    expect(await screen.findByText("Preview of AH-2026-001")).toBeInTheDocument();
    expect(invoicesApi.create).toHaveBeenCalledTimes(1);
    expect(leaveQuestion()).toBeNull();
  });

  it("puts a medicine added on the way straight onto the purchase", async () => {
    medicinesApi.create.mockResolvedValue({
      message: "Added",
      data: { _id: "m3", name: "ZINC SYRUP", hsn: "300490", gstRate: 12, batches: [batch("Z-1", 500, 0, 30)] },
    });
    const user = await open("/invoices/new?type=purchase", "purchase");
    await user.type(form.header("supplier"), "SUPPLIER");
    await user.click(screen.getByRole("button", { name: "New medicine" }));

    const dialog = screen.getByText("Add New Medicine").closest(".modal");
    const type = (name, text) => user.type(dialog.querySelector(`[name="${name}"]`), text);
    await type("name", "ZINC SYRUP");
    await type("packagingType", "Bottle");
    await type("expiryDate", "2030-01-31");
    await type("mrp", "100");
    await type("rate", "60");
    await user.click(within(dialog).getByRole("button", { name: "Add Medicine" }));

    await waitFor(() => expect(form.medicine(0)).toHaveValue("ZINC SYRUP"));
    expect(form.field(0, "gstRate")).toHaveValue("12");
    expect(form.header("supplier")).toHaveValue("SUPPLIER");
    await waitFor(() => expect(form.medicine(0)).toHaveFocus());
  });

  it("asks before throwing an unsaved bill away", async () => {
    const user = await open("/invoices/new", "sale");
    await form.pickMedicine(user, 0, "para");
    await user.keyboard("{Escape}");
    expect(leaveQuestion()).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(leaveQuestion()).toBeNull();
    expect(form.medicine(0)).toHaveValue("PARACETAMOL 650");

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Discard bill" }));
    expect(await screen.findByRole("heading", { name: "Invoices" })).toBeInTheDocument();
  });

  it("closes an untouched bill without a question", async () => {
    const user = await open("/invoices/new", "sale");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByRole("heading", { name: "Invoices" })).toBeInTheDocument();
  });

  it("does not open a sale while there is nothing to sell", async () => {
    medicinesApi.listAll.mockResolvedValue([]);
    render(
      <MemoryRouter initialEntries={["/invoices/new"]}>
        <ToastProvider>
          <Routes>
            <Route path="invoices/*" element={<Invoices />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(
      await screen.findByText("Add medicines to inventory before creating an invoice."),
    ).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Invoices" })).toBeInTheDocument();
  });
});
