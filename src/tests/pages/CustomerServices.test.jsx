import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useEffect } from "react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import CustomerServices from "../../pages/CustomerServices";
import { ToastProvider } from "../../context/ToastContext";
import { customersApi, customerServicesApi, invoicesApi } from "../../api/client";

vi.mock("../../api/client", () => ({
  SECTION_LOCKED: "SECTION_LOCKED",
  customerServicesApi: {
    unlock: vi.fn(),
    listAll: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  },
  customersApi: { listAll: vi.fn() },
  invoicesApi: { listAll: vi.fn() },
}));

const entry = (id, date, customerName, amount, remarks) => ({
  _id: id,
  date: `${date}T00:00:00+05:30`,
  createdAt: `${date}T12:00:00+05:30`,
  customerName,
  amount,
  remarks,
});
const lockedError = () =>
  Object.assign(new Error("Customer Services is locked."), { code: "SECTION_LOCKED" });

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
  return <Link to="/other">Leave</Link>;
}

const show = (at = "/customer-services") => {
  render(
    <MemoryRouter initialEntries={[at]}>
      <ToastProvider>
        <Probe />
        <Routes>
          <Route path="customer-services/*" element={<CustomerServices />} />
          <Route path="*" element={<p>Another page</p>} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
  return userEvent.setup();
};
const unlock = async (user) => {
  await user.type(screen.getByLabelText("Password"), "secret{Enter}");
  await waitFor(() => expect(screen.queryByLabelText("Password")).toBeNull());
  await waitFor(() => expect(screen.queryByText("Loading entries…")).toBeNull());
};
const open = async (at) => {
  const user = show(at);
  await unlock(user);
  return user;
};

const rows = () => [...document.querySelectorAll(".ledger-row")];
const texts = () =>
  rows().map((row) => [".lines-name", ".lines-figure"].map((part) => row.querySelector(part).textContent).join(" "));
const headings = () =>
  [...document.querySelectorAll(".given-heading")].map((heading) =>
    [".lines-name", ".given-remarks", ".lines-figure"].map((part) => heading.querySelector(part).textContent).join(" "),
  );
const total = () => within(screen.getByRole("region", { name: "Given in all" }));
const panel = (name) => within(screen.getByRole("article", { name }));
const button = (name) => screen.getByRole("button", { name });
const press = (user, name) => user.click(button(name));
const lockScreen = () => screen.findByLabelText("Password");
const fill = async (user, fields) => {
  for (const [label, value] of Object.entries(fields)) {
    await user.clear(screen.getByLabelText(label));
    await user.type(screen.getByLabelText(label), value);
  }
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T10:00:00+05:30") });
  widths(WIDE);
  Element.prototype.scrollIntoView = vi.fn();
  customerServicesApi.unlock.mockResolvedValue({ data: { token: "pass", expiresIn: "30m" } });
  customerServicesApi.listAll.mockResolvedValue([
    entry("e1", "2026-12-19", "City Care", 1400, "Wall calendar"),
    entry("e2", "2026-11-06", "Apollo", 3800, "Diwali hamper"),
    entry("e3", "2026-11-05", "City Care", 6200, "Diwali hamper"),
    entry("e4", "2025-10-17", "city care", 5500, "Diwali hamper"),
    entry("e5", "2025-10-17", "Nursing Home", 700.5, ""),
  ]);
  customersApi.listAll.mockResolvedValue([
    { _id: "c1", name: "City Care" },
    { _id: "c2", name: "Apollo" },
    { _id: "c3", name: "Apollo" },
    { _id: "c4", name: "Zenith" },
  ]);
  invoicesApi.listAll.mockResolvedValue([
    { _id: "i1", customer: { _id: "c1" }, invoiceDate: "2026-12-01T00:00:00+05:30", total: 9000, status: "paid", items: [] },
    { _id: "i2", customer: { _id: "c1" }, invoiceDate: "2025-10-01T00:00:00+05:30", total: 500, status: "paid", items: [] },
  ]);
});

afterEach(() => {
  vi.useRealTimers();
  widths([]);
  delete Element.prototype.scrollIntoView;
});

