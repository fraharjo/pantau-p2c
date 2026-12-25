import { NextRequest, NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/admin-auth";
import { isAdminRequestAuthorized } from "@/lib/admin-server";
import { evaluateAlertTrigger } from "@/lib/flood";
import { extractReportFromImage, parseOcrPayload } from "@/lib/ocr";
import { broadcastAlert } from "@/lib/push";
import { getStore } from "@/lib/store";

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
    let report;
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
      const id = body.tweetId?.trim() || tweetId;
      if (await store.hasTweetId(id)) {
        return NextResponse.json({ status: "skipped", reason: "duplicate tweetId", tweetId: id });
      }
      report = parseOcrPayload(
        { rawText: body.rawText, readings: body.readings },
        {
          tweetId: id,
          tweetUrl: sanitizeOfficialTweetUrl(body.tweetUrl, tweetUrl),
          postedAt: body.postedAt ?? checkedAt,
        }
      );
    }

    const prev = await store.getLatestReport();
    const alert = evaluateAlertTrigger(prev, report);
    await store.saveReport(report);

    let pushResult = { sent: 0, failed: 0 };
    if (alert.shouldNotify && !skipPush) {
      pushResult = await broadcastAlert(store, report, alert.severity, alert.reasons);
    }

    await store.logIngestion({
      source: "manual-upload",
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
