import type {
  AlertLevel,
  FloodDepth,
  FloodPresetArea,
  Kp2cReport,
  StationId,
  StationMeta,
} from "@/lib/types";

export const FLOOD_DEPTH_META: Record<
  FloodDepth,
  { label: string; shortLabel: string; color: string; bgClass: string; textClass: string }
> = {
  semata_kaki: {
    label: "Tinggi air 10–20 cm",
    shortLabel: "10–20 cm",
    color: "#eab308",
    bgClass: "bg-[#fefce8] border-[#fde047]",
    textClass: "text-[#854d0e]",
  },
  selutut: {
    label: "Tinggi air 30–50 cm",
    shortLabel: "30–50 cm",
    color: "#ea580c",
    bgClass: "bg-[#fff7ed] border-[#fdba74]",
    textClass: "text-[#9a3412]",
  },
  sepinggang: {
    label: "Tinggi air 60–100 cm",
    shortLabel: "60–100 cm",
    color: "#dc2626",
    bgClass: "bg-[#fef2f2] border-[#fca5a5]",
    textClass: "text-[#991b1b]",
  },
  lebih: {
    label: "Tinggi air > 100 cm",
    shortLabel: "> 100 cm",
    color: "#7f1d1d",
    bgClass: "bg-[#fef2f2] border-[#f87171]",
    textClass: "text-[#7f1d1d]",
  },
};

export const STATION_META: Record<StationId, StationMeta> = {
  cileungsi: {
    id: "cileungsi",
    name: "Hulu Cileungsi",
    shortName: "Cileungsi",
    normalLimitCm: 100,
    etaLabel: "ETA P2C: 3–4 jam",
  },
  cikeas: {
    id: "cikeas",
    name: "Hulu Cikeas",
    shortName: "Cikeas",
    normalLimitCm: 200,
    etaLabel: "ETA P2C: 2–3 jam",
  },
  p2c: {
    id: "p2c",
    name: "Pertemuan Cileungsi–Cikeas (P2C)",
    shortName: "P2C",
    normalLimitCm: 350,
    etaLabel: "Titik pantau utama",
  },
  bekasi: {
    id: "bekasi",
    name: "Bawah Bendung Bekasi",
    shortName: "Bendung Bekasi",
    normalLimitCm: 250,
    etaLabel: "ETA dari P2C: 1,5–2 jam",
  },
};

export const ALERT_RANK: Record<AlertLevel, number> = {
  NORMAL: 0,
  SIAGA_3: 1,
  SIAGA_2: 2,
  SIAGA_1: 3,
};

export const ALERT_LABEL: Record<AlertLevel, string> = {
  NORMAL: "Normal",
  SIAGA_3: "Siaga 3",
  SIAGA_2: "Siaga 2",
  SIAGA_1: "Siaga 1",
};

/**
 * KP2C official P2C status thresholds:
 * - Normal: <= 350 cm
 * - Siaga 3: 351–450 cm
 * - Siaga 2: 451–550 cm
 * - Siaga 1 (Max Banjir): > 550 cm
 */
export function classifyP2CLevel(tmaCm: number): AlertLevel {
  if (tmaCm > 550) return "SIAGA_1";
  if (tmaCm > 450) return "SIAGA_2";
  if (tmaCm > 350) return "SIAGA_3";
  return "NORMAL";
}

function concaveCileungsi(cileungsiCm: number): number {
  return cileungsiCm <= 300 ? cileungsiCm : 300 + (cileungsiCm - 300) * 0.45;
}

/**
 * V2 calibrated peak projection for P2C (2021–2026 KP2C historical dataset, n=15 flood events).
 * Uses concave floodplain saturation above Cileungsi 300 cm, Cikeas excess above 200 cm,
 * and anchors normal conditions to `currentP2cCm` when provided.
 */
export function projectP2CPeak(
  cileungsiCm: number,
  cikeasCm: number,
  currentP2cCm?: number
): number {
  const hasCurrentP2c =
    typeof currentP2cCm === "number" && Number.isFinite(currentP2cCm);
  const recededFloor =
    hasCurrentP2c && currentP2cCm > 200
      ? Math.round(120 + Math.pow(0.87, 3) * (currentP2cCm - 120))
      : null;

  if (cileungsiCm <= STATION_META.cileungsi.normalLimitCm && cikeasCm <= 180) {
    if (hasCurrentP2c) {
      if (currentP2cCm <= 200) return Math.min(730, Math.max(70, Math.round(currentP2cCm)));
      return Math.min(730, Math.max(70, recededFloor!));
    }
    return Math.min(200, Math.max(70, Math.round(50 + cileungsiCm * 0.6 + cikeasCm * 0.3)));
  }

  const cilEff = concaveCileungsi(cileungsiCm);
  const cikExcess = Math.max(0, cikeasCm - STATION_META.cikeas.normalLimitCm);
  const raw = Math.round(138 + 1.483 * cilEff + 0.55 * cikExcess);
  const bounded = Math.min(730, Math.max(70, raw));
  return recededFloor !== null ? Math.max(bounded, recededFloor) : bounded;
}

export interface ProjectedP2CPoint {
  label: string;
  p2c: number;
}

function interpolateTimeline(
  samples: Array<{ min: number; val: number }>,
  targetMin: number
): number | null {
  if (samples.length === 0) return null;
  if (targetMin <= samples[0].min) return samples[0].val;
  if (targetMin >= samples[samples.length - 1].min) {
    return samples[samples.length - 1].val;
  }
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    if (targetMin === a.min) return a.val;
    if (targetMin > a.min && targetMin <= b.min) {
      const span = b.min - a.min;
      if (span <= 0) return b.val;
      return a.val + ((b.val - a.val) * (targetMin - a.min)) / span;
    }
  }
  return samples[samples.length - 1].val;
}

/**
 * V2 dynamic hourly P2C projection (+1j..+4j) using windowed-lag concave ARX
 * calibrated on 2021–2026 KP2C reports (R² = 0.942, 1h–3h MAE 22–32 cm):
 * - Cileungsi lag window: 2.5–3.0h (0.45 * t-150m + 0.55 * t-180m) with concave >300 cm saturation
 * - Cikeas lag: 2.0h excess above 180 cm
 * - Normal regime (Cil <= 100 & Cik <= 180): stable at current P2C (<=200) or 13%/h recession
 */
