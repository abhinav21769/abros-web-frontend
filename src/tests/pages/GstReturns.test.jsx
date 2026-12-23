import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { useEffect } from "react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import GstReturns from "../../pages/GstReturns";
import { ToastProvider } from "../../context/ToastContext";
import { gstApi, invoicesApi } from "../../api/client";
import { downloadCsv } from "../../utils/csvExport";

vi.mock("../../api/client", () => ({
  gstApi: { quarterlySummary: vi.fn() },
  invoicesApi: { get: vi.fn() },
}));
vi.mock("../../utils/csvExport", () => ({ downloadCsv: vi.fn() }));

const CITY = "06AAAAA1000A1Z0";
const bill = (number, date, customerName, customerGstin, subtotal, gst, status = "paid") => ({
  _id: `b${number}`,
  invoiceNumber: `AH-2026-00${number}`,
  invoiceDate: `${date}T00:00:00+05:30`,
  status,
  customerName,
  customerGstin,
  registrationType: customerGstin ? "gst" : "non-gst",
  subtotal: subtotal.toFixed(2),
  cgst: (gst / 2).toFixed(2),
  sgst: (gst / 2).toFixed(2),
  gst: gst.toFixed(2),
  total: Math.round(subtotal + gst).toFixed(2),
});

let reports;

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

const open = async () => {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={["/gst-returns"]}>
      <ToastProvider>
        <Probe />
        <Routes>
          <Route path="gst-returns" element={<GstReturns />} />
          <Route path="*" element={<p>Another page</p>} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
  await waitFor(() => expect(screen.queryByText("Loading bills…")).toBeNull());
  return user;
};

const rows = () => [...document.querySelectorAll(".ledger-row")];
const numbers = () => rows().map((row) => row.textContent.match(/AH-2026-00(\d\d)/)[1]);
const headings = () =>
  [...document.querySelectorAll(".gst-heading")].map((heading) =>
    [".lines-name", ".gst-number", ".gst-tax b"].map((part) => heading.querySelector(part).textContent).join(" "),
  );
const table = () => screen.getByRole("table", { name: "Figures for the return, in rupees" });
const figures = () =>
  within(table())
    .getAllByRole("row")
    .map((row) => [...row.children].map((cell) => cell.textContent));
const period = () => within(screen.getByRole("region", { name: "GST of the period" }));
const bills = () => document.querySelector(".gst-numbers").textContent;
const panel = (number) => within(screen.getByRole("article", { name: `Bill AH-2026-00${number}` }));
const press = (user, name) => user.click(screen.getByRole("button", { name }));
const choose = (user, label, option) => user.selectOptions(screen.getByLabelText(label), option);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T10:00:00+05:30") });
  widths(WIDE);
  Element.prototype.scrollIntoView = vi.fn();
  reports = {
    // As the server sends them, the newest first.
    2026: [
      bill(16, "2026-12-20", "City Care", CITY, 4545.18, 262.52),
      bill(15, "2026-12-02", "Apollo", "", 200, 10, "pending"),
      bill(13, "2026-11-05", "City Care", CITY, 1000.5, 50.02, "pending"),
      bill(11, "2026-10-09", "Balaji", "", 300, 36),
      bill(10, "2026-06-30", "Apollo", "", 100, 5),
    ],
    2025: [bill("09", "2026-03-31", "City Care", CITY, 50, 2.5)],
    2024: [],
  };
  gstApi.quarterlySummary.mockImplementation(async ({ financialYear }) => ({
    data: { invoices: reports[financialYear] },
  }));
  invoicesApi.get.mockImplementation(async (id) => ({
    data: {
      _id: id,
      items: [
        { medicineName: "IBUPROFEN", hsn: "300490", gstRate: 5, amount: 367.86 },
        { medicineName: "CEFIXIME", hsn: "", gstRate: 12, amount: 503.64 },
      ],
    },
  }));
});

afterEach(() => {
  vi.useRealTimers();
  widths([]);
  delete Element.prototype.scrollIntoView;
});

