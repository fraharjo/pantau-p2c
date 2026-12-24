import { NextRequest, NextResponse } from "next/server";
import {
  STANDARD_LOGIN_ERROR,
  checkAdminLoginRateLimit,
  clearAdminLoginFailures,
  extractAdminPassword,
  getAdminSecret,
  getClientIp,
  isAdminAuthorized,
  recordAdminLoginFailure,
  validateAdminPasswordFormat,
} from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!getAdminSecret()) {
    return NextResponse.json(
      { error: "Konfigurasi autentikasi server belum tersedia." },
      { status: 500 }
    );
  }

  const ip = getClientIp(req);
  const limit = checkAdminLoginRateLimit(ip);
  if (!limit.allowed) {
    const mins = Math.max(1, Math.ceil(limit.retryAfterSeconds / 60));
    return NextResponse.json(
      {
        error: `Terlalu banyak percobaan login gagal. Coba lagi dalam ${mins} menit.`,
        retryAfterSeconds: limit.retryAfterSeconds,
      },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }

  const provided = extractAdminPassword(req);
  const formatCheck = validateAdminPasswordFormat(provided);
  if (!formatCheck.valid) {
    const rec = recordAdminLoginFailure(ip);
    if (rec.locked) {
      const mins = Math.max(1, Math.ceil(rec.retryAfterSeconds / 60));
      return NextResponse.json(
        {
          error: `Terlalu banyak percobaan login gagal. Coba lagi dalam ${mins} menit.`,
          retryAfterSeconds: rec.retryAfterSeconds,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rec.retryAfterSeconds) },
        }
      );
    }
    return NextResponse.json(
      { error: formatCheck.error, remainingAttempts: rec.remainingAttempts },
      { status: 400 }
    );
  }

  if (!isAdminAuthorized(req)) {
    const rec = recordAdminLoginFailure(ip);
    if (rec.locked) {
      const mins = Math.max(1, Math.ceil(rec.retryAfterSeconds / 60));
      return NextResponse.json(
        {
          error: `Terlalu banyak percobaan login gagal. Coba lagi dalam ${mins} menit.`,
          retryAfterSeconds: rec.retryAfterSeconds,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rec.retryAfterSeconds) },
        }
      );
    }
    return NextResponse.json(
      {
        error: `${STANDARD_LOGIN_ERROR} (Sisa percobaan: ${rec.remainingAttempts})`,
        remainingAttempts: rec.remainingAttempts,
      },
      { status: 401 }
    );
  }

  clearAdminLoginFailures(ip);
  return NextResponse.json({ status: "ok" });
}
