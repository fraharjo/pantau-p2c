import { describe, it, expect } from "vitest";
import {
  STATION_META,
  buildChartSeries,
  classifyP2CLevel,
  formatTma,
  getArrivalWindowText,
  getEffectiveReadings,
  getLatestDayMergedReadings,
  getLatestStationReadingAcrossHistory,
  getPrimaryStation,
  projectP2CPeak,
  projectP2CSeries,
  evaluateAlertTrigger,
  isDataStale,
  isReportDataStale,
  parseReadingsFromRawText,
  parseStationLevelsFromRawText,
} from "@/lib/flood";
import type { Kp2cReport } from "@/lib/types";

function makeReport(overrides: {
  id?: string;
  cileungsi?: number;
  cikeas?: number;
  p2c?: number;
  bekasi?: number;
}): Kp2cReport {
  const p2c = overrides.p2c ?? 170;
  return {
    tweetId: overrides.id ?? "t1",
    tweetUrl: "https://x.com/kp2c_info/status/1",
    postedAt: "2026-12-21T14:00:00.000Z",
    rawText: "Info KP2C",
    summaryLevel: classifyP2CLevel(p2c),
    readings: [
      {
        stationId: "cileungsi",
        normalLimitCm: 100,
        observedTime: "21.00",
        tmaCm: overrides.cileungsi ?? 50,
        weather: "mendung",
      },
      {
        stationId: "cikeas",
        normalLimitCm: 200,
        observedTime: "21.00",
        tmaCm: overrides.cikeas ?? 140,
        weather: "mendung",
      },
      {
        stationId: "p2c",
        normalLimitCm: 350,
        observedTime: "21.00",
        tmaCm: p2c,
        weather: "mendung",
      },
      {
        stationId: "bekasi",
        normalLimitCm: 250,
        observedTime: "21.00",
        tmaCm: overrides.bekasi ?? 210,
        weather: "mendung",
      },
    ],
  };
}

describe("STATION_META", () => {
  it("uses exact KP2C normal limits", () => {
    expect(STATION_META.cileungsi.normalLimitCm).toBe(100);
    expect(STATION_META.cikeas.normalLimitCm).toBe(200);
    expect(STATION_META.p2c.normalLimitCm).toBe(350);
    expect(STATION_META.bekasi.normalLimitCm).toBe(250);
  });
});

describe("classifyP2CLevel", () => {
  it("handles exact KP2C boundary thresholds without off-by-one errors", () => {
    expect(classifyP2CLevel(349)).toBe("NORMAL");
    expect(classifyP2CLevel(350)).toBe("NORMAL");
    expect(classifyP2CLevel(351)).toBe("SIAGA_3");
    expect(classifyP2CLevel(450)).toBe("SIAGA_3");
    expect(classifyP2CLevel(451)).toBe("SIAGA_2");
    expect(classifyP2CLevel(550)).toBe("SIAGA_2");
    expect(classifyP2CLevel(551)).toBe("SIAGA_1");
    expect(classifyP2CLevel(600)).toBe("SIAGA_1");
  });
});

describe("projectP2CPeak", () => {
  it("projects higher peak when upstream rivers exceed normal limits", () => {
    const low = projectP2CPeak(50, 140);
    const high = projectP2CPeak(320, 350);
    expect(high).toBeGreaterThan(low);
    expect(high).toBeGreaterThan(550);
  });

  it("stays bounded inside [70, 730]", () => {
    expect(projectP2CPeak(0, 0)).toBeGreaterThanOrEqual(70);
    expect(projectP2CPeak(900, 900)).toBeLessThanOrEqual(730);
  });

  it("anchors normal conditions to currentP2cCm instead of jumping to 155 cm", () => {
    // 23/12/2026 16.30: Cil=30, Cik=100, P2C=80 -> stays stable at 80 cm
    expect(projectP2CPeak(30, 100, 80)).toBe(80);
  });

  it("saturates concavely on extreme flood (Cil 500++) near 690-725 cm instead of linear overshoot", () => {
    // 18/12/2026: Cil=500, Cik=120 -> actual P2C peak 690 cm
    const peak = projectP2CPeak(500, 120);
    expect(peak).toBeGreaterThanOrEqual(660);
    expect(peak).toBeLessThanOrEqual(730);
  });

  it("reflects Cikeas-dominant surge when Cikeas exceeds 200 cm", () => {
    // 20/12/2026: Cil=130, Cik=250 -> actual P2C 340-350 cm vs 23/12 Cil=130, Cik=110 -> 210 cm
    const withCikeas = projectP2CPeak(130, 250);
    const withoutCikeas = projectP2CPeak(130, 110);
    expect(withCikeas).toBeGreaterThan(withoutCikeas);
    expect(withCikeas).toBeGreaterThanOrEqual(330);
  });
});

