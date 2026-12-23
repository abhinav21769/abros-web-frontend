import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useEffect } from "react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import Inventory from "../../pages/Inventory";
import { ToastProvider } from "../../context/ToastContext";
import { ledgerApi, medicinesApi } from "../../api/client";
import { toDateInputValue } from "../../utils/dateUtils";

vi.mock("../../api/client", () => ({
  medicinesApi: { listAll: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
  ledgerApi: { list: vi.fn() },
}));

const inDays = (days) => new Date(Date.now() + days * 86400000).toISOString();
const batch = (batchNumber, days, quantity, extra = {}) => ({
  _id: `id-${batchNumber}`,
  batchNumber,
  expiryDate: inDays(days),
  quantity,
  mrp: 100,
  rate: 60,
  ptr: 76.2,
  ...extra,
});
const medicine = (id, name, batches, extra = {}) => ({
  _id: id,
  name,
  packagingType: "10x10",
  manufacturer: "Example Pharma",
  gstRate: 12,
  hsn: "3004",
  mrp: 100,
  rate: 60,
  batches,
  ...extra,
});

let server;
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
  useEffect(() => {
    address = location.pathname + location.search;
    goBack = () => navigate(-1);
  });
  return null;
}

const open = async (path = "/inventory", before = []) => {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[...before, path]}>
      <ToastProvider>
        <Probe />
        <Routes>
          <Route path="inventory/*" element={<Inventory />} />
          <Route path="*" element={<p>Another page</p>} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
  await waitFor(() => expect(screen.queryByText("Loading your stock…")).toBeNull());
  return user;
};

const rows = () => [...document.querySelectorAll(".stock-row")];
const names = () => rows().map((row) => row.querySelector("b").textContent);
const panel = (name) => within(screen.getByRole("article", { name }));
const press = (user, name) => user.click(screen.getByRole("button", { name }));
const setDate = (days) =>
  fireEvent.change(screen.getByLabelText("Expires on"), {
    target: { value: toDateInputValue(inDays(days)) },
  });
const sent = () => medicinesApi.update.mock.calls.at(-1);

beforeEach(() => {
  widths(WIDE);
  server = [
    medicine("m1", "AMOXICILLIN", [
      batch("AMX-2", 500, 300),
      batch("AMX-1", 90, 50),
      batch("AMX-0", -20, 12),
    ]),
    medicine("m2", "CETIRIZINE", [batch("CTZ-1", 400, 80, { ptr: 60 })], { manufacturer: "Sample Labs" }),
    medicine("m3", "BUDESONIDE", [batch("BUD-1", 300, 0)]),
  ];
  medicinesApi.listAll.mockImplementation(async () => server);
  medicinesApi.get.mockImplementation(async (id) => {
    const found = server.find((item) => item._id === id);
    if (!found) throw new Error("Medicine not found.");
    return { data: found };
  });
  medicinesApi.update.mockImplementation(async (id, body) => {
    server = server.map((item) => (item._id === id ? { ...item, ...body } : item));
    return { message: "Medicine updated.", data: server.find((item) => item._id === id) };
  });
  medicinesApi.create.mockImplementation(async ({ batchNumber, expiryDate, quantity, mrp, rate, ptr, ...details }) => ({
    message: "Medicine added.",
    data: { _id: "new", ...details, batches: [{ _id: "b", batchNumber, expiryDate, quantity, mrp, rate, ptr }] },
  }));
  medicinesApi.remove.mockResolvedValue({ message: "Medicine deleted." });
  ledgerApi.list.mockResolvedValue({ data: { items: [] } });
});

afterEach(() => widths([]));

