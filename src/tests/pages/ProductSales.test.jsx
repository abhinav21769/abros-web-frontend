import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { useEffect } from "react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import ProductSales from "../../pages/ProductSales";
import { ToastProvider } from "../../context/ToastContext";
import { dashboardApi, medicinesApi } from "../../api/client";
import { downloadCsv } from "../../utils/csvExport";

vi.mock("../../api/client", () => ({
  dashboardApi: { productSales: vi.fn(), customerProductSales: vi.fn() },
  medicinesApi: { listAll: vi.fn() },
}));
vi.mock("../../utils/csvExport", () => ({ downloadCsv: vi.fn() }));

// `sold` gives [units, free, value, bills] of a month by its place in the year.
const product = (id, medicineName, sold, customerNames = [], batchBreakdown = []) => {
  const cell = ([quantity, free, revenue, orderCount] = [0, 0, 0, 0]) => ({ quantity, free, revenue, orderCount });
  const monthlyData = Array.from({ length: 12 }, (_, i) => cell(sold[i]));
  const quarterlyData = [0, 3, 6, 9].map((from) =>
    monthlyData.slice(from, from + 3).reduce((sum, month) => ({
      quantity: sum.quantity + month.quantity,
      free: sum.free + month.free,
      revenue: sum.revenue + month.revenue,
    })),
  );
  return { id, medicineName, customerNames, batchBreakdown, monthlyData, quarterlyData };
};
const batch = (batchNumber, totalQuantity, totalRevenue, currentStock) => ({
  batchNumber,
  totalQuantity,
  totalFree: 0,
  totalRevenue,
  currentStock,
});
const medicine = (_id, name, quantity) => ({
  _id,
  name,
  manufacturer: "Demo Labs",
  packagingType: "10x10 Strip",
  createdAt: "2025-01-01T00:00:00Z",
  batches: [{ batchNumber: "B1", quantity, expiryDate: "2028-01-01T00:00:00Z" }],
});
const years = [2026, 2025].map((value) => ({ value, label: `FY ${value}-${value - 1999}` }));

let reports;
let medicines;
let buyers;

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

const open = async (path = "/product-sales") => {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <Probe />
        <Routes>
          <Route path="product-sales" element={<ProductSales />} />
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
const total = () => within(screen.getByRole("region", { name: "Sales of these medicines" }));
const panel = (name) => within(screen.getByRole("article", { name }));
const press = (user, name) => user.click(screen.getByRole("button", { name }));
const chooseYear = (user, year) =>
  user.selectOptions(screen.getByLabelText("Financial year"), String(year));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T10:00:00+05:30") });
  widths(WIDE);
  reports = {
    2026: [
      product("m1", "AMOXICILLIN", { 0: [100, 0, 5000, 2], 7: [90, 1, 4500, 3], 8: [10, 0, 500, 1] }, ["City Care"], [
        batch("B1", 150, 7500, 30),
        batch("B0", 50, 2500),
      ]),
      product("m2", "CETIRIZINE", { 0: [200, 10, 2000, 1] }, ["Apollo"]),
      product("m9", "OLD SYRUP", { 1: [5, 0, 50, 1] }),
    ],
    2025: [product("m2", "CETIRIZINE", { 10: [40, 0, 400, 2] }, ["Apollo"])],
  };
  medicines = [medicine("m1", "AMOXICILLIN", 20), medicine("m2", "CETIRIZINE", 900), medicine("m3", "ZINC", 60)];
  const sold = (id, totalQuantity, totalRevenue) => ({ id, totalQuantity, totalFree: 0, totalRevenue });
  buyers = [
    { customerId: "c1", customerName: "City Care", products: [sold("m1", 150, 7000)] },
    { customerId: "c2", customerName: "Walk-in Customer", products: [sold("m1", 50, 3000), sold("m2", 5, 9)] },
  ];
  dashboardApi.productSales.mockImplementation(async ({ financialYear }) => ({
    data: { financialYear, availableFinancialYears: years, products: reports[financialYear] },
  }));
  dashboardApi.customerProductSales.mockImplementation(async () => ({ data: { customers: buyers } }));
  medicinesApi.listAll.mockImplementation(async () => medicines);
});

