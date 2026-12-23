import { describe, expect, it } from "vitest";
import {
  ageBandOf,
  billAge,
  groupByMonth,
  matchesBill,
  oldestFirst,
  otherUnpaid,
  sumByAge,
} from "../../utils/billList";

const now = new Date("2026-12-23T10:00:00+05:30");
const bill = (id, day, extra = {}) => ({
  _id: id,
  invoiceNumber: `AH-2026-${id}`,
  invoiceDate: `${day}T00:00:00+05:30`,
  createdAt: `${day}T06:00:00Z`,
  customer: { _id: "c1", name: "City Care" },
  total: 100,
  ...extra,
});

describe("how long a bill has waited", () => {
  it("counts whole days in India, whatever the hour", () => {
    expect(billAge(bill("1", "2026-12-23"), now)).toBe(0);
    expect(billAge(bill("1", "2026-12-22"), new Date("2026-12-22T19:00:00Z"))).toBe(1);
    expect(billAge(bill("1", "2026-12-25"), now)).toBe(0);
  });

  it("puts each limit in the younger band", () => {
    const band = (day) => ageBandOf(bill("1", day), now);
    expect(band("2026-11-23")).toBe("30");
    expect(band("2026-11-22")).toBe("60");
    expect(band("2026-10-24")).toBe("60");
    expect(band("2026-10-23")).toBe("90");
    expect(band("2026-09-24")).toBe("90");
    expect(band("2026-09-23")).toBe("over");
  });

  it("adds every unpaid bill up once", () => {
    const bands = sumByAge(
      [
        bill("1", "2026-12-20", { total: 50 }),
        bill("2", "2026-12-01", { total: 150 }),
        bill("3", "2026-01-01", { total: 400 }),
      ],
      now,
    );
    expect(bands.map((b) => [b.id, b.count, b.amount, b.share])).toEqual([
      ["30", 2, 200, 0.5],
      ["60", 0, 0, 0],
      ["90", 0, 0, 0],
      ["over", 1, 400, 1],
    ]);
    expect(sumByAge([], now).every((b) => b.share === 0)).toBe(true);
  });
});

describe("bills by month", () => {
  it("puts a late entry under its own month and heads each month once", () => {
    const months = groupByMonth([
      bill("4", "2026-12-20"),
      bill("3", "2026-10-02"),
      bill("2", "2026-12-18"),
      bill("1", "2026-11-30"),
    ]);
    expect(months.map((m) => [m.title, m.bills.map((b) => b._id)])).toEqual([
      ["December 2026", ["4", "2"]],
      ["November 2026", ["1"]],
      ["October 2026", ["3"]],
    ]);
  });

  it("keeps the order bills of one day arrived in", () => {
    const [month] = groupByMonth([bill("3", "2026-12-20"), bill("2", "2026-12-20"), bill("1", "2026-12-20")]);
    expect(month.bills.map((b) => b._id)).toEqual(["3", "2", "1"]);
  });

  it("lists unpaid bills oldest first", () => {
    const same = "2026-12-20T00:00:00+05:30";
    const bills = [
      bill("late", "2026-12-20", { invoiceDate: same, createdAt: "2026-12-20T09:00:00Z" }),
      bill("early", "2026-12-20", { invoiceDate: same, createdAt: "2026-12-20T05:00:00Z" }),
      bill("old", "2026-11-02"),
    ];
    expect(oldestFirst(bills).map((b) => b._id)).toEqual(["old", "early", "late"]);
    expect(groupByMonth(bills, { oldest: true }).map((m) => m.title)).toEqual([
      "November 2026",
      "December 2026",
    ]);
  });
});

describe("finding bills among the unpaid", () => {
  const sale = bill("7", "2026-12-20", { customer: { name: "City Care", contact: "9800000010" } });
  const purchase = { invoiceNumber: "PO-2026-3", supplier: "Example Pharma", supplierContact: "9811111111" };

  it("looks where the server looks", () => {
    ["ah-2026-7", "CITY", " care ", "0010"].forEach((search) =>
      expect(matchesBill(sale, { search })).toBe(true),
    );
    ["pharma", "98111"].forEach((search) => expect(matchesBill(purchase, { search })).toBe(true));
    expect(matchesBill(sale, { search: "metro" })).toBe(false);
  });

  it("treats a bill without a payment type as credit", () => {
    expect(matchesBill(sale, { paymentType: "credit" })).toBe(true);
    expect(matchesBill(sale, { paymentType: "cash" })).toBe(false);
  });

  it("finds what the same party owes besides this bill", () => {
    const unpaid = [
      bill("1", "2026-12-01"),
      bill("2", "2026-12-02"),
      bill("3", "2026-12-03", { customer: { _id: "c2", name: "City Care" } }),
      { ...purchase, _id: "4", invoiceType: "purchase" },
      { ...purchase, _id: "5", invoiceType: "purchase" },
    ];
    expect(otherUnpaid(unpaid[0], unpaid).map((b) => b._id)).toEqual(["2"]);
    expect(otherUnpaid(unpaid[3], unpaid).map((b) => b._id)).toEqual(["5"]);
  });
});