describe("the list", () => {
  it("shows what can be sold, and says what has expired, run low or run out", async () => {
    await open();
    expect(names()).toEqual(["AMOXICILLIN", "BUDESONIDE", "CETIRIZINE"]);
    expect(rows().map((row) => row.querySelector(".stock-units").textContent)).toEqual([
      "35012 expired",
      "0Out of stock",
      "80Low",
    ]);
    const total = within(screen.getByRole("region", { name: "Value of this stock" }));
    expect(total.getByText("₹26,520")).toBeInTheDocument();
    expect(total.getByText("₹3,000")).toBeInTheDocument();
    expect(total.getByText("₹720")).toBeInTheDocument();
  });

  it("filters, searches and sorts without asking the server again", async () => {
    const user = await open();
    await press(user, "Low 1");
    expect(names()).toEqual(["CETIRIZINE"]);
    expect(screen.getByText("₹4,800")).toBeInTheDocument();
    await press(user, "All 3");

    await user.type(screen.getByRole("searchbox"), "amx-1");
    expect(names()).toEqual(["AMOXICILLIN"]);
    await user.type(screen.getByRole("searchbox"), "zzz");
    expect(screen.getByText("No medicines match.")).toBeInTheDocument();
    await press(user, "Show all medicines");
    expect(names()).toHaveLength(3);

    await user.selectOptions(screen.getByLabelText("Sort by"), "Least stock");
    expect(names()).toEqual(["BUDESONIDE", "CETIRIZINE", "AMOXICILLIN"]);
    expect(medicinesApi.listAll).toHaveBeenCalledTimes(1);
  });

  it("pages twenty at a time", async () => {
    server = Array.from({ length: 23 }, (_, i) => medicine(`x${i}`, `MED ${i}`, [batch(`X${i}`, 400, 10)]));
    const user = await open();
    expect(rows()).toHaveLength(20);
    const start = document.querySelector(".stock-top").previousElementSibling;
    start.getBoundingClientRect = () => ({ top: -600 });
    await press(user, /next/i);
    expect(names()).toEqual(["MED 20", "MED 21", "MED 22"]);
    expect(start.scrollIntoView.mock.contexts).toEqual([start]);
  });

  it("says when the stock could not be loaded, and tries again", async () => {
    medicinesApi.listAll.mockRejectedValueOnce(new Error("Unable to load medicines."));
    const user = await open();
    expect(screen.getByRole("alert")).toHaveTextContent("Unable to load medicines.");
    expect(screen.queryByText("This medicine is no longer in your inventory.")).toBeNull();
    await press(user, "Try again");
    await waitFor(() => expect(names()).toHaveLength(3));
  });

  it("says when there is nothing yet", async () => {
    server = [];
    await open();
    expect(screen.getByText("No medicines yet.")).toBeInTheDocument();
  });
});

describe("the chosen medicine", () => {
  it("shows the first one, its batches by expiry, and which of them sells first", async () => {
    await open();
    const shown = panel("AMOXICILLIN");
    expect(shown.getByText("350")).toBeInTheDocument();
    const batches = shown.getAllByRole("button", { name: /^Edit batch/ }).map((b) => b.closest("li"));
    expect(batches.map((li) => li.querySelector(".code").textContent)).toEqual(["AMX-0", "AMX-1", "AMX-2"]);
    expect(batches[0]).toHaveTextContent(/Expired \d/);
    expect(batches[1]).toHaveTextContent("Sells first");
    expect(shown.getAllByText("Sells first")).toHaveLength(1);
  });

  it("lists what last came in and went out", async () => {
    ledgerApi.list.mockResolvedValue({
      data: {
        items: [
          { _id: "1", type: "sale", quantityChange: -12, referenceType: "invoice", referenceLabel: "AH-2026-0009", createdAt: inDays(-1) },
          { _id: "2", type: "adjustment", quantityChange: 30, referenceType: "medicine", referenceLabel: "AMOXICILLIN", createdAt: inDays(-2) },
        ],
      },
    });
    await open();
    expect(await screen.findByText("AH-2026-0009")).toBeInTheDocument();
    expect(screen.getByText("−12")).toBeInTheDocument();
    expect(screen.getByText("Changed by hand")).toBeInTheDocument();
    expect(screen.getByText("+30")).toBeInTheDocument();
    expect(ledgerApi.list).toHaveBeenCalledWith({ medicine: "m1", limit: 5 });
  });

  it("follows the arrow keys", async () => {
    const user = await open();
    rows()[0].focus();
    await user.keyboard("{ArrowDown}");
    expect(rows()[1]).toHaveFocus();
    expect(panel("BUDESONIDE").getByText("units you can sell")).toBeInTheDocument();
  });

  it("is deleted only after a yes", async () => {
    const user = await open();
    await press(user, "Delete this medicine");
    const ask = within(screen.getByRole("dialog", { name: "Delete this medicine?" }));
    expect(ask.getByText(/All 3 batches are deleted with it, and 362 units leave your stock/)).toBeInTheDocument();
    await user.click(ask.getByRole("button", { name: "Keep it" }));
    expect(medicinesApi.remove).not.toHaveBeenCalled();

    await press(user, "Delete this medicine");
    await press(user, "Delete medicine");
    expect(medicinesApi.remove).toHaveBeenCalledWith("m1");
    await waitFor(() => expect(names()).toEqual(["BUDESONIDE", "CETIRIZINE"]));
  });
});

