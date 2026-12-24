import { NextRequest, NextResponse } from "next/server";
import {
  STANDARD_LOGIN_ERROR,
  checkAdminLoginRateLimit,
  clearAdminLoginFailures,
  extractAdminPassword,
  getAdminSecret,
  getClientIp,
  recordAdminLoginFailure,
  validateAdminPasswordFormat,
} from "@/lib/admin-auth";
import {
  ADMIN_SESSION_COOKIE,
  createAdminSessionToken,
} from "@/lib/admin-server";

export const dynamic = "force-dynamic";

async function handleVerify(req: NextRequest, providedOverride?: string) {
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

  const provided = (providedOverride ?? extractAdminPassword(req)).trim();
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

  if (provided !== getAdminSecret()) {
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
  const token = createAdminSessionToken();
  const res = NextResponse.json({ status: "ok" });
  if (token) {
    res.cookies.set(ADMIN_SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 7 * 24 * 60 * 60,
    });
  }
  return res;
}

export async function GET(req: NextRequest) {
  return handleVerify(req);
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { password?: string };
  return handleVerify(req, typeof body.password === "string" ? body.password : undefined);
}

export async function DELETE() {
  const res = NextResponse.json({ status: "ok" });
  res.cookies.set(ADMIN_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}
