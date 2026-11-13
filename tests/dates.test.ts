import { describe, expect, it } from "vitest";
import { daysBetween, isIsoDate, isOverdue, todayUtc, validateLoanRange } from "../convex/lib/dates";

describe("loan dates", () => {
  it("validates calendar dates", () => {
    expect(isIsoDate("2026-02-28")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("26-2-1")).toBe(false);
  });

  it("formats today in UTC", () => {
    expect(todayUtc(Date.parse("2026-11-13T23:59:00Z"))).toBe("2026-11-13");
  });

  it("validates ranges", () => {
    const today = "2026-11-13";
    expect(validateLoanRange("2026-11-13", "2026-11-15", today)).toBeNull();
    expect(validateLoanRange("2026-11-12", "2026-11-15", today)).toMatch(/past/);
    expect(validateLoanRange("2026-11-15", "2026-11-14", today)).toMatch(/after/);
    expect(validateLoanRange("2026-11-13", "2026-12-12", today)).toBeNull(); // 30 days inclusive
    expect(validateLoanRange("2026-11-13", "2026-12-13", today)).toMatch(/at most 30/);
  });

  it("detects overdue loans and counts days", () => {
    expect(isOverdue("2026-11-12", "2026-11-13")).toBe(true);
    expect(isOverdue("2026-11-13", "2026-11-13")).toBe(false);
    expect(daysBetween("2026-11-05", "2026-11-13")).toBe(8);
  });
});
