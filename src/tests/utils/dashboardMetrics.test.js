import { describe, expect, it } from "vitest";
import { daysUntil, formatRecentDate } from "../../utils/dashboardMetrics";

// 12:00 IST on 4 Nov 2026
const NOW = new Date("2026-11-04T06:30:00Z");

describe("daysUntil", () => {
  it("counts IST calendar days, not 24-hour blocks", () => {
    expect(daysUntil("2026-11-04T00:00:00+05:30", NOW)).toBe(0);
    expect(daysUntil("2026-11-05T00:00:00+05:30", NOW)).toBe(1);
    expect(daysUntil("2026-12-04T00:00:00+05:30", NOW)).toBe(30);
    expect(daysUntil("2026-11-01T00:00:00+05:30", NOW)).toBe(-3);
  });

  it("treats a late-evening UTC timestamp as the next IST day", () => {
    // 20:00 UTC on 4 Nov is 01:30 IST on 5 Nov
    expect(daysUntil("2026-11-04T20:00:00Z", NOW)).toBe(1);
  });

  it("returns null for missing or invalid dates", () => {
    expect(daysUntil(null, NOW)).toBeNull();
    expect(daysUntil("not a date", NOW)).toBeNull();
  });
});

describe("formatRecentDate", () => {
  it("drops the year within the current IST year", () => {
    expect(formatRecentDate("2026-11-03T00:00:00+05:30", NOW)).toBe("03 Nov");
  });

  it("keeps the year for other years", () => {
    expect(formatRecentDate("2025-12-28T00:00:00+05:30", NOW)).toBe("28 Dec 2025");
  });

  it("shows a dash for missing dates", () => {
    expect(formatRecentDate(null, NOW)).toBe("—");
  });
});
