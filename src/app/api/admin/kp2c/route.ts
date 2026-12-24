import { NextRequest, NextResponse } from "next/server";
import { isAdminRequestAuthorized } from "@/lib/admin-server";
import {
  addDaysToDateKey,
  annotateReadingRollover,
  classifyP2CLevel,
  evaluateAlertTrigger,
  getLatestStationTma,
} from "@/lib/flood";
import { parseKp2cWhatsAppReport } from "@/lib/kp2c-parser";
import { broadcastAlert } from "@/lib/push";
import { getStore } from "@/lib/store";
import type { Kp2cReport } from "@/lib/types";

function buildPostedAtIso(reportDateKey: string | null, latestTime: string | null, fallbackIso: string): string {
  if (!reportDateKey || !/^\d{4}-\d{2}-\d{2}$/.test(reportDateKey)) return fallbackIso;
  if (latestTime && /^(\d{2})\.(\d{2})$/.test(latestTime)) {
    const [hh, mm] = latestTime.split(".");
    const wibIso = `${reportDateKey}T${hh}:${mm}:00+07:00`;
    const ts = Date.parse(wibIso);
    if (!Number.isNaN(ts)) return new Date(ts).toISOString();
  }
  const fallbackWib = `${reportDateKey}T12:00:00+07:00`;
  const ts = Date.parse(fallbackWib);
  return Number.isNaN(ts) ? fallbackIso : new Date(ts).toISOString();
}

export async function POST(req: NextRequest) {
  if (!(await isAdminRequestAuthorized(req))) {
    return NextResponse.json(
      { error: "Akses ditolak. Silakan login sebagai admin terlebih dahulu." },
      { status: 401 }
    );
  }

  const store = getStore();
  const checkedAt = new Date().toISOString();

  try {
    const body = (await req.json()) as {
      rawText?: string;
      sendPush?: boolean;
      force?: boolean;
    };

    // Preserve rawText verbatim without modifying whitespace/content
    const rawText = typeof body.rawText === "string" ? body.rawText : "";
    if (!rawText.trim()) {
      return NextResponse.json(
        { error: "Teks laporan KP2C wajib diisi." },
        { status: 400 }
      );
    }

    const parsed = parseKp2cWhatsAppReport(rawText);
    if (parsed.readings.length === 0) {
      return NextResponse.json(
        {
          error: "Tidak ditemukan baris 'Jam HH.MM tma N' yang valid pada laporan.",
          unparsedLines: parsed.unparsedLines,
        },
        { status: 400 }
      );
    }

    const tweetId = parsed.dedupeKey;
    if (!body.force && (await store.hasTweetId(tweetId))) {
      return NextResponse.json({
        status: "skipped",
        reason: "duplicate",
        tweetId,
        message: "Laporan yang sama sudah pernah disimpan (duplikat dicegah).",
      });
    }

    const annotated = annotateReadingRollover(parsed.readings).sort(
      (a, b) => a.effectiveMinutes - b.effectiveMinutes
    );
    const latestAnnotated = annotated[annotated.length - 1] ?? null;
    const latestTime = latestAnnotated?.timeKey ?? null;
    const effectiveDateKey =
      parsed.reportDateKey && latestAnnotated && latestAnnotated.dayOffset > 0
        ? addDaysToDateKey(parsed.reportDateKey, latestAnnotated.dayOffset)
        : parsed.reportDateKey;
    const postedAt = buildPostedAtIso(effectiveDateKey, latestTime, checkedAt);

    const report: Kp2cReport = {
      tweetId,
      tweetUrl: "https://x.com/kp2c_info",
      postedAt,
      rawText,
      summaryLevel: "NORMAL",
      readings: parsed.readings,
    };

    const p2cTma = getLatestStationTma(report, "p2c");
    report.summaryLevel = p2cTma !== null ? classifyP2CLevel(p2cTma) : "NORMAL";

    const prev = await store.getLatestReport();
    const alert = evaluateAlertTrigger(prev, report);
    await store.saveReport(report);

    const sendPush = body.sendPush !== false;
    let pushResult = { sent: 0, failed: 0 };
    if (alert.shouldNotify && sendPush) {
      pushResult = await broadcastAlert(store, report, alert.severity, alert.reasons);
    }

    await store.logIngestion({
      source: "manual-upload",
      status: "ok",
      message: `Admin WA paste disimpan (${parsed.readings.length} baris, ${parsed.unparsedLines.length} gagal dibaca).`,
      tweetId: report.tweetId,
      checkedAt,
    });

    return NextResponse.json({
      status: "ok",
      report,
      parsed: {
        reportDateKey: parsed.reportDateKey,
        stationLevels: parsed.stationLevels,
        readingCount: parsed.readings.length,
        unparsedCount: parsed.unparsedLines.length,
      },
      alert,
      push: pushResult,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal menyimpan laporan KP2C.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
