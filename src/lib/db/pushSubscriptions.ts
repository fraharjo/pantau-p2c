import { getStore, type Store } from "@/lib/store";
import type { PushSubscriptionRecord } from "@/lib/types";

export async function savePushSubscription(
  record: PushSubscriptionRecord,
  store: Store = getStore()
): Promise<void> {
  await store.saveSubscription(record);
}

export async function deletePushSubscription(
  endpoint: string,
  store: Store = getStore()
): Promise<void> {
  await store.removeSubscription(endpoint);
}

export async function listPushSubscriptions(
  store: Store = getStore()
): Promise<PushSubscriptionRecord[]> {
  return store.getSubscriptions();
}

export async function findPushSubscriptionByEndpoint(
  endpoint: string,
  store: Store = getStore()
): Promise<PushSubscriptionRecord | null> {
  const subs = await store.getSubscriptions();
  return subs.find((s) => s.endpoint === endpoint) ?? null;
}