export function projectP2CSeries(
  points: DailyChartPoint[],
  horizonsHours: number[] = [1, 2, 3, 4]
): ProjectedP2CPoint[] {
  if (points.length === 0 || horizonsHours.length === 0) return [];

  const cilSamples: Array<{ min: number; val: number }> = [];
  const cikSamples: Array<{ min: number; val: number }> = [];
  let prevMin: number | null = null;
  let dayOffset = 0;
  let latestMin = 0;
  let lastP2c: number | null = null;

  for (const pt of points) {
    const rawMin = parseTimeMinutes(pt.label);
    if (prevMin !== null && rawMin < prevMin - 360) {
      dayOffset += 1;
    }
    prevMin = rawMin;
    const effMin = dayOffset * 1440 + rawMin;
    latestMin = effMin;

    if (pt.cileungsi !== null && Number.isFinite(pt.cileungsi)) {
      cilSamples.push({ min: effMin, val: pt.cileungsi });
    }
    if (pt.cikeas !== null && Number.isFinite(pt.cikeas)) {
      cikSamples.push({ min: effMin, val: pt.cikeas });
    }
    if (pt.p2c !== null && Number.isFinite(pt.p2c)) {
      lastP2c = pt.p2c;
    }
  }

  const latestCil = cilSamples.length > 0 ? cilSamples[cilSamples.length - 1].val : 50;
  const latestCik = cikSamples.length > 0 ? cikSamples[cikSamples.length - 1].val : 120;
  let curP2c = lastP2c ?? projectP2CPeak(latestCil, latestCik);

  const maxHour = Math.max(...horizonsHours);
  const horizonSet = new Set(horizonsHours);
  const out: ProjectedP2CPoint[] = [];

  for (let h = 1; h <= maxHour; h++) {
    const tTarget = latestMin + h * 60;
    const cil150 = interpolateTimeline(cilSamples, Math.min(latestMin, tTarget - 150));
    const cil180 = interpolateTimeline(cilSamples, Math.min(latestMin, tTarget - 180));
    const cilIn =
      cil150 !== null && cil180 !== null
        ? 0.45 * cil150 + 0.55 * cil180
        : (cil150 ?? cil180 ?? latestCil);

    const cikIn =
      interpolateTimeline(cikSamples, Math.min(latestMin, tTarget - 120)) ?? latestCik;

    if (cilIn <= STATION_META.cileungsi.normalLimitCm && cikIn <= 180) {
      curP2c = curP2c <= 200 ? curP2c : 120 + 0.87 * (curP2c - 120);
    } else {
      const raw =
        29.4 +
        0.669 * Math.max(curP2c, 120) +
        0.915 * concaveCileungsi(cilIn) +
        0.045 * Math.max(0, cikIn - 180);
      curP2c = Math.min(730, Math.max(70, raw));
    }

    if (horizonSet.has(h)) {
      out.push({ label: `+${h}j`, p2c: Math.round(curP2c) });
    }
  }

  return out;
}

export interface AnnotatedReading {
  reading: Kp2cReport["readings"][number];
  timeKey: string;
  dayOffset: number;
  effectiveMinutes: number;
}

/**
 * Detects midnight rollover within each station's reading sequence
 * (e.g. 22.30 -> 23.30 -> 00.30 gets dayOffset=1, effectiveMinutes=1470).
 */
export function annotateReadingRollover(
  readings: Kp2cReport["readings"]
): AnnotatedReading[] {
  const prevByStation = new Map<StationId, number>();
  const offsetByStation = new Map<StationId, number>();
  const out: AnnotatedReading[] = [];

  for (const r of readings) {
    const timeKey = normalizeTimeKey(r.observedTime);
    if (!timeKey) continue;
    const min = parseTimeMinutes(timeKey);
    const prevMin = prevByStation.get(r.stationId);
    let dayOffset = offsetByStation.get(r.stationId) ?? 0;

    if (prevMin !== undefined && min < prevMin - 360) {
      dayOffset += 1;
      offsetByStation.set(r.stationId, dayOffset);
    }
    prevByStation.set(r.stationId, min);

    out.push({
      reading: { ...r, observedTime: timeKey },
      timeKey,
      dayOffset,
      effectiveMinutes: dayOffset * 1440 + min,
    });
  }

  return out;
}

export function sortStationReadingsChronological(
  readings: Kp2cReport["readings"]
): Kp2cReport["readings"] {
  const byKey = new Map<string, AnnotatedReading>();
  for (const item of annotateReadingRollover(readings)) {
    byKey.set(`${item.dayOffset}:${item.timeKey}`, item);
  }
  return [...byKey.values()]
    .sort((a, b) => a.effectiveMinutes - b.effectiveMinutes)
    .map((item) => item.reading);
}

export function getLatestStationReading(
  report: Kp2cReport,
  stationId: StationId
): Kp2cReport["readings"][number] | null {
  const matches = sortStationReadingsChronological(
    getEffectiveReadings(report).filter((r) => r.stationId === stationId)
  );
  if (matches.length === 0) return null;
  return matches[matches.length - 1];
}

export function getLatestStationTma(report: Kp2cReport, stationId: StationId): number | null {
  return getLatestStationReading(report, stationId)?.tmaCm ?? null;
}

/**
 * Returns the latest reading for `stationId` from `latestReport`, falling back
 * to the most recent report in `history` that contains a reading for `stationId`.
 * Prevents a station card from going blank when a partial/newer report omits it.
 */
export function getLatestStationReadingAcrossHistory(
  latestReport: Kp2cReport | null,
  history: Kp2cReport[],
  stationId: StationId
): Kp2cReport["readings"][number] | null {
  if (latestReport) {
    const direct = getLatestStationReading(latestReport, stationId);
    if (direct) return direct;
  }
  const newestFirst = [...history].sort(
    (a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt)
  );
  for (const report of newestFirst) {
    if (latestReport && report.tweetId === latestReport.tweetId) continue;
    const match = getLatestStationReading(report, stationId);
    if (match) return match;
  }
  return null;
}

export function getLatestStationTmaAcrossHistory(
  latestReport: Kp2cReport | null,
  history: Kp2cReport[],
  stationId: StationId
): number | null {
  return getLatestStationReadingAcrossHistory(latestReport, history, stationId)?.tmaCm ?? null;
}