describe("projectP2CSeries (V2 windowed concave ARX)", () => {
  it("keeps P2C stable at current normal level when both upstream rivers are normal", () => {
    const pts = [
      { label: "07.00", cileungsi: 40, cikeas: 110, p2c: 80, levels: {} },
      { label: "16.30", cileungsi: 30, cikeas: 100, p2c: 80, levels: {} },
    ];
    const future = projectP2CSeries(pts);
    expect(future.map((p) => p.label)).toEqual(["+1j", "+2j", "+3j", "+4j"]);
    expect(future.every((p) => p.p2c === 80)).toBe(true);
  });

  it("captures flash surge on 18/12/2026 19.00 (Cil 500++, P2C still 70 cm)", () => {
    const pts = [
      { label: "16.30", cileungsi: 35, cikeas: 120, p2c: 70, levels: {} },
      { label: "17.00", cileungsi: 35, cikeas: 120, p2c: 70, levels: {} },
      { label: "17.20", cileungsi: 180, cikeas: 120, p2c: 70, levels: {} },
      { label: "17.45", cileungsi: 350, cikeas: 120, p2c: 70, levels: {} },
      { label: "18.00", cileungsi: 400, cikeas: 120, p2c: 70, levels: {} },
      { label: "18.15", cileungsi: 480, cikeas: 120, p2c: 70, levels: {} },
      { label: "18.30", cileungsi: 500, cikeas: 120, p2c: 70, levels: {} },
      { label: "19.00", cileungsi: 500, cikeas: 120, p2c: 70, levels: {} },
    ];
    const future = projectP2CSeries(pts);
    // Actual on 18/12: 20.00 ~230, 21.00 = 580, 22.00 ~660, 23.00 = 690
    expect(future[0].p2c).toBeGreaterThanOrEqual(180);
    expect(future[0].p2c).toBeLessThanOrEqual(300);
    expect(future[1].p2c).toBeGreaterThanOrEqual(450);
    expect(future[2].p2c).toBeGreaterThanOrEqual(620);
    expect(future[2].p2c).toBeLessThanOrEqual(730);
  });

  it("recedes smoothly (~13%/hour) when upstream returns to normal after a flood", () => {
    const pts = [
      { label: "01.00", cileungsi: 100, cikeas: 160, p2c: 450, levels: {} },
      { label: "02.00", cileungsi: 90, cikeas: 150, p2c: 410, levels: {} },
      { label: "03.00", cileungsi: 80, cikeas: 140, p2c: 370, levels: {} },
      { label: "04.00", cileungsi: 80, cikeas: 140, p2c: 340, levels: {} },
    ];
    const future = projectP2CSeries(pts);
    expect(future[0].p2c).toBeLessThan(340);
    expect(future[1].p2c).toBeLessThan(future[0].p2c);
    expect(future[2].p2c).toBeLessThan(future[1].p2c);
    expect(future[3].p2c).toBeGreaterThanOrEqual(120);
  });
});