describe("the return", () => {
  it("opens on the quarter that is running, from one report of the year", async () => {
    await open();
    expect(gstApi.quarterlySummary.mock.calls).toEqual([
      [{ financialYear: 2026, periodType: "yearly", quarter: "all" }],
    ]);
    expect(period().getByText("₹358.54")).toBeInTheDocument();
    expect(period().getByText("GST on sales, Oct to Dec 2026, so far")).toBeInTheDocument();
    expect(figures()).toEqual([
      ["In rupees", "Bills", "Taxable value", "CGST", "SGST", "GST", "Bill total"],
      ["With GSTIN B2B", "2", "5,545.68", "156.27", "156.27", "312.54", "5,859"],
      ["Without GSTIN B2C", "2", "500.00", "23.00", "23.00", "46.00", "546"],
      ["Together", "4", "6,045.68", "179.27", "179.27", "358.54", "6,405"],
    ]);
    expect(numbers()).toEqual(["16", "15", "13", "11"]);
    expect(headings()).toEqual([
      "December 2026 2 bills 272.52",
      "November 2026 1 bill 50.02",
      "October 2026 1 bill 36.00",
    ]);
  });

  it("goes by the month, the quarter or the year that is picked", async () => {
    const user = await open();
    await press(user, "November 2026, ₹50");
    expect(period().getByText("GST on sales, November 2026")).toBeInTheDocument();
    expect(figures()[3]).toEqual(["Together", "1", "1,000.50", "25.01", "25.01", "50.02", "1,051"]);
    expect(numbers()).toEqual(["13"]);
    // Its name and its figures are above the list already.
    expect(headings()).toEqual([]);

    await press(user, "Apr to Jun 2026, ₹5");
    expect(numbers()).toEqual(["10"]);
    expect(period().getByText("GST on sales, Apr to Jun 2026")).toBeInTheDocument();
    await press(user, "Show the whole year");
    expect(period().getByText("GST on sales, April 2026 to March 2027, so far")).toBeInTheDocument();
    expect(numbers()).toHaveLength(5);
    expect(gstApi.quarterlySummary).toHaveBeenCalledTimes(1);
  });

  it("says which bill numbers are missing", async () => {
    const user = await open();
    expect(bills()).toBe(
      "Bill numbers AH-2026-0011 to AH-2026-0016. Missing: AH-2026-0012, AH-2026-0014. " +
        "Deleted, cancelled or dated in another year.",
    );
    await press(user, "October 2026, ₹36");
    expect(bills()).toBe("Bill numbers AH-2026-0011. None missing.");
  });

  it("only counts them when they are many", async () => {
    reports[2026] = [bill(90, "2026-12-20", "Apollo", "", 1, 0.1), bill(11, "2026-12-01", "Apollo", "", 1, 0.1)];
    await open();
    expect(bills()).toMatch(/^Bill numbers AH-2026-0011 to AH-2026-0090. 78 missing. Deleted/);
  });

  it("shows the whole of a past year, and says when there is nothing", async () => {
    const user = await open();
    await choose(user, "Financial year", "2025");
    await waitFor(() => expect(numbers()).toEqual(["09"]));
    expect(period().getByText("GST on sales, April 2025 to March 2026")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /unpaid bill|whole year/ })).toBeNull();
    await choose(user, "Financial year", "2024");
    expect(await screen.findByText("No sale bills in FY 2024-25.")).toBeInTheDocument();
    expect(period().getByText("₹0.00")).toBeInTheDocument();
    expect(document.querySelector(".gst-numbers")).toBeNull();
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
  });

  it("offers to try again when it does not load", async () => {
    gstApi.quarterlySummary.mockRejectedValueOnce(new Error("No connection."));
    const user = await open();
    expect(screen.getByRole("alert")).toHaveTextContent("No connection.");
    await press(user, "Try again");
    await waitFor(() => expect(numbers()).toHaveLength(4));
  });
});

describe("the bills", () => {
  it("adds up what is searched for and leaves the return as it is", async () => {
    const user = await open();
    expect(screen.queryByRole("status")).toBeNull();
    await user.type(screen.getByRole("searchbox"), "aaaaa1000");
    expect(numbers()).toEqual(["16", "13"]);
    expect(screen.getByRole("status")).toHaveTextContent("2 bills found");
    expect(screen.getByRole("status")).toHaveTextContent("312.54");
    expect(figures()[3][5]).toBe("358.54");
    await user.type(screen.getByRole("searchbox"), "zzz");
    await press(user, "Show all bills");
    expect(numbers()).toHaveLength(4);
  });

  it("shows those with a GSTIN, without one, or not paid yet", async () => {
    const user = await open();
    await press(user, "With GSTIN");
    expect(numbers()).toEqual(["16", "13"]);
    await press(user, "Without");
    expect(numbers()).toEqual(["15", "11"]);
    await press(user, "₹60 of it on 2 unpaid bills");
    expect(numbers()).toEqual(["15", "13"]);
    expect(screen.getByRole("button", { name: "Unpaid 2" })).toHaveAttribute("aria-pressed", "true");
  });

  it("puts them under their customers", async () => {
    const user = await open();
    await choose(user, "Sort by", "By customer");
    expect(headings()).toEqual([
      "ApolloNo GSTIN 1 bill 10.00",
      "BalajiNo GSTIN 1 bill 36.00",
      `City Care${CITY} 2 bills 312.54`,
    ]);
    expect(numbers()).toEqual(["15", "11", "16", "13"]);
  });

  it("counts the whole month in its heading, also when the page ends in it", async () => {
    reports[2026] = Array.from({ length: 25 }, (_, i) => bill(60 - i, "2026-12-20", "Apollo", "", 100, 5));
    const user = await open();
    expect(rows()).toHaveLength(20);
    expect(headings()).toEqual(["December 2026 25 bills 125.00"]);
    await press(user, "Next page");
    expect(rows()).toHaveLength(5);
    expect(headings()).toEqual(["December 2026 25 bills 125.00"]);
  });
});

