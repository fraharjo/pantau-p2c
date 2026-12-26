import {
  ALERT_LABEL,
  ALERT_RANK,
  STATION_META,
  classifyP2CLevel,
  parseStationLevelsFromRawText,
} from "@/lib/flood";
import { getConfiguredWebPush } from "@/lib/webpush";
import type { Store } from "@/lib/store";
import type { AlertLevel, Kp2cReport, PushSubscriptionRecord, StationId } from "@/lib/types";

export const PUSH_BROADCAST_BATCH_SIZE = 50;

const ALLOWED_PUSH_HOST_SUFFIXES = [
  ".googleapis.com",
  ".push.services.mozilla.com",
  ".push.apple.com",
  ".notify.windows.com",
  ".opera.com",
];

const ALLOWED_PUSH_EXACT_HOSTS = new Set([
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.services.mozilla.com",
  "web.push.apple.com",
  "notify.windows.com",
]);

/**
 * Validates that a Web Push subscription endpoint is HTTPS and points to a known
 * public Web Push service (blocks SSRF against localhost, metadata, and internal IPs).
 */
export function isValidWebPushEndpoint(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== "https:") return false;
    if (u.username || u.password) return false;
    if (u.port && u.port !== "443") return false;

    const host = u.hostname.toLowerCase();
    if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
      return false;
    }
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) {
      return false;
    }

    if (ALLOWED_PUSH_EXACT_HOSTS.has(host)) return true;
    return ALLOWED_PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
  } catch {
    return false;
  }
}

export function getElevatedStations(
  report: Kp2cReport,
  minSeverity: AlertLevel = "SIAGA_3"
): StationId[] {
  const latestByStation = new Map<StationId, number>();
  for (const reading of report.readings) {
    latestByStation.set(reading.stationId, reading.tmaCm);
  }
  const explicitLevels = parseStationLevelsFromRawText(report.rawText);
  const elevated: StationId[] = [];
  for (const [stationId, tmaCm] of latestByStation.entries()) {
    const level =
      stationId === "p2c" ? classifyP2CLevel(tmaCm) : explicitLevels[stationId];
    const overNormal = tmaCm > STATION_META[stationId].normalLimitCm;
    if (ALERT_RANK[level] >= ALERT_RANK[minSeverity] || overNormal) {
      elevated.push(stationId);
    }
  }
  return elevated;
}

export function shouldSendToSubscription(
  sub: PushSubscriptionRecord,
  severity: AlertLevel,
  elevatedStations?: StationId[]
): boolean {
  if (ALERT_RANK[severity] < ALERT_RANK[sub.minLevel]) {
    return false;
  }
  if (
    elevatedStations &&
    elevatedStations.length > 0 &&
    Array.isArray(sub.stations) &&
    sub.stations.length > 0
  ) {
    return elevatedStations.some((st) => sub.stations.includes(st));
  }
  return true;
}

export async function broadcastFloodAlert(
  store: Store,
  report: Kp2cReport,
  severity: AlertLevel,
  reasons: string[]
): Promise<{ sent: number; failed: number; cleaned: number }> {
  const client = getConfiguredWebPush();
  if (!client) {
    return { sent: 0, failed: 0, cleaned: 0 };
  }

  const subscriptions = await store.getSubscriptions();
  const elevatedStations = getElevatedStations(report, "SIAGA_3");
  const primaryStation = elevatedStations[0] ?? "p2c";

  const payload = JSON.stringify({
    title: `⚠️ Siaga P2C — ${ALERT_LABEL[severity]}`,
    body: reasons.join(" • ") || `Update terbaru KP2C: ${ALERT_LABEL[report.summaryLevel]}`,
    url: "/",
    tag: `alert-${primaryStation}`,
  });

  const targets = subscriptions.filter(
    (sub) =>
      shouldSendToSubscription(sub, severity, elevatedStations) &&
      isValidWebPushEndpoint(sub.endpoint)
  );

  let sent = 0;
  let failed = 0;
  let cleaned = 0;

  for (let i = 0; i < targets.length; i += PUSH_BROADCAST_BATCH_SIZE) {
    const batch = targets.slice(i, i + PUSH_BROADCAST_BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map((sub) =>
        client.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dhKey,
              auth: sub.authKey,
            },
          },
          payload
        )
      )
    );

    for (let j = 0; j < results.length; j++) {
      const r = results[j];
      if (r.status === "fulfilled") {
        sent += 1;
      } else {
        failed += 1;
        const statusCode = (r.reason as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await store.removeSubscription(batch[j].endpoint);
          cleaned += 1;
        }
      }
    }
  }

  return { sent, failed, cleaned };
}
