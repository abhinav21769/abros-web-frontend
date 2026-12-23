import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { useEffect } from "react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import Customers from "../../pages/Customers";
import { ToastProvider } from "../../context/ToastContext";
import { customersApi, invoicesApi } from "../../api/client";
import { getTodayDateInputValue } from "../../utils/dateUtils";

vi.mock("../../api/client", () => ({
  customersApi: { listAll: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
  invoicesApi: { listAll: vi.fn(), update: vi.fn() },
}));

const inDays = (days) => new Date(Date.now() + days * 86400000).toISOString();
const line = (medicineName, quantity, rate, discount = 0) => ({ medicine: medicineName, medicineName, quantity, rate, discount });
const bill = (number, customer, days, total, extra = {}) => ({
  _id: `id-${number}`,
  invoiceNumber: number,
  invoiceType: "sale",
  customer: { _id: customer, name: "As billed" },
  invoiceDate: inDays(days),
  createdAt: inDays(days),
  status: "paid",
  total,
  items: [line("AMOXICILLIN", 10, 20)],
  ...extra,
});

let people;
let bills;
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
let state;
let goBack;
function Probe() {
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    address = location.pathname + location.search;
    state = location.state;
    goBack = () => navigate(-1);
  });
  return null;
}

const open = async (path = "/customers") => {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <Probe />
        <Routes>
          <Route path="customers/*" element={<Customers />} />
          <Route path="*" element={<p>Another page</p>} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
  await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  return user;
};

const rows = () => [...document.querySelectorAll(".lines-row")];
const names = () => rows().map((row) => row.querySelector("b").textContent);
const figures = (index) => [...rows()[index].querySelectorAll(".lines-figure")].map((cell) => cell.textContent);
const panel = (name) => within(screen.getByRole("article", { name }));
const press = (user, name) => user.click(screen.getByRole("button", { name }));

beforeEach(() => {
  widths(WIDE);
  people = [
    { _id: "c2", name: "Balaji Pharmacy", address: "4 Station Road", contact: "9800000020", gstin: "06BBBBB0000B1Z5", dlNo: "20B-7, 21B-7" },
    { _id: "c1", name: "Apollo Pharmacy", address: "12 MG Road", contact: "", gstin: "", dlNo: "" },
    { _id: "c3", name: "Care Chemist", address: "9 Sample Bazaar", contact: "9800000030", dlNo: "20B-9" },
  ];
  bills = [
    bill("AH-1", "c2", -100, 5000, { status: "pending" }),
    bill("AH-2", "c2", -20, 3000, { status: "pending", items: [line("CETIRIZINE", 40, 12.5, 5)] }),
    bill("AH-3", "c2", -6, 2000),
    bill("AH-4", "c2", -4, 700, { status: "cancelled" }),
    bill("AH-5", "c1", -78, 1000),
  ];
  customersApi.listAll.mockImplementation(async () => people);
  customersApi.create.mockImplementation(async (body) => ({ message: "Customer added.", data: { _id: "new", ...body } }));
  customersApi.update.mockImplementation(async (id, body) => ({
    message: "Customer updated.",
    data: { ...people.find((item) => item._id === id), ...body },
  }));
  customersApi.remove.mockResolvedValue({ message: "Customer deleted." });
  invoicesApi.listAll.mockImplementation(async () => bills);
  invoicesApi.update.mockResolvedValue({ message: "Bill marked paid." });
});

afterEach(() => widths([]));

