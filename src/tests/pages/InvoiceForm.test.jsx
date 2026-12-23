import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Invoices from "../../pages/Invoices";
import { ToastProvider } from "../../context/ToastContext";
import { customersApi, invoicesApi, medicinesApi } from "../../api/client";
import { getTodayDateInputValue } from "../../utils/dateUtils";
import * as form from "./invoiceFormDriver";

vi.mock("../../api/client", () => ({
  invoicesApi: {
    list: vi.fn(),
    listAll: vi.fn(),
    generateNumber: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    get: vi.fn(),
  },
  customersApi: { listAll: vi.fn() },
  medicinesApi: { listAll: vi.fn(), create: vi.fn() },
}));

vi.mock("../../components/InvoicePreviewModal", () => ({
  default: ({ invoice }) => <p>Preview of {invoice.invoiceNumber}</p>,
}));

const inDays = (days) => new Date(Date.now() + days * 86400000).toISOString();

const batch = (batchNumber, days, quantity, rate, ptr) => ({
  _id: batchNumber,
  batchNumber,
  expiryDate: inDays(days),
  quantity,
  rate,
  ptr,
  mrp: rate * 2,
});

const medicines = [
  {
    _id: "m1",
    name: "PARACETAMOL 650",
    manufacturer: "Cipla",
    hsn: "300490",
    gstRate: 12,
    batches: [
      batch("P-OLD", -5, 30, 9, 10),
      // Added first, though the next one expires sooner.
      batch("P-LATE", 400, 100, 10, 11.5),
      batch("P-SOON", 60, 20, 12, 13.25),
    ],
  },
  {
    _id: "m2",
    name: "AZITHROMYCIN 250",
    manufacturer: "Alkem",
    hsn: "30042",
    gstRate: 5,
    batches: [batch("A-1", 300, 50, 90, 95)],
  },
];

const customer = { _id: "c1", name: "CITY CARE", contact: "9800000010", gstin: "", address: "1 Road" };
const other = { _id: "c2", name: "METRO DRUGS", contact: "9800000020" };

const open = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <Routes>
          <Route path="invoices/*" element={<Invoices />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );

const sent = (api) => api.mock.calls.at(-1).at(-1);

beforeEach(() => {
  invoicesApi.list.mockResolvedValue({
    data: { items: [], pagination: { page: 1, pages: 1, total: 0 } },
  });
  invoicesApi.listAll.mockResolvedValue([]);
  invoicesApi.generateNumber.mockImplementation((type) =>
    Promise.resolve({ data: { invoiceNumber: type === "purchase" ? "PO-2026-004" : "AH-2026-011" } }),
  );
  invoicesApi.create.mockResolvedValue({ message: "Created.", data: { _id: "new1", invoiceNumber: "AH-2026-011" } });
  invoicesApi.update.mockResolvedValue({ message: "Updated.", data: {} });
  customersApi.listAll.mockResolvedValue([customer, other]);
  medicinesApi.listAll.mockResolvedValue(medicines);
});

