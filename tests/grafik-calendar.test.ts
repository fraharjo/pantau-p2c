import { describe, it, expect } from "vitest";
import {
  addDaysIsoKey,
  buildMondayFirstCalendarGrid,
  formatIsoDateKey,
  formatShortIndonesianDate,
  parseIsoDateKey,
} from "@/components/GrafikDatePicker";
import { buildCalendarSummaryMap } from "@/lib/calendarSummary";
import type { Kp2cReport } from "@/lib/types";

describe("GrafikDatePicker timezone-safe ISO helpers", () => {
  it("parses and formats YYYY-MM-DD without off-by-one shift", () => {
    const parsed = parseIsoDateKey("2026-12-26");
    expect(parsed).toEqual({ year: 2026, monthIndex: 11, day: 26 });
    expect(formatIsoDateKey(2026, 11, 26)).toBe("2026-12-26");
    expect(formatShortIndonesianDate("2026-12-26")).toBe("Sab, 26 Des 2026");
    expect(addDaysIsoKey("2026-12-26", -1)).toBe("2026-12-25");
    expect(addDaysIsoKey("2026-01-01", -1)).toBe("2025-12-31");
  });

  it("builds Monday-first calendar grid for Desember 2026", () => {
    // 2026-12-01 is Tuesday -> 1 leading blank (Monday)
    const cells = buildMondayFirstCalendarGrid(2026, 11);
    expect(cells[0]).toBeNull();
    expect(cells[1]).toEqual({ day: 1, dateKey: "2026-12-01" });
    expect(cells[cells.length - 1]).toEqual({ day: 31, dateKey: "2026-12-31" });
  });
});

describe("buildCalendarSummaryMap", () => {
  it("computes peak level, peak TMA, and station per date filtered by month", () => {
    const reports: Kp2cReport[] = [
      {
        tweetId: "r1",
        tweetUrl: "https://x.com/kp2c_info/status/r1",
        postedAt: "2026-12-24T12:00:00Z", // 19:00 WIB on 2026-12-24
        rawText: "Info KP2C\nKamis 24/12/2026\nPos Cikeas: Siaga 2",
        summaryLevel: "SIAGA_2",
        readings: [
          { stationId: "cileungsi", normalLimitCm: 100, observedTime: "19.00", tmaCm: 80, weather: "hujan" },
          { stationId: "cikeas", normalLimitCm: 200, observedTime: "19.00", tmaCm: 285, weather: "hujan" },
          { stationId: "p2c", normalLimitCm: 350, observedTime: "19.00", tmaCm: 260, weather: "mendung" },
        ],
      },
    ];

    const summaryDec = buildCalendarSummaryMap(reports, "2026-12");
    expect(summaryDec["2026-12-24"]).toBeDefined();
    expect(summaryDec["2026-12-24"].maxLevel).toBe("SIAGA_2");
    expect(summaryDec["2026-12-24"].peakTma).toBe(285);
    expect(summaryDec["2026-12-24"].station).toBe("Hulu Cikeas");

    const summaryNov = buildCalendarSummaryMap(reports, "2026-11");
    expect(summaryNov).toEqual({});
  });
});
