import { NextRequest, NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/admin-server";
import { evaluateAlertTrigger } from "@/lib/flood";
import { extractReportFromImage, NonReportImageError } from "@/lib/ocr";
import { broadcastAlert } from "@/lib/push";
import { getStore } from "@/lib/store";
import { fetchLatestKp2cTweets } from "@/lib/tweet-source";

export async function POST(req: NextRequest) {
  const auth = isCronAuthorized(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const store = getStore();
  const checkedAt = new Date().toISOString();

  try {
    const tweets = await fetchLatestKp2cTweets();
    const relevant = tweets.filter(
      (t) =>
        /\/kp2c_info\/status\/\d+/i.test(t.tweetUrl) &&
        t.imageUrls.length > 0 &&
        /infokp2c|#tma|\btma\b|cileungsi|cikeas/i.test(t.text)
    );

    if (relevant.length === 0) {
      await store.logIngestion({
        source: "poll",
        status: "ok",
        message: `Cek selesai (${tweets.length} tweet), belum ada laporan TMA bergambar baru.`,
        tweetId: null,
        checkedAt,
      });
      return NextResponse.json({ status: "ok", processed: 0 });
    }

    for (const candidate of relevant) {
      if (await store.hasTweetId(candidate.tweetId)) {
        await store.logIngestion({
          source: "poll",
          status: "ok",
          message: `Tidak ada laporan baru (terakhir: ${candidate.tweetId}).`,
          tweetId: candidate.tweetId,
          checkedAt,
        });
        return NextResponse.json({ status: "ok", processed: 0, skippedDuplicate: candidate.tweetId });
      }

      let report = null;
      for (const imgUrl of candidate.imageUrls) {
        const imgRes = await fetch(imgUrl);
        if (!imgRes.ok) {
          throw new Error(`Gagal mengunduh gambar screenshot KP2C (HTTP ${imgRes.status})`);
        }
        const contentType = imgRes.headers.get("content-type") ?? "image/jpeg";
        const buffer = Buffer.from(await imgRes.arrayBuffer());

        try {
          report = await extractReportFromImage(buffer.toString("base64"), contentType, {
            tweetId: candidate.tweetId,
            tweetUrl: candidate.tweetUrl,
            postedAt: candidate.postedAt,
          });
          break;
        } catch (err: unknown) {
          if (err instanceof NonReportImageError) {
            continue;
          }
          throw err;
        }
      }

      if (!report) {
        continue;
      }

      const prev = await store.getLatestReport();
      const alert = evaluateAlertTrigger(prev, report);
      await store.saveReport(report);

      let pushResult = { sent: 0, failed: 0 };
      if (alert.shouldNotify) {
        pushResult = await broadcastAlert(store, report, alert.severity, alert.reasons);
      }

      await store.logIngestion({
        source: "poll",
        status: "ok",
        message: `Tweet ${candidate.tweetId} berhasil diproses.`,
        tweetId: candidate.tweetId,
        checkedAt,
      });

      return NextResponse.json({
        status: "ok",
        processed: 1,
        tweetId: candidate.tweetId,
        alert,
        push: pushResult,
      });
    }

    await store.logIngestion({
      source: "poll",
      status: "ok",
      message: `Cek selesai (${relevant.length} tweet), postingan terbaru bukan laporan TMA KP2C.`,
      tweetId: null,
      checkedAt,
    });
    return NextResponse.json({
      status: "ok",
      processed: 0,
      skippedNonReport: relevant[0]?.tweetId ?? null,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal polling @kp2c_info";
    await store.logIngestion({
      source: "poll",
      status: "error",
      message,
      tweetId: null,
      checkedAt,
    });
    return NextResponse.json({ status: "error", error: message }, { status: 502 });
  }
}