/**
 * Merges all effective readings from reports sharing `latestReport`'s WIB date
 * (oldest-to-newest so newer reports win per station+hour), and falls back to
 * the most recent report in `history` for any station missing on that day.
 */
export function getLatestDayMergedReadings(
  latestReport: Kp2cReport | null,
  history: Kp2cReport[]
): Kp2cReport["readings"] {
  const allReports = [...history];
  if (latestReport && !allReports.some((r) => r.tweetId === latestReport.tweetId)) {
    allReports.push(latestReport);
  }
  if (allReports.length === 0) return [];

  const newestFirst = [...allReports].sort(
    (a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt)
  );
  const anchor = latestReport ?? newestFirst[0];
  const anchorDateKey = getReportDateKey(anchor);

  const sameDayOldestFirst = allReports
    .filter((r) => getReportDateKey(r) === anchorDateKey)
    .sort((a, b) => Date.parse(a.postedAt) - Date.parse(b.postedAt));

  const merged = new Map<string, Kp2cReport["readings"][number]>();
  const stationsPresent = new Set<StationId>();

  for (const report of sameDayOldestFirst) {
    for (const r of getEffectiveReadings(report)) {
      const timeKey = normalizeTimeKey(r.observedTime);
      if (!timeKey) continue;
      merged.set(`${r.stationId}:${timeKey}`, { ...r, observedTime: timeKey });
      stationsPresent.add(r.stationId);
    }
  }

  const allStations: StationId[] = ["cileungsi", "cikeas", "p2c", "bekasi"];
  for (const stationId of allStations) {
    if (stationsPresent.has(stationId)) continue;
    for (const report of newestFirst) {
      const stationReadings = getEffectiveReadings(report).filter(
        (r) => r.stationId === stationId
      );
      if (stationReadings.length > 0) {
        for (const r of stationReadings) {
          const timeKey = normalizeTimeKey(r.observedTime);
          if (!timeKey) continue;
          merged.set(`${r.stationId}:${timeKey}`, { ...r, observedTime: timeKey });
        }
        break;
      }
    }
  }

  return [...merged.values()];
}

export function evaluateAlertTrigger(
  prev: Kp2cReport | null,
  next: Kp2cReport
): { shouldNotify: boolean; severity: AlertLevel; reasons: string[] } {
  const reasons: string[] = [];
  const nextLevels = parseStationLevelsFromRawText(next.rawText);
  const nextPrimary = getPrimaryStation(next, nextLevels);

  // Fall back to P2C numeric threshold if rawText had no explicit Level Siaga block
  const hasExplicitSiagaBlock = /level\s+siaga/i.test(next.rawText ?? "");
  const effectiveNextLevel: AlertLevel = hasExplicitSiagaBlock
    ? nextPrimary.level
    : classifyP2CLevel(getLatestStationTma(next, "p2c") ?? 0);

  const prevLevels = prev ? parseStationLevelsFromRawText(prev.rawText) : null;
  const prevPrimary = prev && prevLevels ? getPrimaryStation(prev, prevLevels) : null;
  const prevHasExplicit = prev ? /level\s+siaga/i.test(prev.rawText ?? "") : false;
  const effectivePrevLevel: AlertLevel = prev
    ? prevHasExplicit && prevPrimary
      ? prevPrimary.level
      : classifyP2CLevel(getLatestStationTma(prev, "p2c") ?? 0)
    : "NORMAL";

  if (ALERT_RANK[effectiveNextLevel] > ALERT_RANK[effectivePrevLevel]) {
    const label = ALERT_LABEL[effectiveNextLevel];
    const stationName = hasExplicitSiagaBlock
      ? STATION_META[nextPrimary.stationId].name
      : "P2C";
    reasons.push(`${label} di ${stationName}`);
  }

  for (const upstreamId of ["cileungsi", "cikeas"] as const) {
    const limit = STATION_META[upstreamId].normalLimitCm;
    const prevVal = prev ? getLatestStationTma(prev, upstreamId) : null;
    const nextVal = getLatestStationTma(next, upstreamId);
    if (nextVal !== null && nextVal > limit && (prevVal === null || prevVal <= limit)) {
      const stationLabel = STATION_META[upstreamId].shortName;
      if (!reasons.some((r) => r.includes(stationLabel))) {
        reasons.push(
          `Hulu ${stationLabel} melewati batas normal (${nextVal} / ${limit} cm)`
        );
      }
    }
  }

  const severity: AlertLevel =
    effectiveNextLevel !== "NORMAL"
      ? effectiveNextLevel
      : reasons.length > 0
      ? "SIAGA_3"
      : "NORMAL";

  return {
    shouldNotify: reasons.length > 0,
    severity,
    reasons,
  };
}

export function isDataStale(
  lastCheckedAt: string | null,
  latestLogStatus: "ok" | "error" | null,
  nowMs: number = Date.now()
): boolean {
  if (!lastCheckedAt) return true;
  if (latestLogStatus === "error") return true;
  const parsed = Date.parse(lastCheckedAt);
  if (Number.isNaN(parsed)) return true;
  const thirtyMinutesMs = 30 * 60_000;
  return nowMs - parsed > thirtyMinutesMs;
}

export interface RiverChartPoint {
  label: string;
  cileungsi: number;
  cikeas: number;
  p2c: number;
}

function normalizeTimeKey(t: string): string {
  return t.trim().replace(":", ".").replace(/\s+/g, ".");
}