describe("the list", () => {
  it("says who owes, since when, and who has not bought for a while", async () => {
    await open();
    expect(names()).toEqual(["Apollo Pharmacy", "Balaji Pharmacy", "Care Chemist"]);
    expect(figures(0)).toEqual(["78 days ago", "₹1,000", "Paid up"]);
    expect(figures(1)).toEqual(["6 days ago", "₹10,000", "₹8,000for 100 days"]);
    expect(figures(2)).toEqual(["No bills", "", ""]);
    expect(rows()[0]).toHaveTextContent("No drug licence, 12 MG Road");
    expect(invoicesApi.listAll).toHaveBeenCalledWith({ invoiceType: "sale" });
  });

  it("adds up the customers it shows", async () => {
    const user = await open();
    const total = within(screen.getByRole("region", { name: "Billed to these customers" }));
    expect(total.getByText("₹11,000")).toBeInTheDocument();
    expect(total.getByText("₹8,000")).toBeInTheDocument();
    expect(total.getByText("₹5,000")).toBeInTheDocument();
    await press(user, "Quiet 2");
    expect(names()).toEqual(["Apollo Pharmacy", "Care Chemist"]);
    expect(total.getByText("₹1,000")).toBeInTheDocument();
    expect(total.queryByText("To collect")).toBeNull();
  });

  it("filters, searches and sorts without asking the server again", async () => {
    const user = await open();
    await press(user, "Owing 1");
    expect(names()).toEqual(["Balaji Pharmacy"]);
    await press(user, "No licence 1");
    expect(names()).toEqual(["Apollo Pharmacy"]);
    await press(user, "All 3");
    await user.type(screen.getByRole("searchbox"), "21b-7");
    expect(names()).toEqual(["Balaji Pharmacy"]);
    await user.type(screen.getByRole("searchbox"), "zzz");
    expect(screen.getByText("No customers match.")).toBeInTheDocument();
    await press(user, "Show all customers");
    await user.selectOptions(screen.getByLabelText("Sort by"), "Longest quiet");
    expect(names()).toEqual(["Care Chemist", "Apollo Pharmacy", "Balaji Pharmacy"]);
    expect(customersApi.listAll).toHaveBeenCalledTimes(1);
    expect(invoicesApi.listAll).toHaveBeenCalledTimes(1);
  });

  it("can be searched before the bills are there, and claims nothing about them", async () => {
    let arrive;
    invoicesApi.listAll.mockReturnValue(new Promise((done) => (arrive = done)));
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/customers"]}>
        <ToastProvider>
          <Routes>
            <Route path="customers/*" element={<Customers />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(names()).toHaveLength(3));
    expect(figures(1)).toEqual(["", "", ""]);
    expect(screen.getByRole("button", { name: "Owing" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "No licence 1" })).toBeEnabled();
    expect(screen.getByText("Loading bills…")).toBeInTheDocument();
    expect(screen.queryByText(/owed/)).toBeNull();
    await user.type(screen.getByRole("searchbox"), "care");
    expect(names()).toEqual(["Care Chemist"]);

    await act(async () => arrive(bills));
    expect(screen.getByRole("button", { name: "Owing 1" })).toBeEnabled();
    expect(figures(0)[0]).toBe("No bills");
  });

  it("keeps the customers when their bills cannot be loaded", async () => {
    invoicesApi.listAll.mockRejectedValueOnce(new Error("The server is waking up."));
    const user = await open();
    expect(names()).toHaveLength(3);
    expect(screen.getAllByRole("alert")[0]).toHaveTextContent("The bills could not be loaded. The server is waking up.");
    expect(figures(0)).toEqual(["", "", ""]);
    await user.click(screen.getAllByRole("button", { name: "Try again" })[0]);
    await waitFor(() => expect(figures(0)[0]).toBe("78 days ago"));
    expect(customersApi.listAll).toHaveBeenCalledTimes(1);
  });

  it("says when the customers could not be loaded, and tries again", async () => {
    customersApi.listAll.mockRejectedValueOnce(new Error("Unable to load customers."));
    const user = await open();
    expect(screen.getByRole("alert")).toHaveTextContent("Unable to load customers.");
    await press(user, "Try again");
    await waitFor(() => expect(names()).toHaveLength(3));
  });

  it("says when there is nobody yet", async () => {
    people = [];
    await open();
    expect(screen.getByText("No customers yet.")).toBeInTheDocument();
  });
});