describe("what a new sale sends", () => {
  it("bills the batch's PTR and carries the batch details", async () => {
    const user = userEvent.setup();
    open("/invoices/new");
    await form.ready("sale");

    await form.pickCustomer(user, "city");
    await form.pickMedicine(user, 0, "parac");
    await form.fill(user, 0, "quantity", "10");
    await form.fill(user, 0, "free", "2");
    await form.fill(user, 0, "discount", "5");
    await form.save(user);

    expect(sent(invoicesApi.create)).toEqual({
      invoiceNumber: "AH-2026-011",
      invoiceType: "sale",
      customer: "c1",
      status: "pending",
      paymentType: "credit",
      invoiceDate: getTodayDateInputValue(),
      items: [
        {
          medicine: "m1",
          medicineName: "PARACETAMOL 650",
          batchNumber: "P-LATE",
          expiryDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
          mrp: 20,
          hsn: "300490",
          discount: 5,
          gstRate: 12,
          quantity: 10,
          free: 2,
          rate: 11.5,
        },
      ],
    });
    expect(await screen.findByText("Preview of AH-2026-011")).toBeInTheDocument();
  });

  it("follows the chosen batch, and leaves it to the server on Auto", async () => {
    const user = userEvent.setup();
    open("/invoices/new");
    await form.ready("sale");
    await form.pickCustomer(user, "metro");
    await form.pickMedicine(user, 0, "parac");

    await form.choose(user, 0, "batchNumber", "P-SOON");
    expect(form.field(0, "ptr")).toHaveValue(13.25);

    await form.choose(user, 0, "batchNumber", "");
    expect(form.field(0, "ptr")).toHaveValue(11.5);
    await form.save(user);

    const [line] = sent(invoicesApi.create).items;
    expect(line.batchNumber).toBeUndefined();
    expect(line.rate).toBe(11.5);
  });

  it("uses a typed PTR and GST rate", async () => {
    const user = userEvent.setup();
    open("/invoices/new");
    await form.ready("sale");
    await form.pickCustomer(user, "city");
    await form.pickMedicine(user, 0, "azi");
    await form.fill(user, 0, "ptr", "80.5");
    await form.choose(user, 0, "gstRate", "18");
    await form.save(user);

    expect(sent(invoicesApi.create).items[0]).toMatchObject({ rate: 80.5, gstRate: 18 });
  });

  it("marks a cash bill paid today", async () => {
    const user = userEvent.setup();
    open("/invoices/new");
    await form.ready("sale");
    await form.pickCustomer(user, "city");
    await form.pickMedicine(user, 0, "azi");
    await form.payBy(user, "cash");
    await form.save(user);

    expect(sent(invoicesApi.create)).toMatchObject({
      paymentType: "cash",
      status: "paid",
      paidAt: getTodayDateInputValue(),
    });
  });

  it("counts free units and other lines against the batch's stock", async () => {
    const user = userEvent.setup();
    open("/invoices/new");
    await form.ready("sale");
    await form.pickCustomer(user, "city");
    await form.pickMedicine(user, 0, "azi");
    await form.fill(user, 0, "quantity", "50");
    await form.fill(user, 0, "free", "1");
    await form.save(user);

    expect(invoicesApi.create).not.toHaveBeenCalled();
    expect(screen.getByText("Only 50 unit(s) available in stock.")).toBeInTheDocument();
  });

  it("needs a customer and a medicine", async () => {
    const user = userEvent.setup();
    open("/invoices/new");
    await form.ready("sale");
    await form.save(user);

    expect(invoicesApi.create).not.toHaveBeenCalled();
    expect(screen.getByText("Customer is required.")).toBeInTheDocument();
    expect(screen.getByText("Medicine is required.")).toBeInTheDocument();
  });

  it("asks before saving a cancelled bill", async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    open("/invoices/new");
    await form.ready("sale");
    await form.pickCustomer(user, "city");
    await form.pickMedicine(user, 0, "azi");
    await user.selectOptions(form.header("status"), "cancelled");
    await form.save(user);

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("puts its number back"));
    expect(invoicesApi.create).not.toHaveBeenCalled();
    confirm.mockRestore();
  });
});

describe("what a new purchase sends", () => {
  it("bills the supplier's rate and tidies the supplier's details", async () => {
    const user = userEvent.setup();
    open("/invoices/new?type=purchase");
    await form.ready("purchase");

    await user.type(form.header("supplier"), " Sample Labs ");
    await user.type(form.header("supplierContact"), "9812345678");
    await user.type(form.header("supplierGstin"), " 06AAAAA1000A1Z5 ");
    await form.pickMedicine(user, 0, "azi");
    await form.fill(user, 0, "batchNumber", "NEW-7");
    await form.fill(user, 0, "rate", "88.4");
    await form.save(user);

    expect(sent(invoicesApi.create)).toEqual({
      invoiceNumber: "PO-2026-004",
      invoiceType: "purchase",
      supplier: "Sample Labs",
      supplierContact: "9812345678",
      supplierAddress: undefined,
      supplierDlNo: undefined,
      supplierGstin: "06AAAAA1000A1Z5",
      status: "pending",
      paymentType: "credit",
      invoiceDate: getTodayDateInputValue(),
      items: [expect.objectContaining({ medicine: "m2", batchNumber: "NEW-7", rate: 88.4, quantity: 1 })],
    });
  });
});

