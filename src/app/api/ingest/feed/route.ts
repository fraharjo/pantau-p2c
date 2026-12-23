import { NextRequest, NextResponse } from "next/server";
import { fetchLatestKp2cTweets } from "@/lib/tweet-source";

/**
 * Lightweight relay endpoint so GitHub Actions (Tesseract OCR runner) can fetch
 * parsed @kp2c_info tweets via Vercel if FxTwitter blocks GitHub Actions IPs.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    const tweets = await fetchLatestKp2cTweets();
    return NextResponse.json({ status: "ok", tweets });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal mengambil feed @kp2c_info";
    return NextResponse.json({ status: "error", error: message }, { status: 502 });
  }
}
