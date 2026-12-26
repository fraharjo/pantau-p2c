import { NextRequest, NextResponse } from "next/server";
import webpush from "web-push";
import { isValidWebPushEndpoint } from "@/lib/push";
import { getStore } from "@/lib/store";
import { checkIpRateLimit } from "@/lib/submission-guard";

export async function POST(req: NextRequest) {
  const rl = checkIpRateLimit(req, "push_test", 5, 60);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Terlalu banyak tes notifikasi. Coba lagi sebentar.", sent: 0, failed: 0 },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT ?? "mailto:admin@pantau-p2c.local";

  if (!publicKey || !privateKey) {
    return NextResponse.json(
      { error: "NEXT_PUBLIC_VAPID_PUBLIC_KEY atau VAPID_PRIVATE_KEY belum diset di Vercel." },
      { status: 500 }
    );
  }

  let targetEndpoint: string | null = null;
  try {
    const body = (await req.json()) as { endpoint?: string };
    if (typeof body?.endpoint === "string" && body.endpoint.trim()) {
      targetEndpoint = body.endpoint.trim();
    }
  } catch {
    targetEndpoint = null;
  }

  if (!targetEndpoint || !isValidWebPushEndpoint(targetEndpoint)) {
    return NextResponse.json(
      {
        error: "Endpoint perangkat tidak valid.",
        sent: 0,
        failed: 0,
      },
      { status: 400 }
    );
  }

  const store = getStore();
  const allSubs = await store.getSubscriptions();
  const subs = allSubs.filter((s) => s.endpoint === targetEndpoint);

  if (subs.length === 0) {
    return NextResponse.json(
      {
        error: "Perangkat ini belum tersimpan di database. Klik 'Aktifkan Notifikasi' dulu.",
        sent: 0,
        failed: 0,
      },
      { status: 400 }
    );
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);

  const payload = JSON.stringify({
    title: "Tes Notifikasi — Siaga P2C",
    body: "Berhasil! HP kamu sudah siap menerima peringatan Siaga banjir dari KP2C.",
    url: "/",
    tag: "siaga-p2c-test",
  });

  let sent = 0;
  let failed = 0;
  let expired = false;
  const errors: string[] = [];

  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dhKey,
            auth: sub.authKey,
          },
        },
        payload
      );
      sent += 1;
    } catch (err: unknown) {
      failed += 1;
      const statusCode = (err as { statusCode?: number })?.statusCode;
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${statusCode ?? "ERR"}: ${msg}`);
      if (statusCode === 404 || statusCode === 410) {
        expired = true;
        await store.removeSubscription(sub.endpoint);
      }
    }
  }

  if (expired && sent === 0) {
    return NextResponse.json(
      {
        status: "expired",
        error: "Langganan push perangkat ini sudah kedaluwarsa (410/404) dan telah dihapus.",
        message: "Langganan push perangkat ini sudah kedaluwarsa. Silakan aktifkan ulang.",
        sent,
        failed,
        errors,
      },
      { status: 410 }
    );
  }

  return NextResponse.json({
    status: "ok",
    sent,
    failed,
    errors,
  });
}
