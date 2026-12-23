import { describe, expect, it } from "vitest";
import {
  buyerSorts,
  changeNote,
  comparedMonths,
  comparesYearBefore,
  describeBuyers,
  matchesBuyer,
  reportedBuyer,
} from "../../utils/buyerList";
import { shareOf, wasDeleted } from "../../utils/salesList";

const DECEMBER = new Date("2026-12-23T10:00:00+05:30");
const APRIL = new Date("2026-04-10T10:00:00+05:30");
const [APR, MAY, JUN, JUL, AUG, SEP, OCT, NOV, DEC, JAN, FEB, MAR] = Array.from({ length: 12 }, (_, i) => i);

// `sold` gives [units, value, free] of a month by its place in the year.
const product = (id, medicineName, sold) => ({
  id,
  medicineName,
  monthlyData: Array.from({ length: 12 }, (_, i) => {
    const [quantity, revenue, free] = sold[i] || [0, 0, 0];
    return { quantity, revenue, free: free || 0 };
  }),
});
const customer = (customerId, customerName, products, more) => ({
  customerId,
  customerName,
  contact: "9800000001",
  address: "Example City",
  gstin: "",
  products,
  ...more,
});
const report = (financialYear, ...customers) => ({ financialYear, customers });
const each = (months, cell) => Object.fromEntries(months.map((month) => [month, cell]));

describe("describeBuyers", () => {
  it("adds up what a customer bought in every month", () => {
    const [row] = describeBuyers(
      {
        report: report(
          2026,
          customer("c1", "City Care", [
            product("m1", "AMOXICILLIN", { [APR]: [10, 100.1, 2], [NOV]: [5, 50] }),
            product("m2", "ZINC", { [APR]: [1, 0.2] }),
          ]),
        ),
      },
      DECEMBER,
    );
    expect(row).toMatchObject({ id: "c1", name: "City Care", address: "Example City", deleted: false });
    expect(row.months[APR]).toEqual({ units: 13, quantity: 11, free: 2, value: 100.3, bills: 0 });
    expect(row.total).toMatchObject({ units: 18, free: 2 });
    expect(row.medicines.map(({ name, total }) => [name, total.units])).toEqual([["AMOXICILLIN", 17], ["ZINC", 1]]);
  });

  it("holds the last three full months against the three before", () => {
    const buys = (id, sold) => customer(id, id, [product("m1", "ZINC", sold)]);
    const rows = describeBuyers(
      {
        report: report(
          2026,
          // What was bought in this month does not count yet.
          buys("less", { ...each([JUN, JUL, AUG], [1, 100]), ...each([SEP, OCT], [1, 100]), [DEC]: [9, 900] }),
          buys("a little less", { ...each([JUN, JUL, AUG], [1, 100]), [SEP]: [1, 201] }),
          buys("nothing", { [JUN]: [1, 100] }),
          buys("new", { [NOV]: [1, 100] }),
        ),
      },
      DECEMBER,
    );
    expect(rows.map(({ change, is }) => [change?.toFixed(2), is.less])).toEqual([
      ["-0.33", true],
      ["-0.33", false],
      ["-1.00", true],
      [undefined, false],
    ]);
    expect(rows[0]).toMatchObject({ recent: 200, earlier: 300 });
    expect(comparedMonths(DECEMBER)).toEqual({ recent: "September to November", earlier: "June to August" });
  });

  it("knows which medicines somebody stopped buying while they still buy others", () => {
    const zinc = product("m2", "ZINC", { [DEC]: [1, 10] });
    const stopped = (sold, ...others) =>
      describeBuyers({ report: report(2026, customer("c1", "A", [product("m1", "SYRUP", sold), ...others])) }, DECEMBER)[0]
        .stopped.length;
    expect(stopped(each([APR, JUN, OCT], [1, 10]), zinc)).toBe(1);
    // Bought last month, only twice, or together with everything else they bought.
    expect(stopped(each([APR, JUN, NOV], [1, 10]), zinc)).toBe(0);
    expect(stopped(each([APR, OCT], [1, 10]), zinc)).toBe(0);
    expect(stopped(each([APR, JUN, OCT], [1, 10]))).toBe(0);
    // A bill can be dated ahead.
    expect(stopped(each([APR, JUN, OCT, JAN], [1, 10]), zinc)).toBe(0);
  });

  it("reads the year before in the first half of a new one", () => {
    const rows = describeBuyers(
      {
        report: report(2026, customer("c1", "City Care", [product("m1", "ZINC", { [APR]: [4, 40] })])),
        before: report(
          2025,
          customer("c1", "City Care", [
            product("m1", "ZINC", { [MAR]: [5, 50] }),
            product("m2", "SYRUP", each([OCT, NOV, JAN], [1, 100])),
            product("m3", "OLD", each([MAY, JUN, JUL], [1, 100])),
          ]),
          customer("c2", "Apollo", [product("m1", "ZINC", { [OCT]: [5, 50], [FEB]: [1, 10] })]),
          customer("c3", "Long Gone", [product("m1", "ZINC", { [SEP]: [5, 50] })]),
        ),
      },
      APRIL,
    );
    // Nobody is there for what they bought before the months that are compared.
    expect(rows.map(({ name }) => name)).toEqual(["City Care", "Apollo"]);
    const [care, apollo] = rows;
    expect(care.medicines.map(({ name }) => name)).toEqual(["ZINC", "SYRUP"]);
    expect(care).toMatchObject({ recent: 150, earlier: 200, change: -0.25 });
    expect(care.total).toMatchObject({ units: 4, value: 40 });
    expect(care.stopped).toMatchObject([{ name: "SYRUP", lastBought: "2026-01" }]);
    expect(apollo).toMatchObject({ recent: 10, earlier: 50, customer: undefined, is: { less: true, stopped: false } });
    expect(apollo.total.units).toBe(0);
  });

  it("claims nothing about a year that is over", () => {
    const [row] = describeBuyers(
      { report: report(2025, customer("c1", "A", [product("m1", "ZINC", each([APR, MAY, JUN], [1, 10]))])) },
      DECEMBER,
    );
    expect(row).toMatchObject({ change: null, stopped: [], is: { less: false, stopped: false } });
  });

  it("asks for the year before only while it is compared with", () => {
    const at = (date) => new Date(`${date}T10:00:00+05:30`);
    expect(comparesYearBefore(2026, at("2026-04-01"))).toBe(true);
    expect(comparesYearBefore(2026, at("2026-09-30"))).toBe(true);
    expect(comparesYearBefore(2026, at("2026-10-01"))).toBe(false);
    expect(comparesYearBefore(2025, at("2026-04-01"))).toBe(false);
  });
});

