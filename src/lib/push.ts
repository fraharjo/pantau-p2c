import {
  broadcastFloodAlert,
  isValidWebPushEndpoint,
  shouldSendToSubscription,
} from "@/lib/pushBroadcast";
import type { Store } from "@/lib/store";
import type { AlertLevel, Kp2cReport } from "@/lib/types";

export { isValidWebPushEndpoint, shouldSendToSubscription };

export async function broadcastAlert(
  store: Store,
  report: Kp2cReport,
  severity: AlertLevel,
  reasons: string[]
): Promise<{ sent: number; failed: number }> {
  const { sent, failed } = await broadcastFloodAlert(store, report, severity, reasons);
  return { sent, failed };
}
