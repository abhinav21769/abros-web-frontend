// The CSV export of the Customer sales page.

export const MONTH_HEADERS = [
  "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar",
];

// Month totals across a set of customers; equals the report's grand totals when all are given.
export function sumMonthlyTotals(customers) {
  const months = MONTH_HEADERS.map(() => ({ quantity: 0, free: 0, revenue: 0 }));
  for (const customer of customers || []) {
    (customer.monthlyTotals || []).forEach((cell, index) => {
      if (!months[index]) return;
      months[index].quantity += Number(cell?.quantity) || 0;
      months[index].free += Number(cell?.free) || 0;
      months[index].revenue += Number(cell?.revenue) || 0;
    });
  }
  return months;
}

export function buildCustomerSalesCsv(customers) {
  const headers = [
    "Customer Name",
    "Product Name",
    "Contact",
    "GSTIN",
    ...MONTH_HEADERS.flatMap((month) => [`${month} Qty`, `${month} Rev (Rs)`]),
    "Total Qty",
    "Total Revenue (Rs)",
  ];

  const rows = [];
  for (const customer of customers) {
    for (const product of customer.products || []) {
      const cells = (product.monthlyData || []).flatMap((cell) => [
        cell.quantity || 0,
        cell.revenue || 0,
      ]);
      rows.push([
        customer.customerName || "",
        product.medicineName || "",
        customer.contact || "",
        customer.gstin || "",
        ...cells,
        product.totalQuantity || 0,
        product.totalRevenue || 0,
      ]);
    }
  }

  const months = sumMonthlyTotals(customers);
  rows.push([
    customers.length === 1 ? "CUSTOMER TOTAL" : "GRAND TOTAL",
    "",
    "",
    "",
    ...months.flatMap((cell) => [cell.quantity, cell.revenue]),
    customers.reduce((sum, c) => sum + (Number(c.totalQuantity) || 0), 0),
    customers.reduce((sum, c) => sum + (Number(c.totalRevenue) || 0), 0),
  ]);

  return { headers, rows };
}
