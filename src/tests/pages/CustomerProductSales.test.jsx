import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { useEffect } from "react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import CustomerProductSales from "../../pages/CustomerProductSales";
import { ToastProvider } from "../../context/ToastContext";
import { dashboardApi } from "../../api/client";
import { downloadCsv } from "../../utils/csvExport";

vi.mock("../../api/client", () => ({ dashboardApi: { customerProductSales: vi.fn() } }));
vi.mock("../../utils/csvExport", () => ({ downloadCsv: vi.fn() }));

const total = (cells, field) => cells.reduce((sum, cell) => sum + cell[field], 0);
// `sold` gives [units, value, free] of a month by its place in the year.
const product = (id, medicineName, sold) => {
  const monthlyData = Array.from({ length: 12 }, (_, i) => {
    const [quantity, revenue, free] = sold[i] || [0, 0, 0];
    return { quantity, revenue, free: free || 0 };
  });
  return {
    id,
    medicineName,
    monthlyData,
    totalQuantity: total(monthlyData, "quantity"),
    totalRevenue: total(monthlyData, "revenue"),
  };
};
const customer = (customerId, customerName, address, products) => {
  const cells = products.map(({ monthlyData }) => monthlyData);
  return {
    customerId,
    customerName,
    address,
    contact: address && "9800000001",
    gstin: "",
    products,
    monthlyTotals: cells[0].map((_, i) => ({
      quantity: total(cells.map((months) => months[i]), "quantity"),
      free: total(cells.map((months) => months[i]), "free"),
      revenue: total(cells.map((months) => months[i]), "revenue"),
    })),
    totalQuantity: total(products, "totalQuantity"),
    totalRevenue: total(products, "totalRevenue"),
  };
};
const years = [2026, 2025].map((value) => ({ value, label: `FY ${value}-${value - 1999}` }));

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

const open = async (path = "/customer-product-sales") => {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <Probe />
        <Routes>
          <Route path="customer-product-sales" element={<CustomerProductSales />} />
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
const figures = (index) =>
  [...rows()[index].querySelectorAll(".lines-figure")].map((cell) => cell.textContent);
const totals = () => within(screen.getByRole("region", { name: "Sales to these customers" }));
const panel = (name) => within(screen.getByRole("article", { name }));
const lines = (name) => panel(name).getAllByRole("link", { name: /Units:|None this year/ });
const press = (user, name) => user.click(screen.getByRole("button", { name }));
const chooseYear = (user, year) =>
  user.selectOptions(screen.getByLabelText("Financial year"), String(year));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T10:00:00+05:30") });
  widths(WIDE);
  reports = {
    2026: [
      customer("c1", "City Care", "Market Road", [
        product("m1", "AMOXICILLIN", { 2: [10, 3000], 6: [5, 1000, 1], 8: [2, 500] }),
        product("m2", "ZINC", { 0: [4, 40], 2: [4, 40], 4: [4, 40] }),
      ]),
      customer("c2", "Apollo", "Hill Road", [product("m2", "ZINC", { 4: [100, 2000], 7: [110, 2200] })]),
      customer("c3", "Walk-in Customer", "", [product("m2", "ZINC", { 1: [1, 10] })]),
    ],
    2025: [
      customer("c2", "Apollo", "Hill Road", [product("m2", "ZINC", { 10: [40, 400] })]),
      customer("c4", "Quiet Pharmacy", "Lake Road", [
        product("m1", "AMOXICILLIN", { 6: [1, 100], 7: [1, 100], 9: [1, 100], 11: [1, 50] }),
        product("m3", "SYRUP", { 6: [1, 10], 7: [1, 10], 8: [1, 10] }),
      ]),
    ],
  };
  dashboardApi.customerProductSales.mockImplementation(async ({ financialYear }) => ({
    data: { financialYear, availableFinancialYears: years, customers: reports[financialYear] },
  }));
});

afterEach(() => {
  vi.useRealTimers();
  widths([]);
});

