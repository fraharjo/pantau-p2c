import {
  ALERT_RANK,
  STATION_META,
  buildDailyChartGroups,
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

const STATION_IDS: StationId[] = ["cileungsi", "cikeas", "p2c", "bekasi"];

export function buildCalendarSummaryMap(
  reports: Kp2cReport[],
  monthPrefix?: string
): Record<string, CalendarDaySummary> {
  const groups = buildDailyChartGroups(reports);
  const summary: Record<string, CalendarDaySummary> = {};

  for (const group of groups) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(group.dateKey)) continue;
    if (monthPrefix && !group.dateKey.startsWith(`${monthPrefix}-`)) continue;

    let maxLevel: AlertLevel = group.maxLevel;
    let peakTma = 0;
    let peakStation: StationId = "p2c";
    let bestRank = -1;
    let hasReading = false;

    for (const point of group.points) {
      for (const st of STATION_IDS) {
        const val = point[st];
        if (typeof val !== "number") continue;
        hasReading = true;
        const lvl = point.levels[st] ?? "NORMAL";
        const rank = ALERT_RANK[lvl];
        if (rank > bestRank || (rank === bestRank && val > peakTma)) {
          bestRank = rank;
          if (ALERT_RANK[lvl] > ALERT_RANK[maxLevel]) {
            maxLevel = lvl;
          }
          peakTma = val;
          peakStation = st;
        }
      }
    }

    if (hasReading) {
      summary[group.dateKey] = {
        maxLevel,
        peakTma,
        station: STATION_SHORT_NAME[peakStation] ?? STATION_META[peakStation].name,
      };
    }
  }

  return summary;
}
