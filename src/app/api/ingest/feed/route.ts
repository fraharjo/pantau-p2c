import { NextRequest, NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/admin-server";
import { fetchLatestKp2cTweets } from "@/lib/tweet-source";

/**
 * Lightweight relay endpoint so GitHub Actions (Tesseract OCR runner) can fetch
 * parsed @kp2c_info tweets via Vercel if FxTwitter blocks GitHub Actions IPs.
 */
export async function GET(req: NextRequest) {
  const auth = isCronAuthorized(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const rawCount = Number(req.nextUrl.searchParams.get("count") ?? "10");
    const count = Number.isFinite(rawCount) ? Math.min(100, Math.max(1, Math.round(rawCount))) : 10;
    const tweets = await fetchLatestKp2cTweets(undefined, { count });
    return NextResponse.json({ status: "ok", count, tweets });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal mengambil feed @kp2c_info";
    return NextResponse.json({ status: "error", error: message }, { status: 502 });
  }
}