afterEach(() => {
  vi.useRealTimers();
  widths([]);
});

describe("the list", () => {
  it("says what each medicine sold and how long its stock lasts", async () => {
    await open();
    expect(names()).toEqual(["AMOXICILLIN", "CETIRIZINE", "OLD SYRUP", "ZINC"]);
    expect(figures(0)).toEqual(["20lasts 3 weeks", "1", "₹10,000201 units"]);
    expect(figures(1)).toEqual(["900last sold Apr", "1", "₹2,000210 units"]);
    expect(figures(2)).toEqual(["Deleted", "", "₹505 units"]);
    expect(figures(3)).toEqual(["60none sold", "", "None sold"]);
    expect(dashboardApi.productSales.mock.calls).toEqual([[{ financialYear: 2026 }]]);
  });

  it("adds up the medicines it shows", async () => {
    const user = await open();
    expect(total().getByText("₹12,050")).toBeInTheDocument();
    expect(total().getByText("sold since 1 April, before GST")).toBeInTheDocument();
    expect(total().getByText("1 medicine")).toBeInTheDocument();
    await press(user, "Units");
    expect(total().getByText("416")).toBeInTheDocument();
    expect(names()[0]).toBe("CETIRIZINE");
    expect(figures(0).at(-1)).toBe("210₹2,000");
  });

  it("filters, searches and sorts without asking the server again", async () => {
    const user = await open();
    await press(user, "Running out 1");
    expect(names()).toEqual(["AMOXICILLIN"]);
    await press(user, "Not selling 2");
    expect(names()).toEqual(["CETIRIZINE", "ZINC"]);
    await press(user, "All 4");
    await user.type(screen.getByRole("searchbox"), "apollo");
    expect(names()).toEqual(["CETIRIZINE"]);
    await user.type(screen.getByRole("searchbox"), "zzz");
    await press(user, "Show all medicines");
    await user.selectOptions(screen.getByLabelText("Sort by"), "Sold least");
    expect(names()[0]).toBe("ZINC");
    expect(dashboardApi.productSales).toHaveBeenCalledTimes(1);
    expect(medicinesApi.listAll).toHaveBeenCalledTimes(1);
  });

  it("goes by the month or the quarter that is picked", async () => {
    const user = await open();
    await press(user, "April 2026, ₹7,000");
    expect(total().getByText("sold in April 2026, before GST")).toBeInTheDocument();
    expect(total().getByText("₹7,000", { selector: ".figure" })).toBeInTheDocument();
    expect(figures(0).at(-1)).toBe("₹5,000100 units");
    expect(figures(2).at(-1)).toBe("None sold");
    await press(user, "Oct to Dec 2026, ₹5,000");
    expect(total().getByText("sold in Oct to Dec 2026, before GST")).toBeInTheDocument();
    expect(figures(0).at(-1)).toBe("₹5,000101 units");
    await press(user, "Oct to Dec 2026, ₹5,000");
    expect(total().getByText("₹12,050")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "January 2027, ₹0" })).toBeDisabled();
    await press(user, "May 2026, ₹50");
    await press(user, "Back to the whole year");
    expect(total().getByText("₹12,050")).toBeInTheDocument();
  });

  it("shows another year by its sales alone", async () => {
    const user = await open();
    await press(user, "April 2026, ₹7,000");
    await press(user, "Not selling 2");
    await chooseYear(user, 2025);
    await waitFor(() => expect(names()).toEqual(["CETIRIZINE"]));
    expect(total().getByText("sold in 2025-26, before GST")).toBeInTheDocument();
    expect(figures(0)).toEqual(["1", "₹40040 units"]);
    expect(screen.queryByRole("button", { name: /Not selling|Running out/ })).toBeNull();
    expect(panel("CETIRIZINE").queryByText(/in stock/)).toBeNull();
    expect(medicinesApi.listAll).toHaveBeenCalledTimes(1);
  });

  it("does not show one year under the name of another", async () => {
    const user = await open();
    let arrive;
    dashboardApi.productSales.mockReturnValue(new Promise((done) => (arrive = done)));
    await chooseYear(user, 2025);
    expect(screen.getByRole("status")).toHaveTextContent("Loading medicines…");
    expect(rows()).toHaveLength(0);
    // Changing back at once: the late answer for the other year is not used.
    dashboardApi.productSales.mockResolvedValue({
      data: { financialYear: 2026, availableFinancialYears: years, products: reports[2026] },
    });
    await chooseYear(user, 2026);
    await waitFor(() => expect(names()).toHaveLength(4));
    await act(async () =>
      arrive({ data: { financialYear: 2025, availableFinancialYears: years, products: reports[2025] } }),
    );
    expect(names()).toHaveLength(4);
  });

  it("reads the year before in the first months of a new one", async () => {
    vi.setSystemTime(new Date("2026-04-10T10:00:00+05:30"));
    reports[2026] = [];
    await open();
    expect(dashboardApi.productSales.mock.calls).toEqual([[{ financialYear: 2026 }], [{ financialYear: 2025 }]]);
    expect(names()).toContain("CETIRIZINE");
    expect(figures(names().indexOf("CETIRIZINE"))[0]).toBe("900last sold Feb");
  });
});