describe("the lock", () => {
  it("asks for the password before it loads anything", async () => {
    const user = show();
    expect(screen.getByLabelText("Password")).toHaveFocus();
    await press(user, "Unlock");
    expect(screen.getByText("Password is required.")).toBeInTheDocument();
    [customerServicesApi.unlock, customerServicesApi.listAll, customersApi.listAll, invoicesApi.listAll].forEach(
      (call) => expect(call).not.toHaveBeenCalled(),
    );
  });

  it("stays closed on a wrong password", async () => {
    customerServicesApi.unlock.mockRejectedValue(new Error("Incorrect Customer Services password."));
    const user = show();
    await user.type(screen.getByLabelText("Password"), "wrong{Enter}");
    expect(await screen.findByText("Incorrect Customer Services password.")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(button("Unlock")).toBeEnabled();
    expect(customerServicesApi.listAll).not.toHaveBeenCalled();
  });

  it("uses what the password gave, and keeps it nowhere else", async () => {
    await open();
    expect(customerServicesApi.unlock).toHaveBeenCalledWith("secret");
    expect(customerServicesApi.listAll.mock.calls).toEqual([["pass"]]);
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toMatch(/pass|secret/);
  });

  it("closes again when the page is left, and when Lock is pressed", async () => {
    const user = await open();
    await user.click(screen.getByText("Leave"));
    expect(screen.getByText("Another page")).toBeInTheDocument();
    act(() => goBack());
    expect(await lockScreen()).toBeInTheDocument();
    expect(screen.queryByText("Diwali hamper")).toBeNull();
    await unlock(user);
    await press(user, "Lock this page");
    expect(await lockScreen()).toBeInTheDocument();
    expect(screen.getByText(/It locks again when you leave it/)).toBeInTheDocument();
  });

  it("asks before an entry that is not saved is locked away, and does not come back to it", async () => {
    const user = await open();
    await press(user, "Add entry");
    await fill(user, { Remarks: "Sweets" });
    await press(user, "Lock this page");
    await press(user, "Keep editing");
    expect(screen.getByLabelText("Remarks")).toHaveValue("Sweets");
    await press(user, "Lock this page");
    await press(user, "Discard changes");
    expect(await lockScreen()).toBeInTheDocument();
    await waitFor(() => expect(address).toBe("/customer-services"));
    await unlock(user);
    expect(screen.queryByLabelText("Remarks")).toBeNull();
  });
});

describe("when the password runs out", () => {
  it("closes by itself", async () => {
    customerServicesApi.unlock.mockResolvedValue({ data: { token: "pass", expiresIn: "0m" } });
    const user = show();
    await user.type(screen.getByLabelText("Password"), "secret{Enter}");
    expect(await screen.findByText(/The page locked itself after a while/)).toBeInTheDocument();
    expect(screen.queryByText("Diwali hamper")).toBeNull();
  });

  it("closes after the computer slept past it, and no sooner", async () => {
    await open();
    vi.setSystemTime(new Date("2026-12-23T10:29:00+05:30"));
    fireEvent.focus(window);
    expect(rows()).toHaveLength(5);
    vi.setSystemTime(new Date("2026-12-23T10:31:00+05:30"));
    fireEvent.focus(window);
    expect(await lockScreen()).toBeInTheDocument();
  });

  it("closes when the server does not take it any more", async () => {
    customerServicesApi.listAll.mockRejectedValue(lockedError());
    const user = show();
    await user.type(screen.getByLabelText("Password"), "secret{Enter}");
    expect(await screen.findByText(/The page locked itself/)).toBeInTheDocument();
  });

  it("keeps the new entry that could not be saved", async () => {
    customerServicesApi.create.mockRejectedValueOnce(lockedError());
    const user = await open();
    await press(user, "Add entry");
    await fill(user, { Customer: "Zenith", "Amount (₹)": "1200", Remarks: "Sweets" });
    await user.click(within(screen.getByRole("form")).getByRole("button", { name: "Add entry" }));
    expect(await screen.findByText(/The form you had open is kept/)).toBeInTheDocument();
    expect(screen.queryByText("Zenith")).toBeNull();

    customerServicesApi.unlock.mockResolvedValue({ data: { token: "pass 2", expiresIn: "30m" } });
    await unlock(user);
    expect(screen.getByLabelText("Customer")).toHaveValue("Zenith");
    expect(screen.getByLabelText("Amount (₹)")).toHaveValue(1200);
    // It still counts as unsaved.
    await press(user, "Cancel");
    await press(user, "Keep editing");
    customerServicesApi.create.mockResolvedValue({
      message: "Entry added successfully.",
      data: entry("e9", "2026-12-23", "Zenith", 1200, "Sweets"),
    });
    await user.click(within(screen.getByRole("form")).getByRole("button", { name: "Add entry" }));
    expect(await screen.findByText("Entry added successfully.")).toBeInTheDocument();
    expect(customerServicesApi.create).toHaveBeenLastCalledWith("pass 2", {
      customerName: "Zenith",
      amount: 1200,
      date: "2026-12-23",
      remarks: "Sweets",
    });

    // The next one starts empty.
    await press(user, "Add entry");
    expect(screen.getByLabelText("Customer")).toHaveValue("");
  });

  it("keeps the changes to an entry that was open", async () => {
    const user = await open();
    await press(user, "Edit entry");
    await fill(user, { Remarks: "Desk calendar" });
    vi.setSystemTime(new Date("2026-12-23T10:31:00+05:30"));
    fireEvent.focus(window);
    await lockScreen();
    await unlock(user);
    expect(await screen.findByRole("form", { name: "Edit City Care" })).toBeInTheDocument();
    expect(screen.getByLabelText("Remarks")).toHaveValue("Desk calendar");
    expect(screen.getByLabelText("Amount (₹)")).toHaveValue(1400);
  });
});

describe("the entries", () => {
  it("shows all of them under their months, with the years above", async () => {
    await open();
    expect(total().getByText("₹17,600.50")).toBeInTheDocument();
    expect(total().getByText("given to 3 customers since October 2025")).toBeInTheDocument();
    expect(total().getByRole("button", { name: "FY 2026-27, ₹11,400" })).toBeInTheDocument();
    expect(total().getByRole("button", { name: "FY 2025-26, ₹6,200.50" })).toBeInTheDocument();
    expect(headings()).toEqual([
      "December 2026 1 entry ₹1,400",
      "November 2026 2 entries ₹10,000",
      "October 2025 2 entries ₹6,200.50",
    ]);
    expect(texts()[1]).toBe("ApolloDiwali hamper ₹3,800");
    expect(rows()[4]).toHaveTextContent("No remarks");
    expect(screen.getByText("5 entries")).toBeInTheDocument();
  });

  it("goes by the month or the year that is picked", async () => {
    const user = await open();
    await press(user, "November 2026, ₹10,000");
    expect(total().getByText("₹10,000", { selector: ".figure" })).toBeInTheDocument();
    expect(total().getByText("given to 2 customers in November 2026")).toBeInTheDocument();
    expect(rows()).toHaveLength(2);
    expect(headings()).toEqual([]);
    await press(user, "FY 2025-26, ₹6,200.50");
    expect(headings()).toEqual(["October 2025 2 entries ₹6,200.50"]);
    await press(user, "FY 2025-26, ₹6,200.50");
    expect(rows()).toHaveLength(5);
    await press(user, "October 2025, ₹6,200.50");
    await press(user, "Show all years");
    expect(rows()).toHaveLength(5);
    expect(button("April 2026, ₹0")).toBeDisabled();
    expect(customerServicesApi.listAll).toHaveBeenCalledTimes(1);
  });

  it("finds them by name and remarks, and adds up what it finds", async () => {
    const user = await open();
    await user.type(screen.getByRole("searchbox"), "diwali city");
    expect(texts()).toEqual(["City CareDiwali hamper ₹6,200", "city careDiwali hamper ₹5,500"]);
    expect(total().getByText("given to 1 customer since October 2025")).toBeInTheDocument();
    expect(total().getByRole("button", { name: "FY 2026-27, ₹6,200" })).toBeInTheDocument();
    await user.type(screen.getByRole("searchbox"), " zzz");
    await press(user, "Show all entries");
    expect(rows()).toHaveLength(5);
  });

  it("puts them under their customers, who was given most first", async () => {
    const user = await open();
    await user.selectOptions(screen.getByLabelText("Sort by"), "By customer");
    expect(headings()).toEqual([
      "City Care 3 entries ₹13,100",
      "Apollo 1 entry ₹3,800",
      "Nursing Home 1 entry ₹700.50",
    ]);
    expect(texts()[0]).toBe("19 Dec 2026Wall calendar ₹1,400");
  });

  it("says when there are none, and when they do not load", async () => {
    customerServicesApi.listAll.mockRejectedValueOnce(new Error("No connection.")).mockResolvedValue([]);
    const user = await open();
    expect(screen.getByText("No connection.")).toBeInTheDocument();
    await press(user, "Try again");
    expect(await screen.findByText("No entries yet.")).toBeInTheDocument();
    expect(screen.queryByRole("region")).toBeNull();
  });
});

describe("the chosen entry", () => {
  it("shows everything its customer was given, beside what they were billed", async () => {
    const user = await open();
    const chosen = panel("City Care, 19 Dec 2026");
    expect(chosen.getByText("₹13,100")).toBeInTheDocument();
    expect(chosen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "19 Dec 2026Wall calendar₹1,400",
      "05 Nov 2026Diwali hamper₹6,200",
      "17 Oct 2025Diwali hamper₹5,500",
    ]);
    expect((await chosen.findByText("Billed, with GST")).parentElement).toHaveTextContent("₹9,000");
    expect(chosen.getByText("Given").parentElement).toHaveTextContent("₹7,600");

    // Another one of theirs is shown even when it is not of the picked month.
    await press(user, "November 2026, ₹10,000");
    await user.click(rows()[1]);
    await user.click(panel("City Care, 05 Nov 2026").getByRole("button", { name: /17 Oct 2025/ }));
    expect(panel("city care, 17 Oct 2025").getByText("₹5,500", { selector: ".figure" })).toBeInTheDocument();
    expect(rows()).toHaveLength(5);
  });

  it("does not compare with bills it cannot be sure of", async () => {
    const user = await open();
    await user.click(rows()[1]);
    expect(await panel("Apollo, 06 Nov 2026").findByText(/^More than one customer has this name/)).toBeInTheDocument();
    await user.click(rows()[4]);
    expect(panel("Nursing Home, 17 Oct 2025").getByText(/^No customer has this name/)).toBeInTheDocument();
  });

  it("works without the bills, and tries them again", async () => {
    invoicesApi.listAll.mockRejectedValueOnce(new Error("Too slow."));
    const user = await open();
    expect(await screen.findByText("The bills could not be loaded. Too slow.")).toBeInTheDocument();
    await press(user, "Try again");
    expect(await screen.findByText("₹9,000")).toBeInTheDocument();
    expect(customersApi.listAll).toHaveBeenCalledTimes(1);
  });

  it("is deleted after a question", async () => {
    customerServicesApi.remove.mockResolvedValue({ message: "Entry removed successfully." });
    const user = await open();
    await press(user, "Delete this entry");
    expect(screen.getByText(/₹1,400 to City Care on 19 Dec 2026. This cannot be undone./)).toBeInTheDocument();
    await press(user, "Keep it");
    expect(customerServicesApi.remove).not.toHaveBeenCalled();
    await press(user, "Delete this entry");
    await press(user, "Delete entry");
    expect(await screen.findByText("Entry removed successfully.")).toBeInTheDocument();
    expect(customerServicesApi.remove).toHaveBeenCalledWith("pass", "e1");
    expect(rows()).toHaveLength(4);
  });
});