describe("the list", () => {
  it("says what each customer bought and whether that is less than before", async () => {
    await open();
    expect(names()).toEqual(["City Care", "Apollo", "Walk-in Customer"]);
    expect(figures(0)).toEqual(["21 stopped", "52%", "₹4,620down 68%"]);
    expect(figures(1)).toEqual(["1", "48%", "₹4,200up 10%"]);
    expect(figures(2)).toEqual(["1", "under 1%", "₹10"]);
    expect(rows()[2]).toHaveTextContent("Deleted");
    expect(totals().getByText("₹8,830")).toBeInTheDocument();
    expect(totals().getByText("1 customer")).toBeInTheDocument();
    expect(dashboardApi.customerProductSales.mock.calls).toEqual([[{ financialYear: 2026 }]]);
  });

  it("filters and sorts without asking the server again", async () => {
    const user = await open();
    await press(user, "Buying less 1");
    expect(names()).toEqual(["City Care"]);
    await press(user, "Stopped a medicine 1");
    expect(names()).toEqual(["City Care"]);
    await press(user, "All 3");
    await user.selectOptions(screen.getByLabelText("Sort by"), "Fell most");
    expect(names()).toEqual(["City Care", "Apollo", "Walk-in Customer"]);
    await user.selectOptions(screen.getByLabelText("Sort by"), "Bought least");
    expect(names()[0]).toBe("Walk-in Customer");
    expect(dashboardApi.customerProductSales).toHaveBeenCalledTimes(1);
  });

  it("narrows to a medicine that is searched for", async () => {
    const user = await open();
    await user.type(screen.getByRole("searchbox"), "zinc");
    expect(names()).toEqual(["Apollo", "City Care", "Walk-in Customer"]);
    expect(totals().getByText("₹4,330")).toBeInTheDocument();
    expect(figures(1)[2]).toBe("₹120down 100%");
    await user.click(rows()[1]);
    expect(panel("City Care").getByText("for what you searched")).toBeInTheDocument();
    expect(lines("City Care")).toHaveLength(1);
    await press(user, "Stopped a medicine 1");
    expect(names()).toEqual(["City Care"]);

    await user.clear(screen.getByRole("searchbox"));
    await press(user, "All 3");
    await user.type(screen.getByRole("searchbox"), "hill");
    expect(names()).toEqual(["Apollo"]);
    expect(panel("Apollo").getByText("48% of all sales")).toBeInTheDocument();
    await user.type(screen.getByRole("searchbox"), "zzz");
    await press(user, "Show all customers");
    expect(names()).toHaveLength(3);
  });

  it("goes by the month or the quarter that is picked", async () => {
    const user = await open();
    await press(user, "August 2026, ₹2,040");
    expect(totals().getByText("sold in August 2026, before GST")).toBeInTheDocument();
    expect(names()).toEqual(["Apollo", "City Care", "Walk-in Customer"]);
    expect(figures(0)).toEqual(["1", "98%", "₹2,000"]);
    expect(figures(2)).toEqual(["", "", "Nothing"]);
    await user.click(rows()[1]);
    expect(lines("City Care").map((line) => line.textContent)).toEqual([expect.stringMatching(/^ZINC ₹40/)]);
    await user.click(rows()[2]);
    expect(panel("Walk-in Customer").getByText("They bought nothing in the months you picked.")).toBeInTheDocument();
    await press(user, "Back to the whole year");
    expect(totals().getByText("₹8,830")).toBeInTheDocument();
  });

  it("shows another year by its sales alone", async () => {
    const user = await open();
    await press(user, "Buying less 1");
    await user.selectOptions(screen.getByLabelText("Sort by"), "Fell most");
    await chooseYear(user, 2025);
    await waitFor(() => expect(names()).toEqual(["Apollo", "Quiet Pharmacy"]));
    expect(figures(1)).toEqual(["2", "49%", "₹380"]);
    expect(screen.queryByRole("button", { name: /Buying less|Stopped/ })).toBeNull();
    expect(screen.getByLabelText("Sort by")).toHaveValue("most");
    expect(panel("Apollo").getByRole("heading", { name: /Bought/ })).toBeInTheDocument();
    expect(panel("Apollo").queryByText(/ from /)).toBeNull();
  });

  it("reads the year before in the first months of a new one", async () => {
    vi.setSystemTime(new Date("2026-04-10T10:00:00+05:30"));
    reports[2026] = [
      customer("c4", "Quiet Pharmacy", "Lake Road", [product("m1", "AMOXICILLIN", { 0: [1, 20] })]),
    ];
    await open();
    expect(dashboardApi.customerProductSales.mock.calls).toEqual([
      [{ financialYear: 2026 }],
      [{ financialYear: 2025 }],
    ]);
    // Apollo bought in the last months, and nothing yet since April.
    expect(names()).toEqual(["Quiet Pharmacy", "Apollo"]);
    expect(figures(0)).toEqual(["11 stopped", "100%", "₹20down 35%"]);
    expect(figures(1)).toEqual(["", "", "Nothing"]);
    expect(lines("Quiet Pharmacy")[0]).toHaveTextContent("SYRUP last bought December 2025");
  });

  it("offers to try again when it does not load", async () => {
    dashboardApi.customerProductSales.mockRejectedValueOnce(new Error("No connection."));
    const user = await open();
    expect(screen.getByRole("alert")).toHaveTextContent("No connection.");
    expect(screen.getByLabelText("Financial year")).toHaveValue("2026");
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
    await press(user, "Try again");
    await waitFor(() => expect(names()).toHaveLength(3));
  });
});

