import webpush from "web-push";
import { ALERT_LABEL, ALERT_RANK } from "@/lib/flood";
import type { AlertLevel, Kp2cReport, PushSubscriptionRecord } from "@/lib/types";
import type { Store } from "@/lib/store";

export function shouldSendToSubscription(
  sub: PushSubscriptionRecord,
  severity: AlertLevel
): boolean {
  return ALERT_RANK[severity] >= ALERT_RANK[sub.minLevel];
}

export async function broadcastAlert(
  store: Store,
  report: Kp2cReport,
  severity: AlertLevel,
  reasons: string[]
): Promise<{ sent: number; failed: number }> {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT ?? "mailto:admin@pantau-p2c.local";

  if (!publicKey || !privateKey) {
    return { sent: 0, failed: 0 };
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);

  const subscriptions = await store.getSubscriptions();
  const payload = JSON.stringify({
    title: `⚠️ Pantau P2C — ${ALERT_LABEL[severity]}`,
    body: reasons.join(" • ") || `Update terbaru KP2C: ${ALERT_LABEL[report.summaryLevel]}`,
    url: "/",
  });

  let sent = 0;
  let failed = 0;

  for (const sub of subscriptions) {
    if (!shouldSendToSubscription(sub, severity)) continue;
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
      if (statusCode === 404 || statusCode === 410) {
        await store.removeSubscription(sub.endpoint);
      }
    }
  }

  return { sent, failed };
}
