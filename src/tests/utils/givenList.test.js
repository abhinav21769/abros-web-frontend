import { describe, expect, it } from "vitest";
import {
  describeGiven,
  formatGiven,
  GIVEN_SORTS,
  givenIn,
  givenSince,
  givenYears,
  groupRows,
  matchesGiven,
  runsOutAt,
  sumGiven,
} from "../../utils/givenList";

const now = new Date("2026-12-23T10:00:00+05:30");
const entry = (id, date, customerName, amount, remarks = "") => ({
  _id: id,
  date: `${date}T00:00:00+05:30`,
  createdAt: `${date}T12:00:00+05:30`,
  customerName,
  amount,
  remarks,
});
const rows = describeGiven([
  entry("a", "2025-10-17", "City Care", 500, "Diwali hamper"),
  entry("b", "2026-11-05", " city  care ", 700.5, "Diwali hamper"),
  entry("c", "2026-11-06", "Apollo", 900, "Diwali sweets"),
  entry("d", "2026-04-01", "Apollo", 100),
]);
const ids = (list) => list.map(({ id }) => id).join("");
const sorted = (list, id) => ids([...list].sort(GIVEN_SORTS.find((sort) => sort.id === id).compare));

describe("describeGiven", () => {
  it("puts the newest first, by the month in India", () => {
    expect(ids(rows)).toBe("cbda");
    expect(rows[2]).toMatchObject({ month: "2026-04", amount: 100, remarks: "" });
    expect(describeGiven()).toEqual([]);
  });

  it("takes two spellings of a name for one customer", () => {
    expect([...groupRows(rows, (row) => row.customer).keys()]).toEqual(["apollo", "city care"]);
  });

  it("keeps the order in which two of one day were written down", () => {
    const day = "2026-05-01T00:00:00+05:30";
    const two = [
      { _id: "x", date: day, createdAt: "2026-05-01T05:00:00Z", customerName: "A", amount: 1 },
      { _id: "y", date: day, createdAt: "2026-05-01T06:00:00Z", customerName: "A", amount: 1 },
    ];
    expect(ids(describeGiven(two))).toBe("yx");
  });
});

describe("the sums", () => {
  it("adds up to the paisa, and only writes the paise that are there", () => {
    expect(sumGiven([{ amount: 0.1 }, { amount: 0.2 }])).toBe(0.3);
    expect(formatGiven(148700)).toBe("₹1,48,700");
    expect(formatGiven(700.5)).toBe("₹700.50");
  });

  it("knows what each customer was given in the picked months", () => {
    const november = givenIn(rows, { months: ["2026-11"] });
    expect(november.map(({ id, given }) => [id, given])).toEqual([["c", 900], ["b", 700.5]]);
    expect(givenIn(rows, null).map(({ given }) => given)).toEqual([1000, 1200.5, 1000, 1200.5]);
  });

  it("adds up what was given since the bills begin", () => {
    // 1 January is 356 days before 23 December.
    expect(givenSince(rows, { from: -356 }, now)).toBe(1700.5);
  });
});

describe("givenYears", () => {
  it("has a row for each financial year, the newest first", () => {
    const [current, before, ...older] = givenYears(rows, rows, now);
    expect(older).toEqual([]);
    expect(current).toMatchObject({ label: "2026-27", title: "FY 2026-27", count: 3, amount: 1700.5 });
    expect(current.months[7]).toEqual({
      key: "2026-11",
      short: "Nov",
      title: "November 2026",
      count: 2,
      amount: 1600.5,
    });
    expect(before.months[6]).toMatchObject({ key: "2025-10", amount: 500 });
  });

  it("keeps the years when a search leaves nothing in one", () => {
    const years = givenYears(rows, rows.filter((row) => matchesGiven(row, "sweets")), now);
    expect(years.map(({ label, amount }) => [label, amount])).toEqual([
      ["2026-27", 900],
      ["2025-26", 0],
    ]);
  });

  it("starts with the year that is running and stops after three", () => {
    const old = describeGiven(["2020", "2021", "2022"].map((y) => entry(y, `${y}-05-01`, "A", 1)));
    expect(givenYears(old, old, now).map(({ label }) => label)).toEqual(["2026-27", "2022-23", "2021-22"]);
  });
});

describe("finding and sorting", () => {
  it("needs every word, in the name or the remarks", () => {
    expect(["city hamper", "DIWALI", ""].every((text) => matchesGiven(rows[1], text))).toBe(true);
    expect(matchesGiven(rows[1], "city sweets")).toBe(false);
  });

  it("puts the customer who was given most first, and keeps their entries together", () => {
    const all = givenIn(rows, null);
    expect(sorted(all, "customer")).toBe("bacd");
    expect(sorted(all, "newest")).toBe("cbda");
    expect(sorted(all, "oldest")).toBe("adbc");
  });
});

describe("runsOutAt", () => {
  it("reads what the server says, and nothing else", () => {
    expect(runsOutAt("30m", 1000)).toBe(1_801_000);
    expect(runsOutAt(undefined)).toBeNull();
    expect(runsOutAt("soon")).toBeNull();
  });
});
