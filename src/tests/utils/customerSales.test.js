import { describe, expect, it } from "vitest";
import { MONTH_HEADERS, buildCustomerSalesCsv, sumMonthlyTotals } from "../../utils/customerSales";

const month = (quantity = 0, revenue = 0, free = 0) => ({ quantity, free, revenue });
const months = (overrides = {}) =>
  MONTH_HEADERS.map((_, i) => overrides[i] || month());

const customers = [
  {
    customerId: "c1",
    customerName: "Sharma Medical",
    contact: "9810000001",
    gstin: "07ABCDE1234F1Z5",
    totalQuantity: 30,
    totalRevenue: 3000,
    products: [
      { id: "p1", medicineName: "Paracetamol 500", monthlyData: months({ 0: month(10, 1000), 2: month(20, 2000) }), totalQuantity: 30, totalRevenue: 3000 },
    ],
    monthlyTotals: months({ 0: month(10, 1000), 2: month(20, 2000) }),
  },
  {
    customerId: "c2",
    customerName: "City Care",
    contact: "",
    gstin: "",
    totalQuantity: 5,
    totalRevenue: 9000,
    products: [
      { id: "p2", medicineName: "Amoxicillin 250", monthlyData: months({ 1: month(5, 9000, 2) }), totalQuantity: 5, totalRevenue: 9000 },
      { id: "p3", medicineName: "Cetirizine", monthlyData: months(), totalQuantity: 0, totalRevenue: 0 },
    ],
    monthlyTotals: months({ 1: month(5, 9000, 2) }),
  },
];

describe("month totals", () => {
  it("sums months across customers", () => {
    const total = sumMonthlyTotals(customers);
    expect(total[0]).toEqual({ quantity: 10, free: 0, revenue: 1000 });
    expect(total[1]).toEqual({ quantity: 5, free: 2, revenue: 9000 });
    expect(total).toHaveLength(12);
  });
});

describe("buildCustomerSalesCsv", () => {
  it("emits one row per product plus a labelled total", () => {
    const { headers, rows } = buildCustomerSalesCsv(customers);
    expect(headers).toHaveLength(rows[0].length);
    expect(rows).toHaveLength(4);
    const total = rows[rows.length - 1];
    expect(total[0]).toBe("GRAND TOTAL");
    expect(total[total.length - 1]).toBe(12000);
    expect(total[total.length - 2]).toBe(35);
  });

  it("labels a single-customer export as that customer's total", () => {
    const { rows } = buildCustomerSalesCsv([customers[0]]);
    expect(rows[rows.length - 1][0]).toBe("CUSTOMER TOTAL");
  });
});