describe("batches", () => {
  it("adds one to what the server holds now", async () => {
    const user = await open();
    await press(user, "Add a batch");
    expect(address).toBe("/inventory/m1/batches/new");

    // Sold from while the form is open.
    server = server.map((item) =>
      item._id === "m1" ? { ...item, batches: item.batches.map((b) => ({ ...b, quantity: 1 })) } : item,
    );
    await user.type(screen.getByLabelText("Batch number"), " AMX-9 ");
    setDate(600);
    await user.type(screen.getByLabelText("Units"), "200");
    expect(within(screen.getByRole("form")).getByText("₹76.20")).toBeInTheDocument();
    await press(user, "Save batch");

    await waitFor(() => expect(address).toBe("/inventory"));
    const [id, { batches }] = sent();
    expect(id).toBe("m1");
    expect(batches.map((b) => b.quantity)).toEqual([1, 1, 1, 200]);
    expect(batches[3]).toMatchObject({ batchNumber: "AMX-9", mrp: 100, rate: 60, ptr: 76.2 });
    expect(panel("AMOXICILLIN").getByText("AMX-9")).toBeInTheDocument();
  });

  it("marks what is missing and sends nothing", async () => {
    const user = await open();
    await press(user, "Add a batch");
    await user.type(screen.getByLabelText("Batch number"), "amx-1");
    await press(user, "Save batch");
    expect(screen.getByText("This medicine already has a batch with this number.")).toBeInTheDocument();
    expect(screen.getByText("Number of units is required.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Batch number")).toHaveFocus());
    expect(medicinesApi.get).not.toHaveBeenCalled();
  });

  it("changes a price without undoing a sale made meanwhile", async () => {
    const user = await open();
    await press(user, "Edit batch AMX-1");
    expect(address).toBe("/inventory/m1/batches/1/edit");
    server = [{ ...server[0], batches: [batch("AMX-1", 90, 44), batch("AMX-2", 500, 300)] }, ...server.slice(1)];

    await user.clear(screen.getByLabelText("Purchase rate"));
    await user.type(screen.getByLabelText("Purchase rate"), "55");
    await press(user, "Save changes");
    await waitFor(() => expect(medicinesApi.update).toHaveBeenCalled());
    const { batches } = sent()[1];
    expect(batches).toHaveLength(2);
    expect(batches[0]).toMatchObject({ _id: "id-AMX-1", quantity: 44, rate: 55 });
    expect(batches[1]).toMatchObject({ batchNumber: "AMX-2", quantity: 300, rate: 60 });
  });

  it("changes the units when they were typed", async () => {
    const user = await open();
    await press(user, "Edit batch AMX-1");
    await user.clear(screen.getByLabelText("Units"));
    await user.type(screen.getByLabelText("Units"), "45");
    await press(user, "Save changes");
    await waitFor(() => expect(sent()[1].batches[1].quantity).toBe(45));
  });

  it("says that saving changes a PTR that is not 23.8% below MRP", async () => {
    await open("/inventory/m2/batches/0/edit");
    expect(screen.getByText("₹76.20, was ₹60.00")).toBeInTheDocument();
  });

  it("stops when the batch is gone from the server", async () => {
    const user = await open();
    await press(user, "Edit batch AMX-1");
    server = [{ ...server[0], batches: [batch("AMX-2", 500, 300)] }, ...server.slice(1)];
    await press(user, "Save changes");
    expect(await screen.findByText(/This batch is no longer there/)).toBeInTheDocument();
    expect(medicinesApi.update).not.toHaveBeenCalled();
    await waitFor(() => expect(address).toBe("/inventory"));
    expect(medicinesApi.listAll).toHaveBeenCalledTimes(2);
  });

  it("deletes one from inside its form, after a yes", async () => {
    const user = await open("/inventory", ["/elsewhere"]);
    await press(user, "Edit batch AMX-0");
    await press(user, "Delete this batch");
    expect(screen.getByText(/Its 12 units leave your stock/)).toBeInTheDocument();
    await press(user, "Delete batch");
    await waitFor(() =>
      expect(sent()[1].batches.map((b) => b.batchNumber)).toEqual(["AMX-2", "AMX-1"]),
    );
    await waitFor(() => expect(address).toBe("/inventory"));
    // It was the last in the list, so its address now leads nowhere.
    await act(() => new Promise((done) => setTimeout(done, 50)));
    expect(address).toBe("/inventory");
    expect(screen.queryByText("That batch no longer exists.")).toBeNull();
  });

  it("does not offer to delete the only one", async () => {
    await open("/inventory/m2/batches/0/edit");
    expect(screen.queryByRole("button", { name: "Delete this batch" })).toBeNull();
    expect(screen.getByText(/This is the only batch/)).toBeInTheDocument();
  });

  it("keeps the stock of a medicine saved before batches existed", async () => {
    server = [medicine("old", "OLD STOCK", [], { batchNumber: "B-1", quantity: 70, expiryDate: inDays(300), ptr: 76.2 })];
    const user = await open();
    expect(panel("OLD STOCK").getByText("70")).toBeInTheDocument();
    await press(user, "Add a batch");
    await user.type(screen.getByLabelText("Batch number"), "B-2");
    setDate(600);
    await user.type(screen.getByLabelText("Units"), "5");
    await press(user, "Save batch");
    await waitFor(() => expect(sent()[1].batches.map((b) => b.quantity)).toEqual([70, 5]));
  });
});