function parseTimeMinutes(t: string): number {
  const m = normalizeTimeKey(t).match(/(\d{1,2})\.(\d{2})/);
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function formatTma(tmaCm: number, isPlus?: boolean): string {
  return isPlus ? `${tmaCm}+` : `${tmaCm}`;
}

export function formatReportHeaderTime(report: Kp2cReport): string {
  const raw = report.rawText ?? "";
  // Try matching KP2C Indonesian date line, e.g. "Jum'at, 18/12/2026" or "Senin, 21/12/2026"
  const dateMatch = raw.match(
    /(?:Senin|Selasa|Rabu|Kamis|Jum['’]?at|Sabtu|Minggu),?\s+(\d{1,2})\/(\d{1,2})\/(\d{4})/i
  );
  const monthNames = [
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
  ];
  const readings = getEffectiveReadings(report);
  const annotated = annotateReadingRollover(readings).sort(
    (a, b) => a.effectiveMinutes - b.effectiveMinutes
  );
  const latestItem = annotated[annotated.length - 1] ?? null;
  const latestTime = latestItem?.timeKey ?? "";
  const dayOffset = latestItem?.dayOffset ?? 0;

  if (dateMatch) {
    const baseKey = `${dateMatch[3]}-${String(Number(dateMatch[2])).padStart(2, "0")}-${String(Number(dateMatch[1])).padStart(2, "0")}`;
    const shiftedKey = dayOffset > 0 ? addDaysToDateKey(baseKey, dayOffset) : baseKey;
    const [yStr, mStr, dStr] = shiftedKey.split("-");
    const year = Number(yStr);
    const monthIdx = Number(mStr) - 1;
    const day = Number(dStr);
    const d = new Date(year, monthIdx, day);
    const dayNames = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
    const dayLabel = dayNames[d.getDay()] ?? "";
    const monthLabel = monthNames[monthIdx] ?? "";
    return latestTime
      ? `${dayLabel} ${day} ${monthLabel}, pukul ${latestTime}`
      : `${dayLabel} ${day} ${monthLabel}`;
  }

  const parsed = new Date(report.postedAt);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleString("id-ID", {
      timeZone: "Asia/Jakarta",
      weekday: "long",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return latestTime ? `pukul ${latestTime}` : "";
}

/**
 * Extracts per-station alert levels from KP2C's "Level Siaga:" block verbatim.
 */
export function parseStationLevelsFromRawText(
  rawText: string
): Record<StationId, AlertLevel> {
  const result: Record<StationId, AlertLevel> = {
    cileungsi: "NORMAL",
    cikeas: "NORMAL",
    p2c: "NORMAL",
    bekasi: "NORMAL",
  };

  const toLevel = (txt: string): AlertLevel => {
    if (/siaga\s*1/i.test(txt)) return "SIAGA_1";
    if (/siaga\s*2/i.test(txt)) return "SIAGA_2";
    if (/siaga\s*3/i.test(txt)) return "SIAGA_3";
    return "NORMAL";
  };

  for (const rawLine of (rawText ?? "").split(/\r?\n/)) {
    const line = rawLine.trim();
    const m = line.match(/^(pos\s+cileungsi|pos\s+cikeas|p2c|bawah\s+bendung\s+bekasi)\s*:\s*(.+)$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const level = toLevel(m[2]);
    if (key.includes("cileungsi")) result.cileungsi = level;
    else if (key.includes("cikeas")) result.cikeas = level;
    else if (key.includes("p2c")) result.p2c = level;
    else if (key.includes("bekasi")) result.bekasi = level;
  }

  return result;
}

/**
 * Extracts ONLY explicitly declared station levels from KP2C's "Level Siaga:" block.
 * Missing stations remain undefined so UI can distinguish official KP2C levels from
 * plain threshold comparisons ("di atas/di bawah batas normal").
 */
export function parseExplicitStationLevels(
  rawText: string
): Partial<Record<StationId, AlertLevel>> {
  const result: Partial<Record<StationId, AlertLevel>> = {};
  const toLevel = (txt: string): AlertLevel | null => {
    if (/siaga\s*1/i.test(txt)) return "SIAGA_1";
    if (/siaga\s*2/i.test(txt)) return "SIAGA_2";
    if (/siaga\s*3/i.test(txt)) return "SIAGA_3";
    if (/normal/i.test(txt)) return "NORMAL";
    return null;
  };

  for (const rawLine of (rawText ?? "").split(/\r?\n/)) {
    const line = rawLine.trim();
    const m = line.match(/^(pos\s+cileungsi|pos\s+cikeas|p2c|bawah\s+bendung\s+bekasi)\s*:\s*(.+)$/i);
    if (!m) continue;
    const level = toLevel(m[2]);
    if (!level) continue;
    const key = m[1].toLowerCase();
    if (key.includes("cileungsi")) result.cileungsi = level;
    else if (key.includes("cikeas")) result.cikeas = level;
    else if (key.includes("p2c")) result.p2c = level;
    else if (key.includes("bekasi")) result.bekasi = level;
  }

  return result;
}

/**
 * Picks the station with the highest alert level for the Beranda banner and
 * default bar chart tab. Ties break by TMA / normalLimit ratio; all-Normal → P2C.
 */
export function getPrimaryStation(
  report: Kp2cReport,
  stationLevels: Record<StationId, AlertLevel>
): { stationId: StationId; level: AlertLevel } {
  const order: StationId[] = ["cileungsi", "cikeas", "p2c", "bekasi"];
  let bestId: StationId = "p2c";
  let bestRank = -1;
  let bestRatio = -1;

  for (const id of order) {
    const rank = ALERT_RANK[stationLevels[id]];
    const tma = getLatestStationTma(report, id) ?? 0;
    const ratio = tma / STATION_META[id].normalLimitCm;
    if (rank > bestRank || (rank === bestRank && rank > 0 && ratio > bestRatio)) {
      bestId = id;
      bestRank = rank;
      bestRatio = ratio;
    }
  }

  return {
    stationId: bestRank <= 0 ? "p2c" : bestId,
    level: bestRank <= 0 ? "NORMAL" : stationLevels[bestId],
  };
}

function addMinutesToTimeLabel(timeKey: string, addMinutes: number): string {
  const total = (parseTimeMinutes(timeKey) + addMinutes) % (24 * 60);
  const hh = String(Math.floor(total / 60)).padStart(2, "0");
  const mm = String(total % 60).padStart(2, "0");
  return `${hh}.${mm}`;
}

export function getArrivalWindowText(
  report: Kp2cReport,
  stationId: StationId,
  stationLevels: Record<StationId, AlertLevel>
): {
  headline: string;
  body: string;
  upstreamPendingAtP2c: boolean;
} {
  const level = stationLevels[stationId];
  if (level === "NORMAL") {
    return {
      headline: "Semua pos Normal",
      body: "Aliran Sungai Cileungsi, Cikeas, P2C, dan Bendung Bekasi masih dalam batas normal.",
      upstreamPendingAtP2c: false,
    };
  }

  const label = ALERT_LABEL[level];
  const name = STATION_META[stationId].name;
  const headline = `${label} di ${name}`;

  const isUpstream = stationId === "cileungsi" || stationId === "cikeas";
  if (isUpstream && stationLevels.p2c === "NORMAL") {
    const series = getEffectiveReadings(report)
      .filter((r) => r.stationId === stationId)
      .sort((a, b) => parseTimeMinutes(a.observedTime) - parseTimeMinutes(b.observedTime));

    const limit = STATION_META[stationId].normalLimitCm;
    const minTravelMin = stationId === "cileungsi" ? 180 : 120; // 3j / 2j
    const maxTravelMin = stationId === "cileungsi" ? 240 : 180; // 4j / 3j

    const firstSurge = series.find((r) => r.tmaCm > limit);
    const peakPoint = series.find(
      (r) => r.tmaCm === Math.max(...series.map((s) => s.tmaCm))
    );

    if (firstSurge && peakPoint) {
      const riseStart = addMinutesToTimeLabel(firstSurge.observedTime, minTravelMin);
      const peakStart = addMinutesToTimeLabel(peakPoint.observedTime, minTravelMin);
      const peakEnd = addMinutesToTimeLabel(peakPoint.observedTime, maxTravelMin);
      return {
        headline,
        body: `Air kiriman belum sampai P2C. Perkiraan puncak tiba di P2C ${peakStart}–${peakEnd}, air bisa mulai naik sejak ${riseStart}. Siapkan diri sekarang.`,
        upstreamPendingAtP2c: true,
      };
    }

    const travelText = stationId === "cileungsi" ? "3–4 jam" : "2–3 jam";
    return {
      headline,
      body: `Air kiriman belum sampai P2C. Perkiraan waktu tempuh menuju P2C sekitar ${travelText}. Siapkan diri sekarang.`,
      upstreamPendingAtP2c: true,
    };
  }

  return {
    headline,
    body: `Pantau terus perkembangan terbaru dari laporan KP2C (@kp2c_info) dan tetap waspada.`,
    upstreamPendingAtP2c: false,
  };
}

/**
 * PRD staleness rule: >90 minutes when all Normal, >45 minutes when any station is Siaga.
 */
export function isReportDataStale(
  lastCheckedAt: string | null,
  latestLogStatus: "ok" | "error" | null,
  highestLevel: AlertLevel,
  nowMs: number = Date.now(),
  latestReportPostedAt?: string | null
): boolean {
  if (!lastCheckedAt) return true;
  if (latestLogStatus === "error") return true;
  const parsed = Date.parse(lastCheckedAt);
  if (Number.isNaN(parsed)) return true;
  const maxAgeMin = highestLevel === "NORMAL" ? 90 : 45;
  if (nowMs - parsed > maxAgeMin * 60_000) return true;

  if (latestReportPostedAt) {
    const postedMs = Date.parse(latestReportPostedAt);
    if (!Number.isNaN(postedMs)) {
      const maxReportAgeMin = highestLevel === "NORMAL" ? 240 : 90;
      if (nowMs - postedMs > maxReportAgeMin * 60_000) return true;
    }
  }

  return false;
}

export function getEffectiveReadings(report: Kp2cReport): Kp2cReport["readings"] {
  if (!report.rawText) return report.readings;

  const fromRaw = parseReadingsFromRawText(report.rawText);
  if (fromRaw.length === 0) return report.readings;
  if (report.readings.length === 0) return fromRaw;

  const merged = new Map<string, Kp2cReport["readings"][number]>();
  for (const r of fromRaw) {
    const timeKey = normalizeTimeKey(r.observedTime);
    if (!timeKey) continue;
    merged.set(`${r.stationId}:${timeKey}`, { ...r, observedTime: timeKey });
  }
  for (const r of report.readings) {
    const timeKey = normalizeTimeKey(r.observedTime);
    if (!timeKey) continue;
    merged.set(`${r.stationId}:${timeKey}`, { ...r, observedTime: timeKey });
  }
  return [...merged.values()];
}

/**
 * Deterministic fallback parser that extracts ALL hourly KP2C readings directly
 * from `rawText` (e.g. "Jam 18 15 tma 480 (gerimis)" or "Jam 19.00 tma 500++").
 * Preserves `isPlus: true` when trailing "+" appears (displayed as "500+").
 */
export function parseReadingsFromRawText(rawText: string) {
  const results: Kp2cReport["readings"] = [];
  let currentStation: StationId | null = null;

  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.trim().replace(/^[\s*_~•-]+|[\s*_~]+$/g, "").trim();
    if (!line) continue;

    const isSiagaLine = /[:;\-–—]\s*(normal|siaga)/i.test(line);

    if (/^(?:pos\s+)?(?:hulu\s+)?cileungsi\b/i.test(line) && !isSiagaLine) {
      currentStation = "cileungsi";
      continue;
    }
    if (/^(?:pos\s+)?(?:hulu\s+)?cikeas\b/i.test(line) && !isSiagaLine) {
      currentStation = "cikeas";
      continue;
    }
    if (/pertemuan\s+cileungsi|^\s*p2c\b/i.test(line) && !isSiagaLine) {
      currentStation = "p2c";
      continue;
    }
    if (/(?:bawah\s+)?bendung\s+bekasi/i.test(line) && !isSiagaLine) {
      currentStation = "bekasi";
      continue;
    }
    if (/^ket\s*:/i.test(line)) {
      currentStation = null;
      continue;
    }

    if (!currentStation) continue;
    const match = line.match(
      /^(?:jam\s+|pukul\s+)?(\d{1,2})\s*[.:,\s]\s*(\d{2})\s*(?:wib\s*)?(?:tma\s*[:=]?\s*)(?:[<>≤≥«»‹›]\s*)?(\d+)(\+*)\s*(?:\(([^)]*)\)?)?/i
    );
    if (!match) continue;

    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) continue;

    const hh = String(hour).padStart(2, "0");
    const mm = String(minute).padStart(2, "0");
    const tmaCm = Number(match[3]);
    const isPlus = Boolean(match[4] && match[4].length > 0);
    const weather = (match[5] ?? "").trim();

    results.push({
      stationId: currentStation,
      normalLimitCm: STATION_META[currentStation].normalLimitCm,
      observedTime: `${hh}.${mm}`,
      tmaCm,
      isPlus,
      weather,
    });
  }

  return results;
}

/**
 * Builds chronological chart points for Cileungsi, Cikeas, and P2C.
 * If the latest report contains multiple timestamps (either in `readings`
 * or parseable from `rawText`), expand ALL timestamps inside that report so
 * hourly spikes render accurately even for older DB records.
 */
export function buildChartSeries(
  latestReport: Kp2cReport | null,
  history: Kp2cReport[]
): RiverChartPoint[] {
  if (latestReport) {
    let sourceReadings = latestReport.readings;
    const uniqueFromReadings = new Set(
      sourceReadings.map((r) => normalizeTimeKey(r.observedTime)).filter(Boolean)
    );
    if (latestReport.rawText) {
      const fromRaw = parseReadingsFromRawText(latestReport.rawText);
      const uniqueFromRaw = new Set(
        fromRaw.map((r) => normalizeTimeKey(r.observedTime)).filter(Boolean)
      );
      if (
        uniqueFromRaw.size > uniqueFromReadings.size ||
        (uniqueFromRaw.size === uniqueFromReadings.size && fromRaw.length > sourceReadings.length)
      ) {
        sourceReadings = fromRaw;
      }
    }

    const timeSet = new Set(
      sourceReadings
        .map((r) => normalizeTimeKey(r.observedTime))
        .filter(Boolean)
    );
    if (timeSet.size >= 2) {
      const sortedTimes = [...timeSet].sort(
        (a, b) => parseTimeMinutes(a) - parseTimeMinutes(b)
      );
      let lastCil = 0;
      let lastCik = 0;
      let lastP2c = 0;

      return sortedTimes.map((timeKey) => {
        const atTime = sourceReadings.filter(
          (r) => normalizeTimeKey(r.observedTime) === timeKey
        );
        const cil = atTime.find((r) => r.stationId === "cileungsi");
        const cik = atTime.find((r) => r.stationId === "cikeas");
        const p2c = atTime.find((r) => r.stationId === "p2c");
        if (cil) lastCil = cil.tmaCm;
        if (cik) lastCik = cik.tmaCm;
        if (p2c) lastP2c = p2c.tmaCm;
        return {
          label: timeKey,
          cileungsi: lastCil,
          cikeas: lastCik,
          p2c: lastP2c,
        };
      });
    }
  }

  return history.map((r) => ({
    label: normalizeTimeKey(
      r.readings.find((x) => x.stationId === "p2c")?.observedTime ?? "—"
    ),
    cileungsi: getLatestStationTma(r, "cileungsi") ?? 0,
    cikeas: getLatestStationTma(r, "cikeas") ?? 0,
    p2c: getLatestStationTma(r, "p2c") ?? 0,
  }));
}

export interface DailyChartPoint {
  label: string;
  cileungsi: number | null;
  cikeas: number | null;
  p2c: number | null;
  bekasi?: number | null;
  levels: Partial<Record<StationId, AlertLevel>>;
  weather?: Partial<Record<StationId, string>>;
}

export interface DailyChartGroup {
  dateKey: string;
  label: string;
  weekday: string;
  dayNum: string;
  maxLevel: AlertLevel;
  points: DailyChartPoint[];
}

export interface DateStripSlot {
  dateKey: string;
  weekday: string;
  dayNum: string;
  level: AlertLevel | null;
  hasData: boolean;
}

export function formatMonthYearLabel(dateKey: string): string {
  const match = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return "";
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0));
  return new Intl.DateTimeFormat("id-ID", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

function getDatePartsId(dateKey: string): { weekday: string; dayNum: string } {
  const match = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return { weekday: "–", dayNum: dateKey };
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0));
  const weekday = new Intl.DateTimeFormat("id-ID", {
    weekday: "short",
    timeZone: "Asia/Jakarta",
  })
    .format(date)
    .replace(/\.$/, "");
  const dayNum = String(Number(match[3]));
  return { weekday, dayNum };
}

export function getReportDateKey(report: Kp2cReport): string {
  // Prefer explicit DD/MM/YYYY date inside rawText if present (e.g. "Rabu, 23/12/2026")
  const match = report.rawText?.match(/\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/);
  if (match) {
    const dd = match[1].padStart(2, "0");
    const mm = match[2].padStart(2, "0");
    const yyyy = match[3];
    return `${yyyy}-${mm}-${dd}`;
  }

  const ts = Date.parse(report.postedAt);
  if (!Number.isNaN(ts)) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(ts));
    const y = parts.find((p) => p.type === "year")?.value ?? "2026";
    const m = parts.find((p) => p.type === "month")?.value ?? "01";
    const d = parts.find((p) => p.type === "day")?.value ?? "01";
    return `${y}-${m}-${d}`;
  }
  return "unknown";
}

