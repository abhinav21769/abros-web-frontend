// The CSV export of the Product sales page. Units always mean quantity + free.

export const QUARTER_COLUMNS = [
  { key: "q1", label: "Q1 (Apr – Jun)", short: "Q1", index: 0 },
  { key: "q2", label: "Q2 (Jul – Sep)", short: "Q2", index: 1 },
  { key: "q3", label: "Q3 (Oct – Dec)", short: "Q3", index: 2 },
  { key: "q4", label: "Q4 (Jan – Mar)", short: "Q4", index: 3 },
];

export const MONTH_COLUMNS = [
  ["Apr", "April", 4],
  ["May", "May", 5],
  ["Jun", "June", 6],
  ["Jul", "July", 7],
  ["Aug", "August", 8],
  ["Sep", "September", 9],
  ["Oct", "October", 10],
  ["Nov", "November", 11],
  ["Dec", "December", 12],
  ["Jan", "January", 1],
  ["Feb", "February", 2],
  ["Mar", "March", 3],
].map(([short, label, monthNumber], index) => ({
  key: `m${monthNumber}`,
  label: short,
  fullLabel: label,
  short,
  index,
  monthNumber,
}));

const EMPTY_CELL = { quantity: 0, free: 0, revenue: 0 };

/** The columns of the export. `months`: the places in the year it is limited to, if any. */
export function exportColumns(breakdown, months) {
  if (breakdown === "monthly") {
    return MONTH_COLUMNS.filter(({ index }) => !months || months.includes(index));
  }
  return QUARTER_COLUMNS.filter(
    ({ index }) => !months || [0, 1, 2].every((i) => months.includes(index * 3 + i)),
  );
}

function periodList(product, breakdown) {
  return (breakdown === "monthly" ? product.monthlyData : product.quarterlyData) || [];
}

export function cellFigures(product, breakdown, column) {
  const cell = periodList(product, breakdown)[column.index] || EMPTY_CELL;
  return {
    units: (cell.quantity || 0) + (cell.free || 0),
    revenue: cell.revenue || 0,
  };
}

// Always the full financial year, whatever period is shown, so a filtered view
// still has a stable year-to-date figure to compare against.
export function rowTotals(product) {
  let units = 0;
  let revenue = 0;
  for (const quarter of product.quarterlyData || []) {
    units += (quarter.quantity || 0) + (quarter.free || 0);
    revenue += quarter.revenue || 0;
  }
  return { units, revenue: Math.round(revenue * 100) / 100 };
}

export function columnTotals(products, breakdown, columns) {
  return columns.map((column) => {
    let units = 0;
    let revenue = 0;
    for (const product of products) {
      const cell = cellFigures(product, breakdown, column);
      units += cell.units;
      revenue += cell.revenue;
    }
    return { units, revenue: Math.round(revenue * 100) / 100 };
  });
}

export function grandTotals(products) {
  let units = 0;
  let revenue = 0;
  for (const product of products) {
    const row = rowTotals(product);
    units += row.units;
    revenue += row.revenue;
  }
  return { units, revenue: Math.round(revenue * 100) / 100 };
}

export function buildProductSalesCsv(products, breakdown, columns) {
  const headers = [
    "Product Name",
    ...columns.flatMap((column) => [
      `${column.label} Qty`,
      `${column.label} Revenue (Rs)`,
    ]),
    "Total Qty Sold",
    "Total Revenue (Rs)",
  ];

  const rows = products.map((product) => {
    const cells = columns.flatMap((column) => {
      const cell = cellFigures(product, breakdown, column);
      return [cell.units, cell.revenue];
    });
    const total = rowTotals(product);
    return [product.medicineName || "", ...cells, total.units, total.revenue];
  });

  const grand = grandTotals(products);
  rows.push([
    "GRAND TOTAL",
    ...columnTotals(products, breakdown, columns).flatMap((cell) => [cell.units, cell.revenue]),
    grand.units,
    grand.revenue,
  ]);

  return { headers, rows };
}