describe("when something does not load", () => {
  it("offers to try again, and another year", async () => {
    dashboardApi.productSales.mockRejectedValueOnce(new Error("No connection."));
    const user = await open();
    expect(screen.getByRole("alert")).toHaveTextContent("No connection.");
    expect(screen.getByLabelText("Financial year")).toHaveValue("2026");
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
    await press(user, "Try again");
    await waitFor(() => expect(names()).toHaveLength(4));
  });

  it("shows the sales without the stock, and claims nothing about it", async () => {
    medicinesApi.listAll.mockRejectedValueOnce(new Error("No connection."));
    const user = await open();
    expect(names()).toEqual(["AMOXICILLIN", "CETIRIZINE", "OLD SYRUP"]);
    expect(figures(0)[0]).toBe("");
    expect(screen.getByRole("button", { name: "Running out" })).toBeDisabled();
    expect(panel("AMOXICILLIN").getByText(/stock could not be loaded/)).toBeInTheDocument();
    await press(user, "Try again");
    await waitFor(() => expect(figures(0)[0]).toBe("20lasts 3 weeks"));
  });

  it("shows a medicine without its customers", async () => {
    dashboardApi.customerProductSales.mockRejectedValueOnce(new Error("No connection."));
    const user = await open();
    await waitFor(() =>
      expect(panel("AMOXICILLIN").getByText(/customers could not be loaded/)).toBeInTheDocument(),
    );
    await press(user, "Try again");
    expect(await panel("AMOXICILLIN").findByText("City Care")).toBeInTheDocument();
  });
});

