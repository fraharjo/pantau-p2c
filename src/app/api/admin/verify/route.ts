import { NextRequest, NextResponse } from "next/server";
import { getAdminSecret, isAdminAuthorized } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!getAdminSecret()) {
    return NextResponse.json(
      { error: "ADMIN_PASSWORD atau CRON_SECRET belum dikonfigurasi di server." },
      { status: 500 }
    );
  }
  if (!isAdminAuthorized(req)) {
    return NextResponse.json({ error: "Password admin salah." }, { status: 401 });
  }
  return NextResponse.json({ status: "ok" });
}
