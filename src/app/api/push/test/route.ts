import { NextRequest, NextResponse } from "next/server";
import webpush from "web-push";
import { getStore } from "@/lib/store";

export async function POST(req: NextRequest) {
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

  if (!targetEndpoint) {
    return NextResponse.json(
      {
        error: "Endpoint perangkat wajib dikirim agar notif tes hanya masuk ke 1 perangkat.",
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
        totalSubscriptions: allSubs.length,
        sent: 0,
        failed: 0,
      },
      { status: 400 }
    );
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);

  const payload = JSON.stringify({
    title: "Tes Notifikasi — Pantau P2C",
    body: "Berhasil! HP kamu sudah siap menerima peringatan Siaga banjir dari KP2C.",
    url: "/",
  });

  let sent = 0;
  let failed = 0;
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
        await store.removeSubscription(sub.endpoint);
      }
    }
  }

  return NextResponse.json({
    status: "ok",
    totalSubscriptions: allSubs.length,
    sent,
    failed,
    errors,
  });
}