export function formatDateKeyLabel(dateKey: string): string {
  const match = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dateKey;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0));
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

/**
 * Groups KP2C reports by calendar day (WIB / Asia/Jakarta) and deduplicates
 * hourly timestamps within each day. Missing station readings remain `null`
 * (never converted to 0). Explicit "Level Siaga" entries from a report are
 * attached ONLY to that report's latest observed hour.
 * Returned newest day first.
 */
export function buildDailyChartGroups(history: Kp2cReport[]): DailyChartGroup[] {
  type TimeBucket = {
    cileungsi: number | null;
    cikeas: number | null;
    p2c: number | null;
    bekasi: number | null;
    levels: Partial<Record<StationId, AlertLevel>>;
    weather: Partial<Record<StationId, string>>;
  };

  const dayMap = new Map<
    string,
    {
      byTime: Map<string, TimeBucket>;
      maxLevel: AlertLevel;
    }
  >();

  const ensureDay = (dateKey: string) => {
    let day = dayMap.get(dateKey);
    if (!day) {
      day = { byTime: new Map(), maxLevel: "NORMAL" };
      dayMap.set(dateKey, day);
    }
    return day;
  };

  const sortedHistory = [...history].sort(
    (a, b) => Date.parse(a.postedAt) - Date.parse(b.postedAt)
  );

  for (const report of sortedHistory) {
    const baseDateKey = getReportDateKey(report);
    const hasIsoDate = /^\d{4}-\d{2}-\d{2}$/.test(baseDateKey);
    const baseDay = ensureDay(baseDateKey);

    if (report.summaryLevel && ALERT_RANK[report.summaryLevel] > ALERT_RANK[baseDay.maxLevel]) {
      baseDay.maxLevel = report.summaryLevel;
    }

    const explicitLevels = report.rawText
      ? parseExplicitStationLevels(report.rawText)
      : {};
    for (const lvl of Object.values(explicitLevels)) {
      if (lvl && ALERT_RANK[lvl] > ALERT_RANK[baseDay.maxLevel]) {
        baseDay.maxLevel = lvl;
      }
    }

    const sourceReadings = getEffectiveReadings(report);

    const annotated = annotateReadingRollover(sourceReadings);
    let latestItem: AnnotatedReading | null = null;

    for (const item of annotated) {
      const r = item.reading;
      if (
        r.stationId !== "cileungsi" &&
        r.stationId !== "cikeas" &&
        r.stationId !== "p2c" &&
        r.stationId !== "bekasi"
      ) {
        continue;
      }
      if (!latestItem || item.effectiveMinutes > latestItem.effectiveMinutes) {
        latestItem = item;
      }

      const targetDateKey =
        hasIsoDate && item.dayOffset > 0
          ? addDaysToDateKey(baseDateKey, item.dayOffset)
          : baseDateKey;
      const day = ensureDay(targetDateKey);

      const entry: TimeBucket = day.byTime.get(item.timeKey) ?? {
        cileungsi: null,
        cikeas: null,
        p2c: null,
        bekasi: null,
        levels: {},
        weather: {},
      };
      if (typeof r.tmaCm === "number" && Number.isFinite(r.tmaCm)) {
        entry[r.stationId] = r.tmaCm;
      }
      if (r.weather && r.weather.trim()) {
        entry.weather[r.stationId] = r.weather.trim();
      }
      day.byTime.set(item.timeKey, entry);
    }

    // Attach explicit "Level Siaga" ONLY to the chronologically latest hour (accounting for midnight rollover)
    if (latestItem && Object.keys(explicitLevels).length > 0) {
      const targetDateKey =
        hasIsoDate && latestItem.dayOffset > 0
          ? addDaysToDateKey(baseDateKey, latestItem.dayOffset)
          : baseDateKey;
      const targetDay = ensureDay(targetDateKey);
      for (const lvl of Object.values(explicitLevels)) {
        if (lvl && ALERT_RANK[lvl] > ALERT_RANK[targetDay.maxLevel]) {
          targetDay.maxLevel = lvl;
        }
      }
      const latestEntry = targetDay.byTime.get(latestItem.timeKey);
      if (latestEntry) {
        if (explicitLevels.cileungsi) latestEntry.levels.cileungsi = explicitLevels.cileungsi;
        if (explicitLevels.cikeas) latestEntry.levels.cikeas = explicitLevels.cikeas;
        if (explicitLevels.p2c) latestEntry.levels.p2c = explicitLevels.p2c;
        if (explicitLevels.bekasi) latestEntry.levels.bekasi = explicitLevels.bekasi;
      }
    }
  }

  const sortedDayKeys = [...dayMap.keys()].sort((a, b) => b.localeCompare(a));

  return sortedDayKeys.map((dateKey) => {
    const day = dayMap.get(dateKey)!;
    const sortedTimes = [...day.byTime.keys()].sort(
      (a, b) => parseTimeMinutes(a) - parseTimeMinutes(b)
    );

    let maxLevel = day.maxLevel;
    const points: DailyChartPoint[] = sortedTimes.map((timeKey) => {
      const entry = day.byTime.get(timeKey)!;
      if (entry.p2c !== null) {
        const p2cLevel = classifyP2CLevel(entry.p2c);
        if (ALERT_RANK[p2cLevel] > ALERT_RANK[maxLevel]) maxLevel = p2cLevel;
      }
      return {
        label: timeKey,
        cileungsi: entry.cileungsi,
        cikeas: entry.cikeas,
        p2c: entry.p2c,
        bekasi: entry.bekasi,
        levels: entry.levels,
        weather: entry.weather,
      };
    });

    const { weekday, dayNum } = getDatePartsId(dateKey);

    return {
      dateKey,
      label: formatDateKeyLabel(dateKey),
      weekday,
      dayNum,
      maxLevel,
      points,
    };
  });
}

