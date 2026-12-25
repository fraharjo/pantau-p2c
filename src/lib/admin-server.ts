import { createHmac, timingSafeEqual } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { extractAdminPassword, getAdminSecret } from "@/lib/admin-auth";

export const ADMIN_SESSION_COOKIE = "siaga_admin_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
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

function signPayload(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

export function createAdminSessionToken(): string | null {
  const secret = getAdminSecret();
  if (!secret) return null;
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = `admin.${exp}`;
  const sig = signPayload(payload, secret);
  return `${payload}.${sig}`;
}

export function verifyAdminSessionToken(token: string | undefined | null): boolean {
  if (!token) return false;
  const secret = getAdminSecret();
  if (!secret) return false;

  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "admin") return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp <= Date.now()) return false;

  const payload = `${parts[0]}.${parts[1]}`;
  const expectedSig = signPayload(payload, secret);
  const a = Buffer.from(parts[2], "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function isSupabaseUserAdmin(user: {
  email?: string | null;
  app_metadata?: Record<string, unknown>;
} | null): boolean {
  if (!user) return false;
  if (user.app_metadata?.role === "admin" || user.app_metadata?.is_admin === true) {
    return true;
  }
  const allowedEmails = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (allowedEmails.length > 0 && user.email) {
    return allowedEmails.includes(user.email.toLowerCase());
  }
  return false;
}

/**
 * Checks admin session in Server Components using @supabase/ssr + signed HttpOnly cookie.
 */
export async function verifyServerAdminSession(): Promise<{
  authenticated: boolean;
  via: "cookie" | "supabase" | null;
}> {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (verifyAdminSessionToken(sessionCookie)) {
    return { authenticated: true, via: "cookie" };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (supabaseUrl && supabaseAnonKey) {
    try {
      const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
          setAll() {
            // Read-only in Server Component
          },
        },
      });
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (isSupabaseUserAdmin(user)) {
        return { authenticated: true, via: "supabase" };
      }
    } catch {
      // Fall through to unauthenticated
    }
  }

  return { authenticated: false, via: null };
}

/**
 * Verifies admin authorization on API routes (Bearer/header secret, signed HttpOnly cookie,
 * or @supabase/ssr authenticated admin user).
 */
export async function isAdminRequestAuthorized(req: NextRequest): Promise<boolean> {
  if (isAdminAuthorized(req)) return true;

  const cookieToken = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  if (verifyAdminSessionToken(cookieToken)) return true;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (supabaseUrl && supabaseAnonKey) {
    try {
      const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
        cookies: {
          getAll() {
            return req.cookies.getAll();
          },
          setAll() {
            // No-op in route check
          },
        },
      });
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (isSupabaseUserAdmin(user)) return true;
    } catch {
      return false;
    }
  }

  return false;
}