describe("evaluateAlertTrigger", () => {
  it("triggers notification on P2C status escalation", () => {
    const prev = makeReport({ id: "1", p2c: 300 });
    const next = makeReport({ id: "2", p2c: 380 });
    const res = evaluateAlertTrigger(prev, next);
    expect(res.shouldNotify).toBe(true);
    expect(res.severity).toBe("SIAGA_3");
    expect(res.reasons.length).toBeGreaterThan(0);
  });

  it("does NOT spam when P2C stays at the same Siaga level with no new upstream crossing", () => {
    const prev = makeReport({ id: "1", cileungsi: 150, p2c: 380 });
    const next = makeReport({ id: "2", cileungsi: 160, p2c: 400 });
    const res = evaluateAlertTrigger(prev, next);
    expect(res.shouldNotify).toBe(false);
  });

  it("triggers early warning when upstream Cileungsi crosses normal limit (>100 cm)", () => {
    const prev = makeReport({ id: "1", cileungsi: 90, p2c: 200 });
    const next = makeReport({ id: "2", cileungsi: 130, p2c: 210 });
    const res = evaluateAlertTrigger(prev, next);
    expect(res.shouldNotify).toBe(true);
    expect(res.reasons.some((r) => r.includes("Cileungsi"))).toBe(true);
  });
});

describe("isDataStale", () => {
  it("returns true when lastCheckedAt is null", () => {
    expect(isDataStale(null, "ok", Date.now())).toBe(true);
  });

  it("returns true when latest log is error", () => {
    const now = Date.now();
    const recent = new Date(now - 5 * 60_000).toISOString();
    expect(isDataStale(recent, "error", now)).toBe(true);
  });

  it("returns true when lastCheckedAt is older than 30 minutes", () => {
    const now = Date.now();
    const old = new Date(now - 31 * 60_000).toISOString();
    expect(isDataStale(old, "ok", now)).toBe(true);
  });

  it("returns false when recent and healthy", () => {
    const now = Date.now();
    const recent = new Date(now - 10 * 60_000).toISOString();
    expect(isDataStale(recent, "ok", now)).toBe(false);
  });
});

describe("buildChartSeries", () => {
  it("expands all timestamped readings inside a single multi-hour KP2C report", () => {
    const report: Kp2cReport = {
      tweetId: "20261218",
      tweetUrl: "https://x.com/kp2c_info",
      postedAt: "2026-12-18T12:00:00Z",
      rawText: "KP2C 18/12/2026",
      summaryLevel: "NORMAL",
      readings: [
        { stationId: "cileungsi", normalLimitCm: 100, observedTime: "07.00", tmaCm: 30, weather: "terang" },
        { stationId: "cileungsi", normalLimitCm: 100, observedTime: "17.20", tmaCm: 180, weather: "gerimis" },
        { stationId: "cileungsi", normalLimitCm: 100, observedTime: "19.00", tmaCm: 500, weather: "gerimis" },
        { stationId: "cikeas", normalLimitCm: 200, observedTime: "07.00", tmaCm: 120, weather: "terang" },
        { stationId: "cikeas", normalLimitCm: 200, observedTime: "17.20", tmaCm: 120, weather: "mendung" },
        { stationId: "cikeas", normalLimitCm: 200, observedTime: "19.00", tmaCm: 120, weather: "mendung" },
        { stationId: "p2c", normalLimitCm: 350, observedTime: "07.00", tmaCm: 100, weather: "terang" },
        { stationId: "p2c", normalLimitCm: 350, observedTime: "17.20", tmaCm: 70, weather: "mendung" },
        { stationId: "p2c", normalLimitCm: 350, observedTime: "19.00", tmaCm: 70, weather: "mendung" },
      ],
    };

    const series = buildChartSeries(report, [report]);
    expect(series).toHaveLength(3);
    expect(series.map((p) => p.label)).toEqual(["07.00", "17.20", "19.00"]);
    expect(series.map((p) => p.cileungsi)).toEqual([30, 180, 500]);
    expect(series.map((p) => p.p2c)).toEqual([100, 70, 70]);
  });

  it("falls back to history when latest report has only one timestamp", () => {
    const r1 = makeReport({ id: "1", cileungsi: 50, p2c: 200 });
    const r2 = makeReport({ id: "2", cileungsi: 90, p2c: 240 });
    const series = buildChartSeries(r2, [r1, r2]);
    expect(series).toHaveLength(2);
    expect(series[0].cileungsi).toBe(50);
    expect(series[1].cileungsi).toBe(90);
  });

  it("parses hourly readings directly from rawText when DB report only saved the latest hour", () => {
    const rawText = `Info Komunitas Peduli Sungai Cileungsi Cikeas (KP2C)

Hulu Cileungsi
BATAS NORMAL 100 cm
Jam 07.00 tma 30 (terang)
Jam 16.30 tma 35 (hujan)
Jam 17.20 tma 180 (gerimis)
Jam 18 15 tma 480 (gerimis)
Jam 19.00 tma 500++ (gerimis)

Hulu Cikeas
BATAS NORMAL 200 cm
Jam 07.00 tma 120 (terang)
Jam 19.00 tma 120 (mendung)

Pertemuan Cileungsi - Cikeas (P2C)
BATAS NORMAL 350
Jam 07.00 tma 100 (terang)
Jam 19.00 tma 70 (mendung)

Bawah Bendung Bekasi
BATAS NORMAL 250
Jam 07.00 tma 130 (terang)
Jam 19.00 tma 200`;

    const parsed = parseReadingsFromRawText(rawText);
    expect(parsed.length).toBeGreaterThanOrEqual(9);

    const legacyDbReport: Kp2cReport = {
      tweetId: "legacy-18",
      tweetUrl: "https://x.com/kp2c_info",
      postedAt: "2026-12-18T12:00:00Z",
      rawText,
      summaryLevel: "NORMAL",
      readings: [
        { stationId: "cileungsi", normalLimitCm: 100, observedTime: "19.00", tmaCm: 500, weather: "gerimis" },
        { stationId: "cikeas", normalLimitCm: 200, observedTime: "19.00", tmaCm: 120, weather: "mendung" },
        { stationId: "p2c", normalLimitCm: 350, observedTime: "19.00", tmaCm: 70, weather: "mendung" },
      ],
    };

    const series = buildChartSeries(legacyDbReport, [legacyDbReport]);
    expect(series.map((p) => p.label)).toEqual(["07.00", "16.30", "17.20", "18.15", "19.00"]);
    expect(series.map((p) => p.cileungsi)).toEqual([30, 35, 180, 480, 500]);
  });
});

