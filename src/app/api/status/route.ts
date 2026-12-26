import { NextResponse } from "next/server";
import {
  classifyP2CLevel,
  getLatestStationTmaAcrossHistory,
  isDataStale,
  projectP2CPeak,
} from "@/lib/flood";
import { getStore } from "@/lib/store";
import type { StatusResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const store = getStore();
    const [history, latestLog] = await Promise.all([
      store.getReports(200),
      store.getLatestIngestionLog(),
    ]);

    const latestReport = history[0] ?? null;
    const cileungsiCm = getLatestStationTmaAcrossHistory(latestReport, history, "cileungsi") ?? 50;
    const cikeasCm = getLatestStationTmaAcrossHistory(latestReport, history, "cikeas") ?? 140;
    const p2cCm = getLatestStationTmaAcrossHistory(latestReport, history, "p2c") ?? 170;

    const projectedP2CPeakCm = projectP2CPeak(cileungsiCm, cikeasCm, p2cCm);
    const effectiveP2CLevel = classifyP2CLevel(Math.max(p2cCm, projectedP2CPeakCm));

    const lastCheckedAt = latestLog?.checkedAt ?? latestReport?.postedAt ?? null;
    const stale = isDataStale(lastCheckedAt, latestLog?.status ?? (latestReport ? "ok" : null));

    const body: StatusResponse = {
      latestReport,
      history: [...history].reverse(),
      projectedP2CPeakCm,
      effectiveP2CLevel,
      isStale: stale,
      lastCheckedAt,
      latestLogStatus: latestLog?.status ?? (latestReport ? "ok" : null),
      latestLogMessage:
        latestLog?.message ??
        (store.mode === "memory"
          ? "Mode lokal (seed 21 Des 2026). Hubungkan Supabase & Twitter API untuk auto-update."
          : "Menunggu jadwal pengecekan berikutnya."),
      storageMode: store.mode,
    };

    return NextResponse.json(body, {
      headers: {
        "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30",
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memuat status TMA";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