describe("the form", () => {
  it("adds an entry for anyone, with what they were last given", async () => {
    customerServicesApi.create.mockResolvedValue({
      message: "Entry added successfully.",
      data: entry("e9", "2026-12-23", "New Clinic", 1200, "Sweets"),
    });
    const user = await open();
    await press(user, "November 2026, ₹10,000");
    await press(user, "Add entry");
    const form = within(screen.getByRole("form", { name: "New entry" }));
    expect([...document.querySelectorAll("datalist option")].map(({ value }) => value)).toEqual([
      "Apollo",
      "City Care",
      "Nursing Home",
      "Zenith",
    ]);
    await user.click(form.getByRole("button", { name: "Add entry" }));
    expect(form.getByText("Customer name is required.")).toBeInTheDocument();
    expect(form.getByText("Amount is required.")).toBeInTheDocument();
    expect(customerServicesApi.create).not.toHaveBeenCalled();

    await fill(user, { Customer: "CITY care" });
    expect(form.getByText("Last given 19 Dec 2026: Wall calendar, ₹1,400")).toBeInTheDocument();
    await fill(user, { Customer: " New Clinic ", "Amount (₹)": "1200", Remarks: "Sweets" });
    expect(form.queryByText(/^Last given/)).toBeNull();
    await user.click(form.getByRole("button", { name: "Add entry" }));
    await waitFor(() =>
      expect(customerServicesApi.create).toHaveBeenCalledWith("pass", {
        customerName: "New Clinic",
        amount: 1200,
        date: "2026-12-23",
        remarks: "Sweets",
      }),
    );
    // It is of December, so the list cannot stay on November.
    expect(await screen.findByRole("article", { name: "New Clinic, 23 Dec 2026" })).toBeInTheDocument();
    expect(rows()).toHaveLength(6);
  });

  it("starts another one for the same customer", async () => {
    const user = await open();
    await press(user, "Add another");
    expect(screen.getByLabelText("Customer")).toHaveValue("City Care");
    expect(screen.getByLabelText("Amount (₹)")).toHaveFocus();
    // The same address, but an empty form after the question.
    await fill(user, { Remarks: "Sweets" });
    await user.click(screen.getAllByRole("button", { name: "Add entry" })[0]);
    await press(user, "Discard changes");
    expect(screen.getByLabelText("Customer")).toHaveValue("");
    expect(screen.getByLabelText("Remarks")).toHaveValue("");
  });

  it("changes an entry", async () => {
    customerServicesApi.update.mockResolvedValue({
      message: "Entry details saved.",
      data: entry("e1", "2025-10-20", "City Care", 1500, "Wall calendar"),
    });
    const user = await open();
    await press(user, "Edit entry");
    expect(address).toBe("/customer-services/e1/edit");
    await fill(user, { "Amount (₹)": "1500" });
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2025-10-20" } });
    await press(user, "Save changes");
    expect(await screen.findByRole("article", { name: "City Care, 20 Oct 2025" })).toBeInTheDocument();
    expect(customerServicesApi.update).toHaveBeenCalledWith("pass", "e1", {
      customerName: "City Care",
      amount: 1500,
      date: "2025-10-20",
      remarks: "Wall calendar",
    });
    expect(headings()[1]).toBe("October 2025 3 entries ₹7,700.50");
  });

  it("stays open when saving fails", async () => {
    customerServicesApi.update.mockRejectedValue(new Error("Could not save entry."));
    const user = await open();
    await press(user, "Edit entry");
    await press(user, "Save changes");
    expect(await screen.findByText("Could not save entry.")).toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Edit City Care" })).toBeInTheDocument();
  });

  it("asks for the password first when its address is opened, and says when it leads nowhere", async () => {
    const user = await open("/customer-services/e2/edit");
    expect(screen.getByRole("form", { name: "Edit Apollo" })).toBeInTheDocument();
    await press(user, "Cancel");
    await waitFor(() => expect(address).toBe("/customer-services"));
  });

  it("says when its address leads nowhere", async () => {
    await open("/customer-services/gone/edit");
    expect(await screen.findByText("That entry could not be found.")).toBeInTheDocument();
    await waitFor(() => expect(address).toBe("/customer-services"));
  });
});

describe("on a phone", () => {
  it("opens the entry over the list, and Back closes it without locking the page", async () => {
    widths(PHONE);
    const user = await open();
    expect(screen.queryByRole("article")).toBeNull();
    await user.click(rows()[1]);
    expect(address).toBe("/customer-services?view=entry.e2");
    expect(panel("Apollo, 06 Nov 2026").getByText("Diwali hamper")).toBeInTheDocument();
    await press(user, "Add another");
    expect(screen.getByLabelText("Customer")).toHaveValue("Apollo");
    act(() => goBack());
    await screen.findByRole("article");
    act(() => goBack());
    await waitFor(() => expect(screen.queryByRole("article")).toBeNull());
    expect(address).toBe("/customer-services");
    expect(rows()).toHaveLength(5);
  });
});