describe("medicines", () => {
  it("adds one with its first batch and shows it", async () => {
    const user = await open();
    await press(user, "Add medicine");
    expect(address).toBe("/inventory/new");
    await user.type(screen.getByLabelText("Name"), "DOMPERIDONE");
    await user.type(screen.getByLabelText("Pack"), "10x10");
    await user.type(screen.getByLabelText("Batch number"), "DOM-1");
    setDate(700);
    await user.type(screen.getByLabelText("Units"), "25");
    await user.type(screen.getByLabelText("MRP"), "50");
    await user.type(screen.getByLabelText("Purchase rate"), "20");
    await user.click(within(screen.getByRole("form")).getByRole("button", { name: "Add medicine" }));

    await waitFor(() => expect(address).toBe("/inventory"));
    expect(medicinesApi.create.mock.calls[0][0]).toMatchObject({
      name: "DOMPERIDONE",
      batchNumber: "DOM-1",
      quantity: 25,
      mrp: 50,
      rate: 20,
      ptr: 38.1,
      gstRate: 5,
    });
    expect(names()).toContain("DOMPERIDONE");
    expect(panel("DOMPERIDONE").getByText("25")).toBeInTheDocument();
  });

  it("loads the whole list when one was added without it", async () => {
    medicinesApi.listAll.mockRejectedValueOnce(new Error("Unable to load medicines."));
    const user = await open("/inventory/new");
    await user.type(screen.getByLabelText("Name"), "DOMPERIDONE");
    await user.type(screen.getByLabelText("Pack"), "10x10");
    setDate(700);
    await user.type(screen.getByLabelText("MRP"), "50");
    await user.type(screen.getByLabelText("Purchase rate"), "20");
    server = [...server, medicine("new", "DOMPERIDONE", [batch("DOM-1", 700, 0)])];
    await user.click(within(screen.getByRole("form")).getByRole("button", { name: "Add medicine" }));
    await waitFor(() => expect(names()).toHaveLength(4));
    expect(panel("DOMPERIDONE").getByText("units you can sell")).toBeInTheDocument();
  });

  it("edits the details and leaves the batches alone", async () => {
    server[0].gstRate = 0;
    const user = await open("/inventory/m1/edit");
    expect(screen.getByLabelText("GST")).toHaveValue("0");
    expect(screen.queryByLabelText("MRP")).toBeNull();
    await user.clear(screen.getByLabelText("Maker"));
    await user.type(screen.getByLabelText("Maker"), "Demo Labs");
    await press(user, "Save changes");
    await waitFor(() => expect(address).toBe("/inventory"));
    expect(sent()).toEqual([
      "m1",
      { name: "AMOXICILLIN", packagingType: "10x10", manufacturer: "Demo Labs", gstRate: 0, hsn: "3004", description: "" },
    ]);
  });

  it("stays open with everything typed when saving fails", async () => {
    medicinesApi.update.mockRejectedValueOnce(new Error("Unable to save."));
    const user = await open("/inventory/m1/edit");
    await user.type(screen.getByLabelText("Name"), " 500");
    await press(user, "Save changes");
    expect(await screen.findByText("Unable to save.")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("AMOXICILLIN 500");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
  });
});

describe("leaving a form", () => {
  it("asks first when something was typed, and not otherwise", async () => {
    const user = await open();
    await press(user, "Edit medicine");
    await user.click(rows()[2]);
    expect(panel("CETIRIZINE").getByText("80")).toBeInTheDocument();
    expect(address).toBe("/inventory");

    await press(user, "Edit medicine");
    await user.type(screen.getByLabelText("Name"), " 10");
    await user.click(rows()[0]);
    expect(screen.getByRole("heading", { name: "Leave this form?" })).toBeInTheDocument();
    await press(user, "Keep editing");
    expect(screen.getByLabelText("Name")).toHaveValue("CETIRIZINE 10");

    await press(user, "Cancel");
    await press(user, "Discard changes");
    await waitFor(() => expect(address).toBe("/inventory"));
    expect(panel("CETIRIZINE").getByText("80")).toBeInTheDocument();
  });

  it("goes to the list from an address that leads nowhere", async () => {
    await open("/inventory/gone/edit");
    expect(await screen.findByText("That medicine no longer exists.")).toBeInTheDocument();
    await waitFor(() => expect(address).toBe("/inventory"));
  });

  it("goes to the list from a batch that is no longer there", async () => {
    await open("/inventory/m1/batches/9/edit");
    expect(await screen.findByText("That batch no longer exists.")).toBeInTheDocument();
    await waitFor(() => expect(address).toBe("/inventory"));
  });
});

describe("on a phone", () => {
  beforeEach(() => widths(PHONE));

  it("opens a medicine over the list, and Back closes it", async () => {
    const user = await open();
    expect(screen.queryByRole("article")).toBeNull();
    await user.click(rows()[0]);
    expect(address).toBe("/inventory?view=stock.m1");
    expect(panel("AMOXICILLIN").getByText("350")).toBeInTheDocument();
    act(() => goBack());
    expect(screen.queryByRole("article")).toBeNull();
    expect(address).toBe("/inventory");
  });

  it("returns from a form to the medicine it belongs to", async () => {
    const user = await open();
    await user.click(rows()[0]);
    await press(user, "Edit batch AMX-1");
    expect(address).toBe("/inventory/m1/batches/1/edit?view=stock.m1");
    await press(user, "Save changes");
    await waitFor(() => expect(address).toBe("/inventory?view=stock.m1"));
    expect(panel("AMOXICILLIN").getByText("350")).toBeInTheDocument();
  });

  it("shows a new medicine in place of the form, one step from the list", async () => {
    const user = await open();
    await press(user, "Medicine");
    await user.type(screen.getByLabelText("Name"), "DOMPERIDONE");
    await user.type(screen.getByLabelText("Pack"), "10x10");
    setDate(700);
    await user.type(screen.getByLabelText("MRP"), "50");
    await user.type(screen.getByLabelText("Purchase rate"), "20");
    await press(user, "Add medicine");
    await waitFor(() => expect(address).toBe("/inventory?view=stock.new"));
    await press(user, "Back to the list");
    await waitFor(() => expect(address).toBe("/inventory"));
  });

  it("stays in the app when the new medicine came from a pasted address", async () => {
    const user = await open("/inventory/new", ["/elsewhere"]);
    await user.type(screen.getByLabelText("Name"), "DOMPERIDONE");
    await user.type(screen.getByLabelText("Pack"), "10x10");
    setDate(700);
    await user.type(screen.getByLabelText("MRP"), "50");
    await user.type(screen.getByLabelText("Purchase rate"), "20");
    await press(user, "Add medicine");
    await waitFor(() => expect(address).toBe("/inventory?view=stock.new"));
    await press(user, "Back to the list");
    await waitFor(() => expect(address).toBe("/inventory"));
  });

  it("shows the reason inside a form that could not be loaded", async () => {
    medicinesApi.listAll.mockRejectedValueOnce(new Error("Unable to load medicines."));
    const user = await open("/inventory/m1/edit");
    const sheet = within(screen.getByRole("dialog", { name: "Medicine" }));
    expect(sheet.getByText("Unable to load medicines.")).toBeInTheDocument();
    await user.click(sheet.getByRole("button", { name: "Try again" }));
    expect(await screen.findByLabelText("Name")).toHaveValue("AMOXICILLIN");
  });
});
