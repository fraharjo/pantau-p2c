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
    label: "Semata kaki (± 10–20 cm)",
    shortLabel: "Semata kaki",
    color: "#eab308",
    bgClass: "bg-[#fefce8] border-[#fde047]",
    textClass: "text-[#854d0e]",
  },
  selutut: {
    label: "Selutut (± 30–50 cm)",
    shortLabel: "Selutut",
    color: "#ea580c",
    bgClass: "bg-[#fff7ed] border-[#fdba74]",
    textClass: "text-[#9a3412]",
  },
  sepinggang: {
    label: "Sepinggang (± 60–100 cm)",
    shortLabel: "Sepinggang",
    color: "#dc2626",
    bgClass: "bg-[#fef2f2] border-[#fca5a5]",
    textClass: "text-[#991b1b]",
  },
  lebih: {
    label: "Di atas pinggang (> 100 cm)",
    shortLabel: "> Pinggang",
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

/**
 * V1 heuristic projection for P2C peak TMA 2–4 hours ahead
 * based on Hulu Cileungsi (normal 100 cm) and Hulu Cikeas (normal 200 cm).
 */
export function projectP2CPeak(cileungsiCm: number, cikeasCm: number): number {
  const cilExcess = Math.max(0, cileungsiCm - STATION_META.cileungsi.normalLimitCm);
  const cikExcess = Math.max(0, cikeasCm - STATION_META.cikeas.normalLimitCm);
  const base = Math.min(340, Math.round(cileungsiCm * 0.75 + cikeasCm * 0.95));
  const surge = Math.round(cilExcess * 1.05 + cikExcess * 0.85);
  return Math.min(720, Math.max(120, Math.round(base * 0.55 + surge + 90)));
}

export function getLatestStationTma(report: Kp2cReport, stationId: StationId): number | null {
  const matches = report.readings.filter((r) => r.stationId === stationId);
  if (matches.length === 0) return null;
  return matches[matches.length - 1].tmaCm;
}

export function evaluateAlertTrigger(
  prev: Kp2cReport | null,
  next: Kp2cReport
): { shouldNotify: boolean; severity: AlertLevel; reasons: string[] } {
  const reasons: string[] = [];
  const nextP2c = getLatestStationTma(next, "p2c") ?? 0;
  const nextLevel = classifyP2CLevel(nextP2c);
  const prevLevel = prev ? classifyP2CLevel(getLatestStationTma(prev, "p2c") ?? 0) : "NORMAL";

  if (ALERT_RANK[nextLevel] > ALERT_RANK[prevLevel]) {
    reasons.push(`Status P2C naik ke ${ALERT_LABEL[nextLevel]} (${nextP2c} cm)`);
  }

  for (const upstreamId of ["cileungsi", "cikeas"] as const) {
    const limit = STATION_META[upstreamId].normalLimitCm;
    const prevVal = prev ? getLatestStationTma(prev, upstreamId) : null;
    const nextVal = getLatestStationTma(next, upstreamId);
    if (nextVal !== null && nextVal > limit && (prevVal === null || prevVal <= limit)) {
      reasons.push(
        `Hulu ${STATION_META[upstreamId].shortName} melewati batas normal (${nextVal} / ${limit} cm)`
      );
    }
  }

  const severity: AlertLevel =
    reasons.length > 0 && nextLevel === "NORMAL" ? "SIAGA_3" : nextLevel;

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

/**
 * Builds chronological chart points for Cileungsi, Cikeas, and P2C.
 * If the latest report contains multiple timestamps (typical KP2C WA broadcast),
 * expand ALL timestamps inside that report so hourly spikes render accurately.
 */
export function buildChartSeries(
  latestReport: Kp2cReport | null,
  history: Kp2cReport[]
): RiverChartPoint[] {
  if (latestReport) {
    const timeSet = new Set(
      latestReport.readings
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
        const atTime = latestReport.readings.filter(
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
