import type { NextRequest } from "next/server";

/**
 * Returns the admin secret from ADMIN_PASSWORD, falling back to CRON_SECRET
 * so existing deployments work without requiring an extra env var.
 */
export function getAdminSecret(): string {
  return (process.env.ADMIN_PASSWORD || process.env.CRON_SECRET || "").trim();
}

export function isAdminAuthorized(req: NextRequest): boolean {
  const secret = getAdminSecret();
  if (!secret) return false;

  const auth = req.headers.get("authorization") ?? "";
  if (auth === `Bearer ${secret}`) return true;

  const headerPwd = req.headers.get("x-admin-password") ?? "";
  return headerPwd === secret;
}
