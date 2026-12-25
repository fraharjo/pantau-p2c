import { afterEach, describe, expect, it } from "vitest";
import type { NextRequest } from "next/server";
import { getClientIp } from "@/lib/admin-auth";
import { constantTimeEqual, isCronAuthorized } from "@/lib/admin-server";
import { isReportDataStale } from "@/lib/flood";
import { parseOcrPayload } from "@/lib/ocr";
import { isValidWebPushEndpoint } from "@/lib/push";
import { checkIpRateLimit } from "@/lib/submission-guard";

function mockReq(headers: Record<string, string>): NextRequest {
  const h = new Headers(headers);
  return { headers: h } as unknown as NextRequest;
}

describe("security hardening", () => {
  const origCron = process.env.CRON_SECRET;

  afterEach(() => {
    if (origCron === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = origCron;
  });

  it("constantTimeEqual compares strings safely", () => {
    expect(constantTimeEqual("abc123", "abc123")).toBe(true);
    expect(constantTimeEqual("abc123", "abc124")).toBe(false);
    expect(constantTimeEqual("abc", "abcd")).toBe(false);
  });

  it("isCronAuthorized fails closed when CRON_SECRET is missing or mismatched", () => {
    delete process.env.CRON_SECRET;
    expect(isCronAuthorized(mockReq({ authorization: "Bearer anything" }))).toMatchObject({
      ok: false,
      status: 500,
    });

    process.env.CRON_SECRET = "super-secret-cron-token";
    expect(isCronAuthorized(mockReq({}))).toMatchObject({ ok: false, status: 401 });
    expect(isCronAuthorized(mockReq({ authorization: "Bearer wrong" }))).toMatchObject({
      ok: false,
      status: 401,
    });
    expect(
      isCronAuthorized(mockReq({ authorization: "Bearer super-secret-cron-token" }))
    ).toEqual({ ok: true });
  });

  it("getClientIp prefers platform headers over spoofable x-forwarded-for", () => {
    const req = mockReq({
      "x-forwarded-for": "1.2.3.4, 5.6.7.8",
      "x-vercel-forwarded-for": "203.0.113.10",
    });
    expect(getClientIp(req)).toBe("203.0.113.10");
  });

  it("isValidWebPushEndpoint allows known HTTPS push hosts and blocks SSRF targets", () => {
    expect(isValidWebPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isValidWebPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/xyz")).toBe(
      true
    );
    expect(isValidWebPushEndpoint("https://web.push.apple.com/Q/123")).toBe(true);

    expect(isValidWebPushEndpoint("http://fcm.googleapis.com/fcm/send/abc")).toBe(false);
    expect(isValidWebPushEndpoint("https://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isValidWebPushEndpoint("https://127.0.0.1:8080/internal")).toBe(false);
    expect(isValidWebPushEndpoint("https://localhost/admin")).toBe(false);
    expect(isValidWebPushEndpoint("https://evil.example.com/webhook")).toBe(false);
  });

  it("parseOcrPayload rejects out-of-range TMA values", () => {
    expect(() =>
      parseOcrPayload(
        {
          rawText: "Info KP2C",
          readings: [
            {
              stationId: "p2c",
              normalLimitCm: 350,
              observedTime: "12.00",
              tmaCm: 99999,
              weather: "",
            },
          ],
        },
        { tweetId: "1", tweetUrl: "https://x.com/kp2c_info/status/1", postedAt: "2026-12-25T10:00:00Z" }
      )
    ).toThrow();
  });

  it("isReportDataStale also flags old postedAt reports", () => {
    const now = Date.parse("2026-12-25T10:00:00Z");
    const freshCheck = new Date(now - 10 * 60_000).toISOString();
    const oldPosted = new Date(now - 250 * 60_000).toISOString();
    expect(isReportDataStale(freshCheck, "ok", "NORMAL", now, oldPosted)).toBe(true);
  });

  it("checkIpRateLimit enforces per-IP limits", () => {
    const now = 1_700_000_000_000;
    const req = mockReq({ "x-real-ip": "198.51.100.77" });
    expect(checkIpRateLimit(req, "test_scope", 2, 60, now).allowed).toBe(true);
    expect(checkIpRateLimit(req, "test_scope", 2, 60, now + 100).allowed).toBe(true);
    expect(checkIpRateLimit(req, "test_scope", 2, 60, now + 200).allowed).toBe(false);
    expect(checkIpRateLimit(req, "test_scope", 2, 60, now + 61_000).allowed).toBe(true);
  });
});