describe("the chosen customer", () => {
  it("shows what they owe, oldest first, what they buy and what they paid", async () => {
    const user = await open();
    await user.click(rows()[1]);
    const shown = panel("Balaji Pharmacy");
    expect(shown.getByText("₹8,000")).toBeInTheDocument();
    expect(shown.getByText("owed on 2 bills")).toBeInTheDocument();
    const [unpaid, buys, paid] = shown.getAllByRole("list").map((list) => within(list).getAllByRole("listitem"));
    expect(unpaid.map((li) => li.querySelector(".code").textContent)).toEqual(["AH-1", "AH-2"]);
    expect(unpaid[0]).toHaveTextContent(/₹5,000.*100 days/);
    expect(buys.map((li) => li.textContent)).toEqual([
      "CETIRIZINE40 units on 1 bill₹12.50less 5%",
      "AMOXICILLIN20 units on 2 bills₹20.00",
    ]);
    expect(paid.map((li) => li.querySelector(".code").textContent)).toEqual(["AH-3"]);
    expect(shown.getByRole("link", { name: "Call 9800000020" })).toHaveAttribute("href", "tel:9800000020");
    expect(shown.getByText("21B-7")).toBeInTheDocument();
  });

  it("offers no call without a phone number", async () => {
    await open();
    const shown = panel("Apollo Pharmacy");
    expect(shown.queryByRole("link", { name: /^Call/ })).toBeNull();
    expect(shown.getByText("owed, all paid up")).toBeInTheDocument();
    expect(shown.getAllByText("Not set")).toHaveLength(3);
  });

  it("marks a bill paid on the day that was picked, here and in the totals", async () => {
    const user = await open();
    await user.click(rows()[1]);
    await press(user, "Mark AH-1 paid");
    await press(user, "Mark as paid");
    const today = getTodayDateInputValue();
    expect(invoicesApi.update).toHaveBeenCalledWith("id-AH-1", { status: "paid", paidAt: today });
    await waitFor(() => expect(figures(1).at(-1)).toBe("₹3,000for 20 days"));
    expect(panel("Balaji Pharmacy").getByText("owed on 1 bill")).toBeInTheDocument();
    expect(screen.queryByText("Over 90 days")).toBeNull();
    expect(invoicesApi.listAll).toHaveBeenCalledTimes(1);
  });

  it("keeps the question open when the bill could not be marked paid", async () => {
    invoicesApi.update.mockRejectedValueOnce(new Error("Unable to save the bill."));
    const user = await open();
    await user.click(rows()[1]);
    await press(user, "Mark AH-1 paid");
    await press(user, "Mark as paid");
    expect(await screen.findByText("Unable to save the bill.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark as paid" })).toBeEnabled();
    expect(figures(1).at(-1)).toBe("₹8,000for 100 days");
  });

  it("starts a new sale for them, and Back finds the list as it was", async () => {
    const user = await open();
    await press(user, "Owing 1");
    await user.selectOptions(screen.getByLabelText("Sort by"), "Owes most");
    await user.click(panel("Balaji Pharmacy").getByRole("link", { name: "New sale" }));
    expect(address).toBe("/invoices/new");
    expect(state).toEqual({ fromList: true, customer: "c2" });

    act(() => goBack());
    await waitFor(() => expect(names()).toEqual(["Balaji Pharmacy"]));
    expect(screen.getByRole("button", { name: "Owing 1" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Sort by")).toHaveValue("owes");
  });

  it("comes back to the same customer from one of their bills", async () => {
    const user = await open();
    await user.click(rows()[1]);
    await user.click(panel("Balaji Pharmacy").getByRole("link", { name: /AH-3/ }));
    expect(address).toBe("/invoices/id-AH-3/preview");
    expect(state).toEqual({ fromList: true });
    act(() => goBack());
    expect(await screen.findByRole("article", { name: "Balaji Pharmacy" })).toBeInTheDocument();
  });

  it("is deleted only after a yes, which says what happens to the bills", async () => {
    const user = await open();
    await user.click(rows()[1]);
    await press(user, "Delete this customer");
    const ask = within(screen.getByRole("dialog", { name: "Delete this customer?" }));
    expect(ask.getByText(/The 3 bills you made for them stay.*They still owe ₹8,000/)).toBeInTheDocument();
    await user.click(ask.getByRole("button", { name: "Keep it" }));
    expect(customersApi.remove).not.toHaveBeenCalled();
    await press(user, "Delete this customer");
    await press(user, "Delete customer");
    expect(customersApi.remove).toHaveBeenCalledWith("c2");
    await waitFor(() => expect(names()).toEqual(["Apollo Pharmacy", "Care Chemist"]));
  });
});

describe("the form", () => {
  it("adds a customer and shows them", async () => {
    const user = await open();
    await press(user, "Add customer");
    expect(address).toBe("/customers/new");
    await user.type(screen.getByLabelText("Shop name"), "Dhanvantari Medicos");
    await user.type(screen.getByLabelText("Address"), "7 Sample Market");
    await user.type(screen.getByLabelText("GSTIN"), "06ccccc0000c1z5");
    await user.type(screen.getByLabelText("Drug licence 1"), "20b-5");
    await user.click(within(screen.getByRole("form")).getByRole("button", { name: "Add customer" }));
    await waitFor(() => expect(address).toBe("/customers"));
    expect(customersApi.create).toHaveBeenCalledWith({
      name: "Dhanvantari Medicos",
      address: "7 Sample Market",
      contact: undefined,
      gstin: "06CCCCC0000C1Z5",
      dlNo: "20B-5",
    });
    expect(panel("Dhanvantari Medicos").getByText("owed, no bills yet")).toBeInTheDocument();
    expect(names()).toContain("Dhanvantari Medicos");
  });

  it("edits several drug licences", async () => {
    const user = await open("/customers/c2/edit");
    expect(screen.getByLabelText("Drug licence 2")).toHaveValue("21B-7");
    await press(user, "Add another licence");
    expect(screen.getByLabelText("Drug licence 3")).toHaveFocus();
    await user.keyboard("20b-8");
    await press(user, "Remove drug licence 1");
    await press(user, "Save changes");
    await waitFor(() => expect(address).toBe("/customers"));
    expect(customersApi.update).toHaveBeenCalledWith("c2", expect.objectContaining({ dlNo: "21B-7, 20B-8" }));
    expect(panel("Balaji Pharmacy").getByText("20B-8")).toBeInTheDocument();
  });

  it("marks what is wrong and sends nothing", async () => {
    const user = await open("/customers/c2/edit");
    await user.clear(screen.getByLabelText("Shop name"));
    await user.clear(screen.getByLabelText("Phone"));
    await press(user, "Save changes");
    expect(screen.getByText("Customer name is required.")).toBeInTheDocument();
    expect(screen.getByText("A saved phone number can be changed, but not removed.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Shop name")).toHaveFocus());
    expect(customersApi.update).not.toHaveBeenCalled();
  });

  it("stays open with everything typed when saving fails", async () => {
    customersApi.update.mockRejectedValueOnce(new Error("That licence belongs to another customer."));
    const user = await open("/customers/c2/edit");
    await user.type(screen.getByLabelText("Shop name"), " 2");
    await press(user, "Save changes");
    expect(await screen.findByText("That licence belongs to another customer.")).toBeInTheDocument();
    expect(screen.getByLabelText("Shop name")).toHaveValue("Balaji Pharmacy 2");
  });

  it("asks before leaving once something was typed, but not for an empty licence box", async () => {
    const user = await open("/customers/c2/edit");
    await press(user, "Add another licence");
    await press(user, "Cancel");
    await waitFor(() => expect(address).toBe("/customers"));

    await press(user, "Edit this customer");
    await user.type(screen.getByLabelText("Address"), "!");
    await user.click(rows()[0]);
    expect(screen.getByRole("heading", { name: "Leave this form?" })).toBeInTheDocument();
    await press(user, "Discard changes");
    await waitFor(() => expect(address).toBe("/customers"));
    expect(screen.getByRole("article", { name: "Apollo Pharmacy" })).toBeInTheDocument();
  });

  it("goes to the list from an address that leads nowhere", async () => {
    await open("/customers/gone/edit");
    expect(await screen.findByText("That customer no longer exists.")).toBeInTheDocument();
    await waitFor(() => expect(address).toBe("/customers"));
  });
});

describe("on a phone", () => {
  beforeEach(() => widths(PHONE));

  it("opens a customer over the list, and Back closes them", async () => {
    const user = await open();
    expect(screen.queryByRole("article")).toBeNull();
    await user.click(rows()[1]);
    expect(address).toBe("/customers?view=people.c2");
    expect(panel("Balaji Pharmacy").getByText("owed on 2 bills")).toBeInTheDocument();
    act(() => goBack());
    expect(screen.queryByRole("article")).toBeNull();
    expect(address).toBe("/customers");
  });

  it("comes back to the open customer, over the same list, from a bill", async () => {
    const user = await open();
    await press(user, "Owing 1");
    await user.click(rows()[0]);
    await user.click(screen.getByRole("link", { name: /AH-1/ }));
    expect(address).toBe("/invoices/id-AH-1/preview");
    act(() => goBack());
    expect(await screen.findByRole("article", { name: "Balaji Pharmacy" })).toBeInTheDocument();
    expect(address).toBe("/customers?view=people.c2");
    expect(names()).toEqual(["Balaji Pharmacy"]);
    act(() => goBack());
    expect(address).toBe("/customers");
    expect(names()).toEqual(["Balaji Pharmacy"]);
  });

  it("closes the payment question before the customer under it", async () => {
    const user = await open("/customers?view=people.c2");
    await press(user, "Mark AH-1 paid");
    const sheet = screen.getByRole("dialog", { name: "Customer" });
    expect(within(sheet).getByRole("button", { name: "Mark as paid" })).toBeInTheDocument();
    act(() => sheet.dispatchEvent(new Event("cancel", { cancelable: true })));
    expect(screen.queryByRole("button", { name: "Mark as paid" })).toBeNull();
    expect(screen.getByRole("article", { name: "Balaji Pharmacy" })).toBeInTheDocument();
  });

  it("puts a new customer in the place of the form", async () => {
    const user = await open();
    await press(user, "Customer");
    await user.type(screen.getByLabelText("Shop name"), "Dhanvantari Medicos");
    await user.type(screen.getByLabelText("Address"), "7 Sample Market");
    await press(user, "Add customer");
    await waitFor(() => expect(address).toBe("/customers?view=people.new"));
    expect(screen.getByRole("article", { name: "Dhanvantari Medicos" })).toBeInTheDocument();
    act(() => goBack());
    expect(address).toBe("/customers");
  });
});