describe("editing a bill", () => {
  const bill = {
    _id: "b1",
    invoiceNumber: "AH-2026-005",
    invoiceType: "sale",
    status: "paid",
    paymentType: "credit",
    invoiceDate: "2026-04-10T00:00:00+05:30",
    paidAt: "2026-04-20T00:00:00+05:30",
    customer: { ...customer, address: "Old Road" },
    items: [
      {
        _id: "l1",
        medicine: { _id: "m1", batchNumber: "P-LATE", rate: 10 },
        medicineName: "PARACETAMOL 650",
        batchNumber: "P-OLD",
        expiryDate: inDays(-5),
        mrp: 18,
        hsn: "300490",
        gstRate: 12,
        discount: 0,
        quantity: 4,
        free: 1,
        rate: 9.75,
      },
    ],
  };

  beforeEach(() => invoicesApi.get.mockResolvedValue({ data: bill }));

  it("keeps the price, batch and payment date it was saved with", async () => {
    const user = userEvent.setup();
    open("/invoices/b1/edit");
    await form.ready("edit");
    expect(form.field(0, "ptr")).toHaveValue(9.75);
    await form.fill(user, 0, "discount", "2");
    await form.save(user);

    expect(invoicesApi.update.mock.calls[0][0]).toBe("b1");
    const body = sent(invoicesApi.update);
    expect(body).toMatchObject({
      invoiceNumber: "AH-2026-005",
      customer: "c1",
      status: "paid",
      paidAt: "2026-04-20",
      invoiceDate: "2026-04-10",
    });
    expect(body.items).toEqual([
      expect.objectContaining({ medicine: "m1", batchNumber: "P-OLD", quantity: 4, free: 1, rate: 9.75, discount: 2, mrp: 18 }),
    ]);
    expect(body).not.toHaveProperty("refreshCustomerDetails");
  });

  it("will not sell more from a batch that has expired since", async () => {
    const user = userEvent.setup();
    open("/invoices/b1/edit");
    await form.ready("edit");
    await form.fill(user, 0, "quantity", "5");
    await form.save(user);

    expect(invoicesApi.update).not.toHaveBeenCalled();
    expect(screen.getByText("Expired. Keep 5 or fewer.")).toBeInTheDocument();
  });

  it("only takes the customer's new details when asked", async () => {
    const user = userEvent.setup();
    open("/invoices/b1/edit");
    await form.ready("edit");
    await user.click(screen.getByRole("button", { name: "Update customer details on this bill" }));
    await form.save(user);

    await waitFor(() =>
      expect(sent(invoicesApi.update)).toMatchObject({ refreshCustomerDetails: true }),
    );
  });
});

describe("editing a purchase", () => {
  const bill = {
    _id: "p1",
    invoiceNumber: "PO-2026-003",
    invoiceType: "purchase",
    supplier: "EXAMPLE PHARMA",
    supplierAddress: "4 Sample Road",
    supplierContact: "9800000099",
    status: "pending",
    paymentType: "credit",
    invoiceDate: "2026-04-10T00:00:00+05:30",
    items: [
      {
        _id: "l1",
        // The medicine's own rate is another batch's.
        medicine: { _id: "m1", batchNumber: "P-LATE", rate: 10 },
        medicineName: "PARACETAMOL 650",
        batchNumber: "P-NEW",
        expiryDate: inDays(500),
        mrp: 24,
        hsn: "300490",
        gstRate: 12,
        discount: 0,
        quantity: 10,
        free: 0,
        rate: 12.5,
      },
    ],
  };

  it("keeps the price on the bill, not the medicine's", async () => {
    const user = userEvent.setup();
    invoicesApi.get.mockResolvedValue({ data: bill });
    open("/invoices/p1/edit?type=purchase");
    await form.ready("edit");
    expect(form.field(0, "rate")).toHaveValue(12.5);
    await form.save(user);

    await waitFor(() => expect(invoicesApi.update).toHaveBeenCalledTimes(1));
    expect(sent(invoicesApi.update).items).toEqual([
      expect.objectContaining({ batchNumber: "P-NEW", quantity: 10, rate: 12.5 }),
    ]);
  });

  it("keeps it when the medicine has since been deleted", async () => {
    invoicesApi.get.mockResolvedValue({
      data: { ...bill, items: [{ ...bill.items[0], medicine: null }] },
    });
    open("/invoices/p1/edit?type=purchase");
    await form.ready("edit");
    expect(form.field(0, "rate")).toHaveValue(12.5);
  });
});
