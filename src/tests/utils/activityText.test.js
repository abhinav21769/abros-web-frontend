import { describe, expect, it } from "vitest";
import { describeActivity, describeChanges, formatMoment } from "../../utils/activityText";

const entry = (extra) => ({ subject: "bill", label: "AH-2026-01", billType: "sale", actor: { name: "Asha", user: "u1" }, subjectId: "x", ...extra });

describe("describeActivity", () => {
  it.each([
    [{ action: "created" }, "made sale bill AH-2026-01"],
    [{ action: "deleted", billType: "purchase", label: "PO-2026-01" }, "deleted purchase bill PO-2026-01"],
    [{ action: "updated", changes: [{ field: "notes" }] }, "changed sale bill AH-2026-01"],
    [{ action: "updated", changes: [{ field: "status", from: "pending", to: "paid" }] }, "marked sale bill AH-2026-01 paid"],
    [{ subject: "user", action: "created", label: "ravi" }, "added the account ravi"],
    [{ subject: "user", action: "password", label: "asha", subjectId: "u1" }, "changed their own password"],
    [{ subject: "user", action: "password", label: "ravi" }, "set a new password for ravi"],
  ])("%o", (extra, text) => {
    expect(describeActivity(entry(extra))).toBe(text);
  });
});

describe("describeChanges", () => {
  it("writes values the way the app shows them", () => {
    expect(
      describeChanges([
        { field: "total", from: 210, to: 315 },
        { field: "status", from: "pending", to: "paid" },
        { field: "paidAt", from: null, to: "2026-12-24T18:30:00.000Z" },
        { field: "role", from: "viewer", to: "admin" },
        { field: "isActive", from: true, to: false },
      ]),
    ).toEqual([
      { label: "Total", from: "₹210.00", to: "₹315.00" },
      { label: "Status", from: "Unpaid", to: "Paid" },
      { label: "Paid on", from: "Nothing", to: "25 Dec 2026" },
      { label: "Role", from: "Viewer", to: "Admin" },
      { label: "Can sign in", from: "Yes", to: "No" },
    ]);
  });

  it("shows only the medicines that differ", () => {
    expect(
      describeChanges([{ field: "items", from: ["A: 1 at 10", "B: 2 at 5"], to: ["A: 1 at 10", "B: 3 at 5"] }]),
    ).toEqual([
      { label: "Was", to: "B: 2 at 5" },
      { label: "Now", to: "B: 3 at 5" },
    ]);
  });
});

it("gives the time in India", () => {
  expect(formatMoment("2026-12-24T19:00:00.000Z")).toMatch(/^25 Dec 2026, 12:30\sam$/i);
});
