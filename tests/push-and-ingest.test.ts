import { describe, it, expect } from "vitest";
import { shouldSendToSubscription, broadcastAlert } from "@/lib/push";
import { createMemoryStore } from "@/lib/store";
import type { Kp2cReport, PushSubscriptionRecord } from "@/lib/types";

const sub = (minLevel: PushSubscriptionRecord["minLevel"]): PushSubscriptionRecord => ({
  endpoint: "https://push.example/x",
  p256dhKey: "k",
  authKey: "a",
  minLevel,
  stations: ["p2c"],
});

const dummyReport: Kp2cReport = {
  tweetId: "1",
  tweetUrl: "https://x.com/kp2c_info/status/1",
  postedAt: "2026-12-21T14:00:00Z",
  rawText: "Info KP2C",
  summaryLevel: "SIAGA_2",
  readings: [
    { stationId: "cileungsi", normalLimitCm: 100, observedTime: "21.00", tmaCm: 250, weather: "hujan" },
    { stationId: "cikeas", normalLimitCm: 200, observedTime: "21.00", tmaCm: 290, weather: "hujan" },
    { stationId: "p2c", normalLimitCm: 350, observedTime: "21.00", tmaCm: 480, weather: "hujan" },
    { stationId: "bekasi", normalLimitCm: 250, observedTime: "21.00", tmaCm: 300, weather: "hujan" },
  ],
};

describe("shouldSendToSubscription", () => {
  it("respects minLevel ordering NORMAL < SIAGA_3 < SIAGA_2 < SIAGA_1", () => {
    expect(shouldSendToSubscription(sub("NORMAL"), "NORMAL")).toBe(true);
    expect(shouldSendToSubscription(sub("SIAGA_3"), "NORMAL")).toBe(false);
    expect(shouldSendToSubscription(sub("SIAGA_3"), "SIAGA_3")).toBe(true);
    expect(shouldSendToSubscription(sub("SIAGA_2"), "SIAGA_3")).toBe(false);
    expect(shouldSendToSubscription(sub("SIAGA_2"), "SIAGA_2")).toBe(true);
    expect(shouldSendToSubscription(sub("SIAGA_1"), "SIAGA_2")).toBe(false);
    expect(shouldSendToSubscription(sub("SIAGA_1"), "SIAGA_1")).toBe(true);
  });
});

describe("broadcastAlert", () => {
  it("skips cleanly when VAPID env vars are not configured", async () => {
    const store = createMemoryStore();
    await store.saveSubscription(sub("SIAGA_3"));
    const result = await broadcastAlert(store, dummyReport, "SIAGA_2", ["P2C naik ke Siaga 2"]);
    expect(result).toEqual({ sent: 0, failed: 0 });
  });
});
