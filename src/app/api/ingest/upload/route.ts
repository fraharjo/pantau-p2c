import { NextRequest, NextResponse } from "next/server";
import { isAdminRequestAuthorized, isCronAuthorized } from "@/lib/admin-server";
import {
  addDaysToDateKey,
  annotateReadingRollover,
  classifyP2CLevel,
  evaluateAlertTrigger,
  getLatestStationTma,
} from "@/lib/flood";
import { parseKp2cWhatsAppReport, sanitizeKp2cRawText } from "@/lib/kp2c-parser";
import { extractReportFromImage, parseOcrPayload } from "@/lib/ocr";
import { broadcastAlert } from "@/lib/push";
import { getStore } from "@/lib/store";
import type { Kp2cReport } from "@/lib/types";

function buildPostedAtIso(
  reportDateKey: string | null,
  latestTime: string | null,
  fallbackIso: string
): string {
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

function parseRawWhatsAppReport(
  rawText: string,
  meta: { tweetId?: string; tweetUrl: string; fallbackIso: string }
): Kp2cReport {
  const trimmed = rawText.trim();
  if (!trimmed || trimmed.length > 20_000) {
    throw new Error("Teks laporan KP2C tidak valid atau terlalu panjang.");
  }
  const parsed = parseKp2cWhatsAppReport(rawText);
  if (parsed.readings.length === 0) {
    throw new Error("Tidak ditemukan baris 'Jam HH.MM tma N' yang valid pada laporan.");
  }
  const validReadings = parsed.readings.filter(
    (r) => Number.isFinite(r.tmaCm) && r.tmaCm >= 0 && r.tmaCm <= 2000
  );
  if (validReadings.length === 0) {
    throw new Error("Nilai TMA di luar batas wajar (0–2000 cm).");
  }

  const annotated = annotateReadingRollover(validReadings).sort(
    (a, b) => a.effectiveMinutes - b.effectiveMinutes
  );
  const latestAnnotated = annotated[annotated.length - 1] ?? null;
  const latestTime = latestAnnotated?.timeKey ?? null;
  const effectiveDateKey =
    parsed.reportDateKey && latestAnnotated && latestAnnotated.dayOffset > 0
      ? addDaysToDateKey(parsed.reportDateKey, latestAnnotated.dayOffset)
      : parsed.reportDateKey;
  const postedAt = buildPostedAtIso(effectiveDateKey, latestTime, meta.fallbackIso);

  const report: Kp2cReport = {
    tweetId: meta.tweetId?.trim() || parsed.dedupeKey,
    tweetUrl: meta.tweetUrl,
    postedAt,
    rawText,
    summaryLevel: "NORMAL",
    readings: validReadings,
  };
  const p2cTma = getLatestStationTma(report, "p2c");
  report.summaryLevel = p2cTma !== null ? classifyP2CLevel(p2cTma) : "NORMAL";
  return report;
}

function sanitizeOfficialTweetUrl(rawUrl: string | undefined, fallback: string): string {
  if (!rawUrl || !rawUrl.trim()) return fallback;
  try {
    const u = new URL(rawUrl.trim());
    if (
      u.protocol === "https:" &&
      (u.hostname === "x.com" || u.hostname === "twitter.com") &&
      /^\/kp2c_info(\/status\/\d+)?\/?$/i.test(u.pathname)
    ) {
      return u.toString();
    }
  } catch {
    // Fall through to default official URL
  }
  return fallback;
}

export async function POST(req: NextRequest) {
  const cronAuth = isCronAuthorized(req);
  const adminAuthorized = cronAuth.ok ? false : await isAdminRequestAuthorized(req);
  if (!cronAuth.ok && !adminAuthorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const store = getStore();
  const checkedAt = new Date().toISOString();

  try {
    const contentType = req.headers.get("content-type") ?? "";
    const tweetId = `manual-${Date.now()}`;
    const tweetUrl = "https://x.com/kp2c_info";

    let skipPush = false;
    let logSource = "manual-upload";
    let report: Kp2cReport;
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("image");
      const providedTweetId = formData.get("tweetId");
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "File gambar (field 'image') wajib diisi" }, { status: 400 });
      }
      const id = typeof providedTweetId === "string" && providedTweetId.trim() ? providedTweetId.trim() : tweetId;
      if (await store.hasTweetId(id)) {
        return NextResponse.json({ status: "skipped", reason: "duplicate tweetId", tweetId: id });
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      report = await extractReportFromImage(buffer.toString("base64"), file.type || "image/jpeg", {
        tweetId: id,
        tweetUrl,
        postedAt: checkedAt,
      });
    } else if (contentType.includes("text/plain")) {
      const rawText = await req.text();
      logSource = "whatsapp-macrodroid";
      report = parseRawWhatsAppReport(rawText, {
        tweetUrl,
        fallbackIso: checkedAt,
      });
      if (await store.hasTweetId(report.tweetId)) {
        return NextResponse.json({
          status: "skipped",
          reason: "duplicate tweetId",
          tweetId: report.tweetId,
        });
      }
    } else {
      const body = (await req.json()) as {
        tweetId?: string;
        tweetUrl?: string;
        postedAt?: string;
        rawText?: string;
        readings?: unknown;
        skipPush?: boolean;
        heartbeatOnly?: boolean;
        message?: string;
      };
      if (body.heartbeatOnly) {
        await store.logIngestion({
          source: "twitter-poll",
          status: "ok",
          message: body.message || "Cek otomatis: belum ada laporan baru.",
          tweetId: null,
          checkedAt,
        });
        return NextResponse.json({ status: "ok", heartbeat: true, checkedAt });
      }
      skipPush = Boolean(body.skipPush);
      const hasReadings = Array.isArray(body.readings) && body.readings.length > 0;
      if (!hasReadings && typeof body.rawText === "string" && body.rawText.trim()) {
        logSource = "whatsapp-macrodroid";
        report = parseRawWhatsAppReport(body.rawText, {
          tweetId: body.tweetId,
          tweetUrl: sanitizeOfficialTweetUrl(body.tweetUrl, tweetUrl),
          fallbackIso: body.postedAt ?? checkedAt,
        });
        if (await store.hasTweetId(report.tweetId)) {
          return NextResponse.json({
            status: "skipped",
            reason: "duplicate tweetId",
            tweetId: report.tweetId,
          });
        }
      } else {
        const id = body.tweetId?.trim() || tweetId;
        if (await store.hasTweetId(id)) {
          return NextResponse.json({ status: "skipped", reason: "duplicate tweetId", tweetId: id });
        }
        const cleanOcrText =
          typeof body.rawText === "string" ? sanitizeKp2cRawText(body.rawText) : body.rawText;
        report = parseOcrPayload(
          { rawText: cleanOcrText, readings: body.readings },
          {
            tweetId: id,
            tweetUrl: sanitizeOfficialTweetUrl(body.tweetUrl, tweetUrl),
            postedAt: body.postedAt ?? checkedAt,
          }
        );
      }
    }

    const prev = await store.getLatestReport();
    const alert = evaluateAlertTrigger(prev, report);
    await store.saveReport(report);

    let pushResult = { sent: 0, failed: 0 };
    if (alert.shouldNotify && !skipPush) {
      pushResult = await broadcastAlert(store, report, alert.severity, alert.reasons);
    }

    await store.logIngestion({
      source: logSource,
      status: "ok",
      message: alert.shouldNotify
        ? `Laporan baru disimpan. Alert: ${alert.reasons.join("; ")}`
        : "Laporan baru disimpan (tidak ada eskalasi alert).",
      tweetId: report.tweetId,
      checkedAt,
    });

    return NextResponse.json({
      status: "ok",
      report,
      alert,
      push: pushResult,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memproses laporan upload";
    await store.logIngestion({
      source: "manual-upload",
      status: "error",
      message,
      tweetId: null,
      checkedAt,
    });
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