describe("the chosen bill", () => {
  it("shows its tax by rate and leads to the bill itself, and Back finds the page as it was", async () => {
    const user = await open();
    await press(user, "November 2026, ₹50");
    const chosen = panel(13);
    expect(chosen.getByText(CITY)).toBeInTheDocument();
    expect(chosen.getByText("₹50.02")).toBeInTheDocument();
    expect(chosen.getByText("₹0.48")).toBeInTheDocument();
    expect(chosen.getByText("Not paid yet")).toBeInTheDocument();
    const lines = await chosen.findAllByRole("row");
    expect(lines.map((line) => line.textContent)).toEqual([
      "MedicineTaxableGST",
      "At 5%367.8618.40",
      "IBUPROFENHSN 300490367.8618.40",
      "At 12%503.6460.44",
      "CEFIXIME503.6460.44",
    ]);
    await user.click(chosen.getByRole("link", { name: "Open this bill" }));
    expect(address).toBe("/invoices/b13/preview");
    act(() => goBack());
    await waitFor(() => expect(numbers()).toEqual(["13"]));
    expect(period().getByText("GST on sales, November 2026")).toBeInTheDocument();
  });

  it("only loads the one the arrow keys stop at", async () => {
    const user = await open();
    await panel(16).findByText("IBUPROFEN");
    invoicesApi.get.mockClear();
    rows()[0].focus();
    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
    await panel(11).findByText("IBUPROFEN");
    expect(invoicesApi.get.mock.calls).toEqual([["b11"]]);
  });

  it("says when its medicines do not load", async () => {
    invoicesApi.get.mockRejectedValue(new Error("Bill not found."));
    await open();
    expect(await panel(16).findByText("Bill not found.")).toBeInTheDocument();
    expect(panel(16).getByText("₹262.52")).toBeInTheDocument();
  });

  it("opens over the list on a phone, where the table is turned", async () => {
    widths(PHONE);
    const user = await open();
    expect(figures()[0]).toEqual(["In rupees", "With GSTIN B2B", "Without GSTIN B2C", "Together"]);
    expect(figures()[5]).toEqual(["GST", "312.54", "46.00", "358.54"]);
    await press(user, "₹60 of it on 2 unpaid bills");
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(screen.queryByRole("article")).toBeNull();
    await user.click(rows()[0]);
    expect(address).toBe("/gst-returns?view=tax.b15");
    expect(panel(15).getByText("No GSTIN on this bill")).toBeInTheDocument();
    await press(user, "Back to the list");
    expect(address).toBe("/gst-returns");
  });
});

describe("the export", () => {
  it("writes the bills in the list under the name of the period", async () => {
    const user = await open();
    await press(user, "Export CSV");
    const [filename, headers, data] = downloadCsv.mock.calls.at(-1);
    expect(filename).toBe("gstr1-q3-oct-dec-fy-2026-27.csv");
    expect(headers).toHaveLength(11);
    expect(data).toHaveLength(4);
    expect(data[0]).toEqual([
      "AH-2026-0016",
      "20 Dec 2026",
      "City Care",
      CITY,
      "B2B",
      "paid",
      4545.18,
      131.26,
      131.26,
      262.52,
      4808,
    ]);
    expect(await screen.findByText("Exported 4 bills to CSV")).toBeInTheDocument();

    await press(user, "Without");
    await press(user, "November 2026, ₹50");
    await press(user, "All bills");
    await press(user, "Export CSV");
    expect(downloadCsv.mock.calls.at(-1)[0]).toBe("gstr1-november-fy-2026-27.csv");
    expect(downloadCsv.mock.calls.at(-1)[2]).toHaveLength(1);
  });
});
