import { NextRequest, NextResponse } from "next/server";
import { evaluateAlertTrigger } from "@/lib/flood";
import { extractReportFromImage } from "@/lib/ocr";
import { broadcastAlert } from "@/lib/push";
import { getStore } from "@/lib/store";
import { fetchLatestKp2cTweets } from "@/lib/tweet-source";

export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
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

    const latest = relevant[0];
    if (await store.hasTweetId(latest.tweetId)) {
      await store.logIngestion({
        source: "poll",
        status: "ok",
        message: `Tidak ada laporan baru (terakhir: ${latest.tweetId}).`,
        tweetId: latest.tweetId,
        checkedAt,
      });
      return NextResponse.json({ status: "ok", processed: 0, skippedDuplicate: latest.tweetId });
    }

    const imgRes = await fetch(latest.imageUrls[0]);
    if (!imgRes.ok) {
      throw new Error(`Gagal mengunduh gambar screenshot KP2C (HTTP ${imgRes.status})`);
    }
    const contentType = imgRes.headers.get("content-type") ?? "image/jpeg";
    const buffer = Buffer.from(await imgRes.arrayBuffer());

    const report = await extractReportFromImage(buffer.toString("base64"), contentType, {
      tweetId: latest.tweetId,
      tweetUrl: latest.tweetUrl,
      postedAt: latest.postedAt,
    });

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
      message: `Tweet ${latest.tweetId} berhasil diproses.`,
      tweetId: latest.tweetId,
      checkedAt,
    });

    return NextResponse.json({
      status: "ok",
      processed: 1,
      tweetId: latest.tweetId,
      alert,
      push: pushResult,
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