describe("PRD Beranda requirements", () => {
  const kp2c18Des = `Info Komunitas Peduli Sungai Cileungsi Cikeas (KP2C)

Level Siaga:
Pos Cileungsi: Siaga 1
Pos Cikeas: Normal
P2C: Normal
Bawah Bendung Bekasi: Normal

Jum'at, 18/12/2026

Hulu Cileungsi
BATAS NORMAL 100 cm
Jam 07.00 tma 30 (terang)
Jam 16.30 tma 35 (hujan)
Jam 17.00 tma 35 (gerimis)
Jam 17.20 tma 180 (gerimis)
Jam 17.45 tma 350 (gerimis)
Jam 18.00 tma 400 (gerimis)
Jam 18 15 tma 480 (gerimis)
Jam 18.30 tma 500++ (gerimis)
Jam 19.00 tma 500++ (gerimis)

Hulu Cikeas
BATAS NORMAL 200 cm
Jam 19.00 tma 120 (mendung)

Pertemuan Cileungsi - Cikeas (P2C)
BATAS NORMAL 350
Jam 19.00 tma 70 (mendung)

Bawah Bendung Bekasi
BATAS NORMAL 250
Jam 19.00 tma 200`;

  it("parses per-station levels from Level Siaga block without using P2C thresholds", () => {
    const levels = parseStationLevelsFromRawText(kp2c18Des);
    expect(levels.cileungsi).toBe("SIAGA_1");
    expect(levels.cikeas).toBe("NORMAL");
    expect(levels.p2c).toBe("NORMAL");
    expect(levels.bekasi).toBe("NORMAL");
  });

  it("stores 500++ as 500 with isPlus=true and formats as 500+", () => {
    const parsed = parseReadingsFromRawText(kp2c18Des);
    const lastCil = parsed.filter((r) => r.stationId === "cileungsi").at(-1);
    expect(lastCil?.tmaCm).toBe(500);
    expect(lastCil?.isPlus).toBe(true);
    expect(formatTma(lastCil!.tmaCm, lastCil!.isPlus)).toBe("500+");
  });

  it("selects Hulu Cileungsi on 18 Des and builds arrival window without cm peak", () => {
    const report: Kp2cReport = {
      tweetId: "18des",
      tweetUrl: "https://x.com/kp2c_info",
      postedAt: "2026-12-18T12:00:00Z",
      rawText: kp2c18Des,
      summaryLevel: "NORMAL",
      readings: parseReadingsFromRawText(kp2c18Des),
    };
    const levels = parseStationLevelsFromRawText(kp2c18Des);
    const primary = getPrimaryStation(report, levels);
    expect(primary.stationId).toBe("cileungsi");
    expect(primary.level).toBe("SIAGA_1");

    const banner = getArrivalWindowText(report, primary.stationId, levels);
    expect(banner.headline).toBe("Siaga 1 di Hulu Cileungsi");
    expect(banner.body).toMatch(/perkiraan/i);
    expect(banner.body).toContain("21.30–22.30");
    expect(banner.body).toContain("20.20");
    expect(banner.body).not.toMatch(/\bcm\b/i);
  });

  it("defaults primary station to P2C when all stations are Normal", () => {
    const report = makeReport({ id: "norm", cileungsi: 50, cikeas: 140, p2c: 170 });
    const primary = getPrimaryStation(report, {
      cileungsi: "NORMAL",
      cikeas: "NORMAL",
      p2c: "NORMAL",
      bekasi: "NORMAL",
    });
    expect(primary.stationId).toBe("p2c");
    expect(primary.level).toBe("NORMAL");
  });

  it("triggers SIAGA_1 notification matching dashboard when Hulu Cileungsi is Siaga 1 even if P2C is Normal", () => {
    const prev = makeReport({ id: "norm", cileungsi: 50, cikeas: 140, p2c: 170 });
    const next: Kp2cReport = {
      tweetId: "18des",
      tweetUrl: "https://x.com/kp2c_info",
      postedAt: "2026-12-18T12:00:00Z",
      rawText: kp2c18Des,
      summaryLevel: "NORMAL",
      readings: parseReadingsFromRawText(kp2c18Des),
    };
    const res = evaluateAlertTrigger(prev, next);
    expect(res.shouldNotify).toBe(true);
    expect(res.severity).toBe("SIAGA_1");
    expect(res.reasons[0]).toBe("Siaga 1 di Hulu Cileungsi");
  });

  it("handles Cikeas, P2C, and Bawah Bendung Bekasi Level Siaga identically to dashboard", () => {
    const prev = makeReport({ id: "norm", cileungsi: 50, cikeas: 140, p2c: 170, bekasi: 200 });

    const cases = [
      {
        rawText: `Level Siaga:\nPos Cileungsi: Normal\nPos Cikeas: Siaga 2\nP2C: Normal\nBawah Bendung Bekasi: Normal\nHulu Cikeas\nJam 19.00 tma 260 (hujan)`,
        expectedSeverity: "SIAGA_2",
        expectedReason: "Siaga 2 di Hulu Cikeas",
      },
      {
        rawText: `Level Siaga:\nPos Cileungsi: Normal\nPos Cikeas: Normal\nP2C: Siaga 1\nBawah Bendung Bekasi: Normal\nPertemuan Cileungsi - Cikeas (P2C)\nJam 19.00 tma 580 (hujan)`,
        expectedSeverity: "SIAGA_1",
        expectedReason: "Siaga 1 di Pertemuan Cileungsi–Cikeas (P2C)",
      },
      {
        rawText: `Level Siaga:\nPos Cileungsi: Normal\nPos Cikeas: Normal\nP2C: Normal\nBawah Bendung Bekasi: Siaga 2\nBawah Bendung Bekasi\nJam 19.00 tma 320 (mendung)`,
        expectedSeverity: "SIAGA_2",
        expectedReason: "Siaga 2 di Bawah Bendung Bekasi",
      },
    ] as const;

    for (const c of cases) {
      const next: Kp2cReport = {
        tweetId: c.expectedReason,
        tweetUrl: "https://x.com/kp2c_info",
        postedAt: "2026-12-22T12:00:00Z",
        rawText: c.rawText,
        summaryLevel: "NORMAL",
        readings: parseReadingsFromRawText(c.rawText),
      };
      const res = evaluateAlertTrigger(prev, next);
      expect(res.shouldNotify).toBe(true);
      expect(res.severity).toBe(c.expectedSeverity);
      expect(res.reasons[0]).toBe(c.expectedReason);
    }
  });

  it("uses 90m stale limit when Normal and 45m when Siaga", () => {
    const now = Date.now();
    const min60Ago = new Date(now - 60 * 60_000).toISOString();
    expect(isReportDataStale(min60Ago, "ok", "NORMAL", now)).toBe(false);
    expect(isReportDataStale(min60Ago, "ok", "SIAGA_1", now)).toBe(true);
    const min95Ago = new Date(now - 95 * 60_000).toISOString();
    expect(isReportDataStale(min95Ago, "ok", "NORMAL", now)).toBe(true);
  });

  it("falls back across history when latestReport omits Bendung Bekasi", () => {
    const earlierReport: Kp2cReport = {
      tweetId: "r1",
      tweetUrl: "https://x.com/kp2c_info",
      postedAt: "2026-12-25T06:00:00Z",
      rawText: "Jumat, 25/12/2026",
      summaryLevel: "NORMAL",
      readings: [
        { stationId: "cileungsi", normalLimitCm: 100, observedTime: "13.00", tmaCm: 60, weather: "" },
        { stationId: "bekasi", normalLimitCm: 250, observedTime: "13.00", tmaCm: 215, weather: "mendung" },
      ],
    };

    const latestPartialReport: Kp2cReport = {
      tweetId: "r2",
      tweetUrl: "https://x.com/kp2c_info",
      postedAt: "2026-12-25T07:00:00Z",
      rawText: "Jumat, 25/12/2026",
      summaryLevel: "NORMAL",
      readings: [
        { stationId: "cileungsi", normalLimitCm: 100, observedTime: "14.00", tmaCm: 65, weather: "" },
        { stationId: "cikeas", normalLimitCm: 200, observedTime: "14.00", tmaCm: 130, weather: "" },
        { stationId: "p2c", normalLimitCm: 350, observedTime: "14.00", tmaCm: 160, weather: "" },
      ],
    };

    const history = [earlierReport, latestPartialReport];
    const bekasiLatest = getLatestStationReadingAcrossHistory(latestPartialReport, history, "bekasi");
    expect(bekasiLatest?.tmaCm).toBe(215);
    expect(bekasiLatest?.observedTime).toBe("13.00");

    const mergedDay = getLatestDayMergedReadings(latestPartialReport, history);
    const bekasiDay = mergedDay.filter((r) => r.stationId === "bekasi");
    expect(bekasiDay).toHaveLength(1);
    expect(bekasiDay[0].tmaCm).toBe(215);
  });

  it("merges report.readings and rawText without dropping Bendung Bekasi", () => {
    const report: Kp2cReport = {
      tweetId: "r3",
      tweetUrl: "https://x.com/kp2c_info",
      postedAt: "2026-12-25T08:00:00Z",
      rawText: `Hulu Cileungsi
Jam 13.00 tma 50 (terang)
Jam 14.00 tma 55 (terang)

Bawah Bendung Bekasi
14.00 WIB tma: 210 (mendung)`,
      summaryLevel: "NORMAL",
      readings: [
        { stationId: "cileungsi", normalLimitCm: 100, observedTime: "14.00", tmaCm: 55, weather: "" },
      ],
    };

    const effective = getEffectiveReadings(report);
    expect(effective.some((r) => r.stationId === "cileungsi" && r.observedTime === "13.00")).toBe(true);
    expect(effective.some((r) => r.stationId === "bekasi" && r.tmaCm === 210)).toBe(true);
  });
});

