import type { NextRequest } from "next/server";
import { getClientIp } from "@/lib/admin-auth";

interface SubmissionEntry {
  timestamps: number[];
  recentPayloads: Array<{ signature: string; at: number }>;
}

const g = globalThis as unknown as {
  __siagaSubmissionGuard?: Map<string, SubmissionEntry>;
};

function getGuardMap(): Map<string, SubmissionEntry> {
  if (!g.__siagaSubmissionGuard) {
    g.__siagaSubmissionGuard = new Map();
  }
  return g.__siagaSubmissionGuard;
}

export interface SubmissionGuardInput {
  req: NextRequest;
  scope: "flood_report" | "shelter_suggest";
  honeypot?: string;
  openedAt?: number;
  signature: string;
  cooldownSeconds?: number;
  maxPerWindow?: number;
  windowSeconds?: number;
}

export interface SubmissionGuardResult {
  allowed: boolean;
  status?: number;
  error?: string;
  retryAfterSeconds?: number;
}

/**
 * Anti-spam guard for public form submissions (Lapor Banjir & Usulkan Posko):
 * 1. Honeypot field check (rejects bots that auto-fill hidden fields)
 * 2. Minimum human fill-time check (rejects instant automated POSTs < 1.2s)
 * 3. Per-IP cooldown + sliding window rate limit
 * 4. Duplicate payload suppression within 5 minutes
 */
export function checkPublicSubmissionGuard(
  input: SubmissionGuardInput
): SubmissionGuardResult {
  if (typeof input.honeypot === "string" && input.honeypot.trim().length > 0) {
    return {
      allowed: false,
      status: 400,
      error: "Permintaan tidak valid.",
    };
  }

  const now = Date.now();
  if (typeof input.openedAt === "number" && Number.isFinite(input.openedAt)) {
    const elapsedMs = now - input.openedAt;
    if (elapsedMs >= 0 && elapsedMs < 1200) {
      return {
        allowed: false,
        status: 429,
        error: "Terlalu cepat mengirim formulir. Mohon tunggu sebentar lalu coba lagi.",
        retryAfterSeconds: 3,
      };
    }
  }

  const cooldownMs = (input.cooldownSeconds ?? 12) * 1000;
  const windowMs = (input.windowSeconds ?? 120) * 1000;
  const maxPerWindow = input.maxPerWindow ?? 4;
  const duplicateWindowMs = 5 * 60 * 1000;

  const ip = getClientIp(input.req);
  const key = `${input.scope}:${ip}`;
  const map = getGuardMap();
  const entry = map.get(key) ?? { timestamps: [], recentPayloads: [] };

  // Prune old entries
  entry.timestamps = entry.timestamps.filter((t) => now - t < windowMs);
  entry.recentPayloads = entry.recentPayloads.filter((p) => now - p.at < duplicateWindowMs);

  const lastAt = entry.timestamps[entry.timestamps.length - 1];
  if (lastAt && now - lastAt < cooldownMs) {
    const retryAfterSeconds = Math.max(1, Math.ceil((cooldownMs - (now - lastAt)) / 1000));
    map.set(key, entry);
    return {
      allowed: false,
      status: 429,
      error: `Terlalu cepat mengirim laporan. Tunggu ${retryAfterSeconds} detik sebelum mengirim lagi.`,
      retryAfterSeconds,
    };
  }

  if (entry.timestamps.length >= maxPerWindow) {
    const oldest = entry.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    map.set(key, entry);
    return {
      allowed: false,
      status: 429,
      error: `Batas pengiriman sementara tercapai. Coba lagi dalam ${retryAfterSeconds} detik.`,
      retryAfterSeconds,
    };
  }

  const isDuplicate = entry.recentPayloads.some((p) => p.signature === input.signature);
  if (isDuplicate) {
    map.set(key, entry);
    return {
      allowed: false,
      status: 429,
      error: "Laporan dengan lokasi yang sama baru saja dikirim. Mohon tunggu beberapa menit.",
      retryAfterSeconds: 60,
    };
  }

  entry.timestamps.push(now);
  entry.recentPayloads.push({ signature: input.signature, at: now });
  map.set(key, entry);

  return { allowed: true };
}

const gApiRate = globalThis as unknown as {
  __siagaApiRateLimit?: Map<string, number[]>;
};

export function checkIpRateLimit(
  req: NextRequest,
  scope: string,
  maxRequests: number,
  windowSeconds: number,
  nowMs: number = Date.now()
): { allowed: boolean; retryAfterSeconds: number } {
  if (!gApiRate.__siagaApiRateLimit) {
    gApiRate.__siagaApiRateLimit = new Map();
  }
  const map = gApiRate.__siagaApiRateLimit;
  const windowMs = windowSeconds * 1000;
  const ip = getClientIp(req);
  const key = `${scope}:${ip}`;

  if (map.size >= 2000 && !map.has(key)) {
    for (const [k, list] of map.entries()) {
      const active = list.filter((t) => nowMs - t < windowMs);
      if (active.length === 0) map.delete(k);
    }
    if (map.size >= 2000) {
      const firstKey = map.keys().next().value;
      if (firstKey !== undefined) map.delete(firstKey);
    }
  }

  const recent = (map.get(key) ?? []).filter((t) => nowMs - t < windowMs);
  if (recent.length >= maxRequests) {
    const oldest = recent[0] ?? nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (nowMs - oldest)) / 1000));
    map.set(key, recent);
    return { allowed: false, retryAfterSeconds };
  }

  recent.push(nowMs);
  map.set(key, recent);
  return { allowed: true, retryAfterSeconds: 0 };
}