describe("a search", () => {
  const [row] = describeBuyers(
    {
      report: report(
        2026,
        customer(
          "c1",
          "City Care",
          [
            product("m1", "PARACETAMOL 650", { [JUL]: [10, 100, 1], [OCT]: [5, 50.5] }),
            product("m2", "ZINC", { [JUL]: [1, 10], [DEC]: [1, 10] }),
          ],
          { gstin: "06AAAAA0000A1Z5", monthlyTotals: "as reported", totalQuantity: 17, totalRevenue: 170.5 },
        ),
      ),
    },
    DECEMBER,
  );

  it("keeps a customer whole when it finds them", () => {
    for (const search of ["", "  ", "city", "CARE city", "98000", "06aaaaa", "example"]) {
      expect(matchesBuyer(row, search)).toBe(true);
    }
    expect(matchesBuyer(row, "zzz")).toBe(false);
    expect(matchesBuyer(row, "zinc 650")).toBe(false);
  });

  it("leaves only the medicine it finds", () => {
    const found = matchesBuyer(row, "city paracetamol");
    expect(found).toMatchObject({ id: "c1", name: "City Care", narrowed: true, recent: 50.5, earlier: 100 });
    expect(found.medicines.map(({ name }) => name)).toEqual(["PARACETAMOL 650"]);
    expect(found.total).toMatchObject({ units: 16, value: 150.5 });
  });

  it("exports the same", () => {
    expect(reportedBuyer(row)).toBe(row.customer);
    const kept = reportedBuyer(matchesBuyer(row, "paracetamol"));
    expect(kept.products.map(({ id }) => id)).toEqual(["m1"]);
    expect(kept).toMatchObject({ customerName: "City Care", totalQuantity: 15, totalRevenue: 150.5 });
    expect(kept.monthlyTotals[JUL]).toEqual({ quantity: 10, free: 1, revenue: 100 });
  });
});

describe("what the list says", () => {
  it("names a difference only when it is one", () => {
    expect([null, 0.09, -0.094, 0.15, -0.61, -1, 1.4, 6].map(changeNote)).toEqual([
      "",
      "steady",
      "steady",
      "up 15%",
      "down 61%",
      "down 100%",
      "up 140%",
      "up over 200%",
    ]);
  });

  it("sorts by the chosen months, or by who fell most", () => {
    const row = (name, values, recent, earlier) => ({
      name,
      months: values.map((value) => ({ units: 0, quantity: 0, free: 0, value, bills: 0 })),
      recent,
      earlier,
      change: earlier > 0 ? recent / earlier - 1 : null,
    });
    const rows = [row("A", [1, 9], 5, 0), row("B", [5, 1], 10, 90), row("C", [3, 3], 0, 20)];
    const sorted = (id, period) => {
      const { compare } = buyerSorts(period, true).find((sort) => sort.id === id);
      return [...rows].sort(compare).map(({ name }) => name).join("");
    };
    expect(sorted("most")).toBe("ABC");
    expect(sorted("most", new Set([0]))).toBe("BCA");
    expect(sorted("least")).toBe("BCA");
    expect(sorted("fell")).toBe("BCA");
    expect(buyerSorts(undefined, false).map(({ id }) => id)).toEqual(["most", "least", "name"]);
  });

  it("tells a deleted customer from one with that name", () => {
    expect(wasDeleted({ customerId: "c1", customerName: "Walk-in Customer", address: "" })).toBe(true);
    expect(wasDeleted({ customerId: null, customerName: "Walk-in Customer" })).toBe(true);
    expect(wasDeleted({ customerId: "c1", customerName: "Walk-in Customer", address: "Example City" })).toBe(false);
    expect([shareOf(12, 100), shareOf(0.4, 100), shareOf(1, 0)]).toEqual(["12%", "under 1%", "under 1%"]);
  });
});