describe("the chosen medicine", () => {
  it("has its months, customers and batches", async () => {
    await open();
    const item = panel("AMOXICILLIN");
    await item.findByText("City Care");
    expect(item.getByText("on 6 bills, 83% of all sales")).toBeInTheDocument();
    expect(item.getByText("20 units in stock").closest("p")).toHaveTextContent("enough for 3 weeks");
    expect(item.getByText(/About 30 units sell in a month, going by September to November\./)).toBeInTheDocument();
    expect(item.getByRole("row", { name: "November 3 90 1 ₹4,500" })).toBeInTheDocument();
    expect(item.getByRole("row", { name: "December so far 1 10 ₹500" })).toBeInTheDocument();
    expect(item.getByRole("row", { name: "Oct to Dec 4 100 1 ₹5,000" })).toBeInTheDocument();
    expect(item.getByRole("row", { name: "Jul to Sep None" })).toBeInTheDocument();
    expect(item.queryByText("Jan to Mar")).toBeNull();
    expect(item.getByRole("link", { name: /City Care/ })).toHaveAttribute("href", "/customers?view=people.c1");
    expect(item.getByText("Walk-in Customer").closest("a")).toBeNull();
    expect(item.getByText("150 sold, 30 left")).toBeInTheDocument();
    expect(item.getByText("50 sold, none left")).toBeInTheDocument();
  });

  it("can be one that nobody bought, or that was deleted", async () => {
    const user = await open();
    await user.click(rows()[3]);
    expect(panel("ZINC").getByText("not sold since 1 April")).toBeInTheDocument();
    expect(panel("ZINC").getByText(/Nobody has bought it since 1 April\./)).toBeInTheDocument();
    expect(panel("ZINC").queryByRole("table")).toBeNull();
    await user.click(rows()[2]);
    expect(panel("OLD SYRUP").getByText("Deleted from the inventory")).toBeInTheDocument();
    expect(panel("OLD SYRUP").queryByRole("link", { name: "See the stock" })).toBeNull();
  });

  it("leads to the stock, and Back finds the page as it was", async () => {
    const user = await open();
    await chooseYear(user, 2025);
    await waitFor(() => expect(names()).toEqual(["CETIRIZINE"]));
    await chooseYear(user, 2026);
    await waitFor(() => expect(names()).toHaveLength(4));
    await press(user, "Units");
    await press(user, "April 2026, 310");
    await user.click(rows()[1]);
    await user.click(panel("AMOXICILLIN").getByRole("link", { name: "See the stock" }));
    expect(address).toBe("/inventory?view=stock.m1");
    act(() => goBack());
    await waitFor(() => expect(names()).toEqual(["CETIRIZINE", "AMOXICILLIN", "OLD SYRUP", "ZINC"]));
    expect(total().getByText("units in April 2026, with free ones")).toBeInTheDocument();
    expect(panel("AMOXICILLIN")).toBeTruthy();
  });

  it("opens over the list on a phone, and asks for the customers only then", async () => {
    widths(PHONE);
    const user = await open();
    expect(dashboardApi.customerProductSales).not.toHaveBeenCalled();
    await user.click(rows()[0]);
    expect(address).toBe("/product-sales?view=sold.m1");
    expect(await panel("AMOXICILLIN").findByText("City Care")).toBeInTheDocument();
    await press(user, "Back to the list");
    expect(address).toBe("/product-sales");
    await user.click(rows()[1]);
    expect(await panel("CETIRIZINE").findByText("Walk-in Customer")).toBeInTheDocument();
    expect(dashboardApi.customerProductSales).toHaveBeenCalledTimes(1);
  });
});

describe("the export", () => {
  const exported = () => downloadCsv.mock.calls.at(-1);

  it("asks for months or quarters and writes the medicines in the list", async () => {
    const user = await open();
    await press(user, "Export CSV");
    await press(user, "By quarter");
    const [filename, headers, lines] = exported();
    expect(filename).toBe("Quarterly_Product_Sales_FY_2026-27.csv");
    expect(headers).toHaveLength(11);
    expect(lines.map((line) => line[0])).toEqual([...names(), "GRAND TOTAL"]);
    expect(lines[0]).toEqual(["AMOXICILLIN", 100, 5000, 0, 0, 101, 5000, 0, 0, 201, 10000]);
    expect(await screen.findByText("Exported quarterly sales report for FY 2026-27 to CSV")).toBeInTheDocument();

    await user.type(screen.getByRole("searchbox"), "zinc");
    await press(user, "Export CSV");
    await press(user, "By month");
    expect(exported()[0]).toBe("Monthly_Product_Sales_FY_2026-27.csv");
    expect(exported()[1]).toHaveLength(27);
    expect(exported()[2].map((line) => line[0])).toEqual(["ZINC", "GRAND TOTAL"]);
  });

  it("is limited to what is picked", async () => {
    const user = await open();
    await press(user, "November 2026, ₹4,500");
    await press(user, "Export CSV");
    expect(exported()[1]).toEqual([
      "Product Name",
      "Nov Qty",
      "Nov Revenue (Rs)",
      "Total Qty Sold",
      "Total Revenue (Rs)",
    ]);
    await press(user, "Apr to Jun 2026, ₹7,050");
    await press(user, "Export CSV");
    await press(user, "Cancel");
    expect(downloadCsv).toHaveBeenCalledTimes(1);
    await press(user, "Export CSV");
    await press(user, "By quarter");
    expect(exported()[1]).toHaveLength(5);
  });
});