export function getTodayWibDateKey(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const match = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dateKey;
  const dt = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + deltaDays, 12, 0, 0)
  );
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(
    dt.getUTCDate()
  ).padStart(2, "0")}`;
}

export function getDefaultStripStart(groups: DailyChartGroup[], count = 5): string {
  const newestKey =
    groups.find((g) => /^\d{4}-\d{2}-\d{2}$/.test(g.dateKey))?.dateKey ??
    getTodayWibDateKey();
  return addDaysToDateKey(newestKey, -(count - 1));
}

export function isDateInStrip(dateKey: string, stripStart: string, count = 5): boolean {
  const endKey = addDaysToDateKey(stripStart, count - 1);
  return dateKey >= stripStart && dateKey <= endKey;
}

export function shiftStripStart(
  currentStart: string,
  deltaDays: number,
  maxEndKey: string,
  count = 5
): string {
  const candidate = addDaysToDateKey(currentStart, deltaDays);
  const maxStart = addDaysToDateKey(maxEndKey, -(count - 1));
  return candidate > maxStart ? maxStart : candidate;
}

export function formatSelectedDateHeader(dateKey: string, latestTime?: string): string {
  const match = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return latestTime ? `pukul ${latestTime}` : "";
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0));
  const dayLabel = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: "Asia/Jakarta",
  }).format(date);
  return latestTime ? `${dayLabel}, pukul ${latestTime}` : dayLabel;
}

/**
 * Builds a fixed N-day horizontal strip starting strictly at `stripStartDateKey`
 * (oldest left -> newest right). Never derived from `selectedDate` so clicking
 * dates inside the strip never shifts it.
 */
export function buildDateStripSlots(
  groups: DailyChartGroup[],
  count = 5,
  stripStartDateKey?: string | null
): DateStripSlot[] {
  const byKey = new Map(groups.map((g) => [g.dateKey, g]));
  const startKey =
    stripStartDateKey && /^\d{4}-\d{2}-\d{2}$/.test(stripStartDateKey)
      ? stripStartDateKey
      : getDefaultStripStart(groups, count);

  const slots: DateStripSlot[] = [];
  for (let offset = 0; offset < count; offset++) {
    const dateKey = addDaysToDateKey(startKey, offset);
    const group = byKey.get(dateKey);
    const { weekday, dayNum } = getDatePartsId(dateKey);
    slots.push({
      dateKey,
      weekday,
      dayNum,
      level: group ? group.maxLevel : null,
      hasData: Boolean(group),
    });
  }

  return slots;
}

export type StationBarSeverity =
  | "NORMAL"
  | "SIAGA_4"
  | "OVER_NORMAL"
  | "SIAGA_3"
  | "SIAGA_2"
  | "SIAGA_1";

export interface StationBarStyleInfo {
  severity: StationBarSeverity;
  label: string;
  barClass: string;
  textClass: string;
  borderClass: string;
}

const BAR_STYLE_MAP: Record<StationBarSeverity, Omit<StationBarStyleInfo, "severity">> = {
  NORMAL: {
    label: "Normal",
    barClass: "bg-[#168055]",
    textClass: "text-[#168055]",
    borderClass: "border-[#E5E7EB]",
  },
  SIAGA_4: {
    label: "Siaga 4",
    barClass: "bg-[#2563EB]",
    textClass: "text-[#2563EB]",
    borderClass: "border-[#2563EB]/60",
  },
  OVER_NORMAL: {
    label: "Di atas normal",
    barClass: "bg-[#D99B00]",
    textClass: "text-[#D99B00]",
    borderClass: "border-[#D99B00]/60",
  },
  SIAGA_3: {
    label: "Siaga 3",
    barClass: "bg-[#D99B00]",
    textClass: "text-[#D99B00]",
    borderClass: "border-[#D99B00]",
  },
  SIAGA_2: {
    label: "Siaga 2",
    barClass: "bg-[#E56B00]",
    textClass: "text-[#E56B00]",
    borderClass: "border-[#E56B00]",
  },
  SIAGA_1: {
    label: "Siaga 1",
    barClass: "bg-[#C81E1E]",
    textClass: "text-[#C81E1E]",
    borderClass: "border-[#C81E1E]",
  },
};

/**
 * Parses explicit "Level Siaga:" lines from KP2C raw text INCLUDING Siaga 4.
 * Also falls back to checking the summary tweet text if a station is mentioned with "Siaga 4".
 */
export function parseExplicitSiagaLabels(
  rawText?: string
): Partial<Record<StationId, StationBarSeverity>> {
  const result: Partial<Record<StationId, StationBarSeverity>> = {};
  if (!rawText) return result;

  const toSeverity = (txt: string): StationBarSeverity | null => {
    if (/siaga\s*1/i.test(txt)) return "SIAGA_1";
    if (/siaga\s*2/i.test(txt)) return "SIAGA_2";
    if (/siaga\s*3/i.test(txt)) return "SIAGA_3";
    if (/siaga\s*4/i.test(txt)) return "SIAGA_4";
    if (/normal/i.test(txt)) return "NORMAL";
    return null;
  };

  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.trim();
    const m = line.match(
      /^(pos\s+cileungsi|hulu\s+cileungsi|cileungsi|pos\s+cikeas|hulu\s+cikeas|cikeas|p2c|bawah\s+bendung\s+bekasi|bendung\s+bekasi)\s*[:;\-–—]?\s*(.+)$/i
    );
    if (!m) continue;
    const sev = toSeverity(m[2]);
    if (!sev) continue;
    const key = m[1].toLowerCase();
    if (key.includes("cileungsi")) result.cileungsi = sev;
    else if (key.includes("cikeas")) result.cikeas = sev;
    else if (key.includes("p2c")) result.p2c = sev;
    else if (key.includes("bekasi")) result.bekasi = sev;
  }

  return result;
}

const BAR_SEVERITY_RANK: Record<StationBarSeverity, number> = {
  NORMAL: 0,
  OVER_NORMAL: 1,
  SIAGA_4: 2,
  SIAGA_3: 3,
  SIAGA_2: 4,
  SIAGA_1: 5,
};

/**
 * Returns bar color & label for a single reading across all 4 stations.
 * - P2C uses official KP2C thresholds (Normal <= 350, S3 351–450, S2 451–550, S1 > 550).
 * - Other stations use KP2C's explicit Level Siaga (including Siaga 4) for the latest hour.
 * - Readings above normalLimitCm without an explicit Siaga 1/2/3/4 label are colored
 *   yellow ("Di atas normal"), NEVER alarming Siaga 1 red.
 */
export function getStationBarSeverity(
  stationId: StationId,
  tmaCm: number,
  explicitLevel?: StationBarSeverity | null,
  isLatestHour = false
): StationBarStyleInfo {
  const limit = STATION_META[stationId].normalLimitCm;

  if (stationId === "p2c") {
    const sev: StationBarSeverity = classifyP2CLevel(tmaCm);
    return { severity: sev, ...BAR_STYLE_MAP[sev] };
  }

  if (tmaCm <= limit) {
    return { severity: "NORMAL", ...BAR_STYLE_MAP.NORMAL };
  }

  if (isLatestHour && explicitLevel && explicitLevel !== "NORMAL") {
    return { severity: explicitLevel, ...BAR_STYLE_MAP[explicitLevel] };
  }

  return { severity: "OVER_NORMAL", ...BAR_STYLE_MAP.OVER_NORMAL };
}

/**
 * Picks the highest-severity station across all 4 stations for the top status banner,
 * so Siaga 4 or any station above its normal limit is NEVER hidden behind a green "Normal" banner.
 */
export function getHighestStationStatus(
  report: Kp2cReport | null,
  explicitLabels: Partial<Record<StationId, StationBarSeverity>>
): {
  stationId: StationId;
  tmaCm: number | null;
  info: StationBarStyleInfo;
} {
  const fallback: { stationId: StationId; tmaCm: number | null; info: StationBarStyleInfo } = {
    stationId: "p2c",
    tmaCm: null,
    info: { severity: "NORMAL", ...BAR_STYLE_MAP.NORMAL },
  };
  if (!report) return fallback;

  const order: StationId[] = ["p2c", "cileungsi", "cikeas", "bekasi"];
  let best = fallback;

  for (const id of order) {
    const val = getLatestStationTma(report, id);
    if (val === null) continue;
    const info = getStationBarSeverity(id, val, explicitLabels[id], true);
    if (
      best.tmaCm === null ||
      BAR_SEVERITY_RANK[info.severity] > BAR_SEVERITY_RANK[best.info.severity]
    ) {
      best = { stationId: id, tmaCm: val, info };
    }
  }

  return best;
}


