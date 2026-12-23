import { describe, it, expect } from "vitest";
import {
  addDaysToDateKey,
  buildDateStripSlots,
  formatSelectedDateHeader,
  getDefaultStripStart,
  isDateInStrip,
  shiftStripStart,
  type DailyChartGroup,
} from "@/lib/flood";

function makeGroup(dateKey: string): DailyChartGroup {
  return {
    dateKey,
    label: dateKey,
    points: [],
    highestLevel: "NORMAL",
    latestReport: null,
  };
}

describe("date strip window state", () => {
  it("strip 12–16: clicking 15 then 16 keeps strip strictly at 12–16", () => {
    const groups = [
      makeGroup("2026-12-16"),
      makeGroup("2026-12-15"),
      makeGroup("2026-12-14"),
      makeGroup("2026-12-13"),
      makeGroup("2026-12-12"),
    ];

    const stripStart = getDefaultStripStart(groups, 5);
    expect(stripStart).toBe("2026-12-12");

    // Initial render
    const initial = buildDateStripSlots(groups, 5, stripStart).map((s) => s.dateKey);
    expect(initial).toEqual([
      "2026-12-12",
      "2026-12-13",
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
    ]);

    // Simulate clicking 15 (only selectedDate changes, stripStart stays untouched)
    let selectedDate = "2026-12-15";
    expect(isDateInStrip(selectedDate, stripStart, 5)).toBe(true);
    const afterClick15 = buildDateStripSlots(groups, 5, stripStart).map((s) => s.dateKey);
    expect(afterClick15).toEqual([
      "2026-12-12",
      "2026-12-13",
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
    ]);

    // Simulate clicking 16 (only selectedDate changes, stripStart stays untouched)
    selectedDate = "2026-12-16";
    expect(isDateInStrip(selectedDate, stripStart, 5)).toBe(true);
    const afterClick16 = buildDateStripSlots(groups, 5, stripStart).map((s) => s.dateKey);
    expect(afterClick16).toEqual([
      "2026-12-12",
      "2026-12-13",
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
    ]);
  });

  it("shifts by ±5 days with arrows and clamps right edge to maxDateKey", () => {
    const maxDateKey = "2026-12-23";
    const initialStart = "2026-12-19"; // strip 19–23

    const prev = shiftStripStart(initialStart, -5, maxDateKey, 5);
    expect(prev).toBe("2026-12-14"); // strip 14–18

    const prevAgain = shiftStripStart(prev, -5, maxDateKey, 5);
    expect(prevAgain).toBe("2026-12-09"); // strip 09–13

    const next = shiftStripStart(prev, 5, maxDateKey, 5);
    expect(next).toBe("2026-12-19"); // strip 19–23

    // Cannot shift past maxDateKey
    const clamped = shiftStripStart(initialStart, 5, maxDateKey, 5);
    expect(clamped).toBe("2026-12-19");
  });

  it("isDateInStrip detects dates inside vs outside the current 5-day window", () => {
    const stripStart = "2026-12-12"; // 12–16
    expect(isDateInStrip("2026-12-11", stripStart, 5)).toBe(false);
    expect(isDateInStrip("2026-12-12", stripStart, 5)).toBe(true);
    expect(isDateInStrip("2026-12-15", stripStart, 5)).toBe(true);
    expect(isDateInStrip("2026-12-16", stripStart, 5)).toBe(true);
    expect(isDateInStrip("2026-12-17", stripStart, 5)).toBe(false);
  });

  it("addDaysToDateKey crosses month boundaries cleanly", () => {
    expect(addDaysToDateKey("2026-12-01", -1)).toBe("2026-11-30");
    expect(addDaysToDateKey("2026-12-30", 3)).toBe("2027-01-02");
  });

  it("formatSelectedDateHeader formats selected date in Asia/Jakarta with optional time", () => {
    const withTime = formatSelectedDateHeader("2026-12-15", "18.00");
    expect(withTime).toContain("15");
    expect(withTime).toContain("pukul 18.00");

    const withoutTime = formatSelectedDateHeader("2026-12-15");
    expect(withoutTime).toContain("15");
    expect(withoutTime).not.toContain("pukul");
  });
});
