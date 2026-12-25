import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

/**
 * Standard printable ASCII password policy (6–128 chars, no spaces/control chars)
 * to block malformed or injection-style payloads before secret comparison.
 */
export const ADMIN_PASSWORD_REGEX =
  /^[A-Za-z0-9!@#$%^&*()_+\-=\[\]{};':"\\|,.<>/?`~]{6,128}$/;

export const STANDARD_FORMAT_ERROR =
  "Format kata sandi tidak valid. Gunakan 6–128 karakter tanpa spasi.";

export const STANDARD_LOGIN_ERROR =
  "Kata sandi admin salah. Periksa kembali kredensial Anda.";

const MAX_FAILED_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60_000;
const LOCKOUT_MS = 15 * 60_000;
const MAX_RATE_LIMIT_ENTRIES = 2000;

interface RateLimitEntry {
  failures: number[];
  lockedUntil: number;
}

const loginAttemptsByIp = new Map<string, RateLimitEntry>();

export function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Returns the admin secret from ADMIN_PASSWORD, falling back to CRON_SECRET
 * so existing deployments work without requiring an extra env var.
 */
export function getAdminSecret(): string {
  return (process.env.ADMIN_PASSWORD || process.env.CRON_SECRET || "").trim();
}

export function extractAdminPassword(req: NextRequest): string {
  const auth = req.headers.get("authorization") ?? "";
  if (auth.startsWith("Bearer ")) {
    return auth.slice("Bearer ".length).trim();
  }
  return (req.headers.get("x-admin-password") ?? "").trim();
}

export function validateAdminPasswordFormat(password: string): {
  valid: boolean;
  error?: string;
} {
  if (!ADMIN_PASSWORD_REGEX.test(password)) {
    return { valid: false, error: STANDARD_FORMAT_ERROR };
  }
  return { valid: true };
}

export function getClientIp(req: NextRequest): string {
  // Prefer platform-set single-IP headers that clients cannot trivially spoof
  const platformIp =
    req.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("cf-connecting-ip")?.trim() ||
    req.headers.get("x-real-ip")?.trim();
  if (platformIp) return platformIp;

  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return "unknown";
}

function pruneRateLimitMap(nowMs: number): void {
  if (loginAttemptsByIp.size < MAX_RATE_LIMIT_ENTRIES) return;
  for (const [key, entry] of loginAttemptsByIp.entries()) {
    const hasRecent = entry.failures.some((ts) => nowMs - ts < WINDOW_MS);
    if (!hasRecent && entry.lockedUntil <= nowMs) {
      loginAttemptsByIp.delete(key);
    }
  }
  if (loginAttemptsByIp.size >= MAX_RATE_LIMIT_ENTRIES) {
    const firstKey = loginAttemptsByIp.keys().next().value;
    if (firstKey !== undefined) loginAttemptsByIp.delete(firstKey);
  }
}

export function checkAdminLoginRateLimit(
  ip: string,
  nowMs: number = Date.now()
): { allowed: boolean; retryAfterSeconds: number; remainingAttempts: number } {
  const entry = loginAttemptsByIp.get(ip);
  if (!entry) {
    return { allowed: true, retryAfterSeconds: 0, remainingAttempts: MAX_FAILED_ATTEMPTS };
  }

  if (entry.lockedUntil > nowMs) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.lockedUntil - nowMs) / 1000)),
      remainingAttempts: 0,
    };
  }

  const recent = entry.failures.filter((ts) => nowMs - ts < WINDOW_MS);
  entry.failures = recent;
  if (recent.length === 0) {
    loginAttemptsByIp.delete(ip);
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - recent.length),
  };
}

export function recordAdminLoginFailure(
  ip: string,
  nowMs: number = Date.now()
): { locked: boolean; retryAfterSeconds: number; remainingAttempts: number } {
  pruneRateLimitMap(nowMs);
  const existing = loginAttemptsByIp.get(ip) ?? { failures: [], lockedUntil: 0 };
  const recent = existing.failures.filter((ts) => nowMs - ts < WINDOW_MS);
  recent.push(nowMs);

  let lockedUntil = existing.lockedUntil > nowMs ? existing.lockedUntil : 0;
  if (recent.length >= MAX_FAILED_ATTEMPTS) {
    lockedUntil = nowMs + LOCKOUT_MS;
  }

  loginAttemptsByIp.set(ip, { failures: recent, lockedUntil });

  if (lockedUntil > nowMs) {
    return {
      locked: true,
      retryAfterSeconds: Math.max(1, Math.ceil((lockedUntil - nowMs) / 1000)),
      remainingAttempts: 0,
    };
  }

  return {
    locked: false,
    retryAfterSeconds: 0,
    remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - recent.length),
  };
}

export function clearAdminLoginFailures(ip: string): void {
  loginAttemptsByIp.delete(ip);
}

export function isAdminAuthorized(req: NextRequest): boolean {
  const secret = getAdminSecret();
  if (!secret) return false;

  const provided = extractAdminPassword(req);
  if (!provided) return false;

  return constantTimeEqual(provided, secret);
}

/**
 * Fail-closed verification for cron/ingest endpoints using CRON_SECRET.
 */
export function isCronAuthorized(
  req: NextRequest
): { ok: true } | { ok: false; status: 401 | 500; error: string } {
  const secret = (process.env.CRON_SECRET || "").trim();
  if (!secret) {
    return {
      ok: false,
      status: 500,
      error: "CRON_SECRET belum dikonfigurasi di server.",
    };
  }

  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  const provided = auth.slice("Bearer ".length).trim();
  if (!provided || !constantTimeEqual(provided, secret)) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  return { ok: true };
}