describe("the chosen customer", () => {
  it("has the medicines they stopped buying first, and then the others", async () => {
    await open();
    const care = panel("City Care");
    expect(care.getByText("₹1,000 from September to November")).toBeInTheDocument();
    expect(care.getByText("Down 68% from ₹3,080 in June to August.")).toBeInTheDocument();
    expect(care.getAllByRole("heading").map((heading) => heading.textContent)).toEqual([
      "City Care",
      "Stopped buying",
      "Still buying 1 medicine",
    ]);
    expect(lines("City Care").map((line) => line.textContent.match(/^\D+/)[0])).toEqual(["ZINC ₹", "AMOXICILLIN ₹"]);
    expect(care.getByRole("img", { name: "Units: June 10, October 6, December 2" })).toBeInTheDocument();
    expect(care.getByTitle("October 2026: 6 units, 1 of them free, ₹1,000")).toBeInTheDocument();
    expect(care.getByTitle("December 2026: 2 units, ₹500 so far")).toBeInTheDocument();
    expect(care.getByRole("link", { name: "See their bills" })).toHaveAttribute("href", "/customers?view=people.c1");
    expect(care.getByRole("link", { name: "Call 9800000001" })).toHaveAttribute("href", "tel:9800000001");
  });

  it("can be one that was deleted", async () => {
    const user = await open();
    await user.click(rows()[2]);
    const gone = panel("Walk-in Customer");
    expect(gone.getByText("Deleted from the customers")).toBeInTheDocument();
    expect(gone.queryByRole("link", { name: "See their bills" })).toBeNull();
    expect(gone.getByRole("heading", { name: /Buys/ })).toBeInTheDocument();
  });

  it("shows the best medicines until all are asked for", async () => {
    reports[2026] = [
      customer(
        "c1",
        "City Care",
        "Market Road",
        Array.from({ length: 10 }, (_, i) => product(`m${i}`, `MEDICINE ${i}`, { 8: [1, 100 - i] })),
      ),
    ];
    const user = await open();
    expect(lines("City Care")).toHaveLength(8);
    await press(user, "Show all 10");
    expect(lines("City Care")).toHaveLength(10);
  });

  it("leads to a medicine in the same year, and Back finds the page as it was", async () => {
    const user = await open();
    await chooseYear(user, 2025);
    await waitFor(() => expect(names()).toHaveLength(2));
    await press(user, "January 2026, ₹100");
    await user.click(rows()[0]);
    await user.click(lines("Quiet Pharmacy")[0]);
    expect(address).toBe("/product-sales?view=sold.m1");
    expect(state).toEqual({ list: { also: { fy: 2025 } } });
    act(() => goBack());
    await waitFor(() => expect(names()).toEqual(["Quiet Pharmacy", "Apollo"]));
    expect(totals().getByText("sold in January 2026, before GST")).toBeInTheDocument();
    expect(panel("Quiet Pharmacy")).toBeTruthy();
  });

  it("opens over the list on a phone", async () => {
    widths(PHONE);
    const user = await open();
    expect(screen.queryByRole("article")).toBeNull();
    expect(screen.getByRole("button", { name: "Stopped 1" })).toBeInTheDocument();
    await user.click(rows()[0]);
    expect(address).toBe("/customer-product-sales?view=buyer.c1");
    expect(lines("City Care")).toHaveLength(2);
    await press(user, "Back to the list");
    expect(address).toBe("/customer-product-sales");
  });
});

describe("the export", () => {
  const exported = () => downloadCsv.mock.calls.at(-1);

  it("writes every medicine of the customers in the list", async () => {
    const user = await open();
    await press(user, "August 2026, ₹2,040");
    await press(user, "Export CSV");
    const [filename, headers, data] = exported();
    expect(filename).toBe("Customer_Product_Monthly_Sales_FY_2026-27.csv");
    expect(headers).toHaveLength(30);
    expect(data.map((line) => line.slice(0, 2).join(" ").trim())).toEqual([
      "Apollo ZINC",
      "City Care AMOXICILLIN",
      "City Care ZINC",
      "Walk-in Customer ZINC",
      "GRAND TOTAL",
    ]);
    expect(data.at(-1).slice(-2)).toEqual([240, 8830]);
    expect(await screen.findByText("Exported customer sales for FY 2026-27 to CSV")).toBeInTheDocument();
  });

  it("is limited to what is searched for, total included", async () => {
    const user = await open();
    await user.type(screen.getByRole("searchbox"), "amox");
    await press(user, "Export CSV");
    const [, , data] = exported();
    expect(data).toHaveLength(2);
    expect(data[0].slice(0, 2)).toEqual(["City Care", "AMOXICILLIN"]);
    expect(data[1][0]).toBe("CUSTOMER TOTAL");
    expect(data[1].slice(-2)).toEqual([17, 4500]);
  });
});
