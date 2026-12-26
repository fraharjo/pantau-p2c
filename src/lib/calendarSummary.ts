import {
  ALERT_RANK,
  STATION_META,
  buildDailyChartGroups,
  classifyP2CLevel,
  parseExplicitSiagaLabels,
} from "@/lib/flood";
import type { AlertLevel, Kp2cReport, StationId } from "@/lib/types";

export interface CalendarDaySummary {
  maxLevel: AlertLevel;
  peakTma: number;
  station: string;
}

const STATION_SHORT_NAME: Record<StationId, string> = {
  cileungsi: "Hulu Cileungsi",
  cikeas: "Hulu Cikeas",
  p2c: "P2C",
  bekasi: "Bendung Bekasi",
};

function normalizeToAlertLevel(
  stationId: StationId,
  tmaCm: number,
  explicitLevel: ReturnType<typeof parseExplicitSiagaLabels>[StationId]
): AlertLevel {
  if (stationId === "p2c") {
    return classifyP2CLevel(tmaCm);
  }
  if (explicitLevel === "SIAGA_1" || explicitLevel === "SIAGA_2" || explicitLevel === "SIAGA_3") {
    return explicitLevel;
  }
  if (tmaCm > STATION_META[stationId].normalLimitCm) {
    return "SIAGA_3";
  }
  return "NORMAL";
}

export function buildCalendarSummaryMap(
  reports: Kp2cReport[],
  monthPrefix?: string
): Record<string, CalendarDaySummary> {
  const groups = buildDailyChartGroups(reports);
  const summary: Record<string, CalendarDaySummary> = {};

  for (const group of groups) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(group.dateKey)) continue;
    if (monthPrefix && !group.dateKey.startsWith(`${monthPrefix}-`)) continue;

    const explicit = parseExplicitSiagaLabels(group.rawText);
    let maxLevel: AlertLevel = group.level;
    let peakTma = 0;
    let peakStation: StationId = "p2c";
    let bestRank = -1;

    for (const r of group.readings) {
      const lvl = normalizeToAlertLevel(r.stationId, r.tmaCm, explicit[r.stationId]);
      const rank = ALERT_RANK[lvl];
      if (rank > bestRank || (rank === bestRank && r.tmaCm > peakTma)) {
        bestRank = rank;
        maxLevel = ALERT_RANK[lvl] > ALERT_RANK[maxLevel] ? lvl : maxLevel;
        peakTma = r.tmaCm;
        peakStation = r.stationId;
      }
    }

    if (group.readings.length > 0) {
      summary[group.dateKey] = {
        maxLevel,
        peakTma,
        station: STATION_SHORT_NAME[peakStation] ?? STATION_META[peakStation].name,
      };
    }
  }

  return summary;
}
