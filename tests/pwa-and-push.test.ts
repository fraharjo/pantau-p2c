import { describe, it, expect } from "vitest";
import {
  detectInstallMode,
  isInAppBrowserUA,
  isIosDeviceUA,
} from "@/hooks/usePWAInstall";
import { resolvePushState } from "@/hooks/usePushNotification";
import {
  PUSH_BROADCAST_BATCH_SIZE,
  getElevatedStations,
  shouldSendToSubscription,
} from "@/lib/pushBroadcast";
import type { Kp2cReport, PushSubscriptionRecord } from "@/lib/types";

describe("usePWAInstall detection helpers", () => {
  it("detects in-app browsers (WhatsApp, Instagram, FB, LINE)", () => {
    expect(isInAppBrowserUA("Mozilla/5.0 Instagram 300.0")).toBe(true);
    expect(isInAppBrowserUA("WhatsApp/2.23 Android")).toBe(true);
    expect(isInAppBrowserUA("FBAN/FBIOS;FBAV/400.0")).toBe(true);
    expect(isInAppBrowserUA("Mozilla/5.0 Chrome/125.0.0.0 Mobile Safari/537.36")).toBe(false);
  });

  it("detects iOS devices including iPadOS", () => {
    expect(isIosDeviceUA("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)")).toBe(true);
    expect(isIosDeviceUA("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBe(true);
    expect(isIosDeviceUA("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0)).toBe(false);
  });

  it("resolves all 4 PWA install modes accurately", () => {
    expect(
      detectInstallMode({
        userAgent: "Chrome",
        isStandalone: true,
        hasPromptEvent: true,
      })
    ).toBe("installed");

    expect(
      detectInstallMode({
        userAgent: "WhatsApp/2.24",
        isStandalone: false,
        hasPromptEvent: false,
      })
    ).toBe("in-app-browser");

    expect(
      detectInstallMode({
        userAgent: "iPhone OS 17_4 Safari",
        isStandalone: false,
        hasPromptEvent: false,
      })
    ).toBe("ios-safari");

    expect(
      detectInstallMode({
        userAgent: "Mozilla/5.0 Linux Android Chrome/125.0",
        isStandalone: false,
        hasPromptEvent: true,
      })
    ).toBe("prompt-ready");

    expect(
      detectInstallMode({
        userAgent: "Mozilla/5.0 Linux Android Chrome/125.0",
        isStandalone: false,
        hasPromptEvent: false,
      })
    ).toBe("unavailable");
  });
});

describe("usePushNotification state resolver", () => {
  it("resolves all push notification states cleanly", () => {
    expect(
      resolvePushState({
        isSupported: true,
        isIos: true,
        isStandalone: false,
        permission: "default",
        hasSubscription: false,
      })
    ).toBe("ios-needs-install");

    expect(
      resolvePushState({
        isSupported: false,
        isIos: false,
        isStandalone: false,
        permission: "unsupported",
        hasSubscription: false,
      })
    ).toBe("unsupported");

    expect(
      resolvePushState({
        isSupported: true,
        isIos: false,
        isStandalone: false,
        permission: "denied",
        hasSubscription: false,
      })
    ).toBe("denied");

    expect(
      resolvePushState({
        isSupported: true,
        isIos: false,
        isStandalone: false,
        permission: "granted",
        hasSubscription: true,
      })
    ).toBe("active");

    expect(
      resolvePushState({
        isSupported: true,
        isIos: false,
        isStandalone: false,
        permission: "granted",
        hasSubscription: false,
      })
    ).toBe("needs-resubscribe");

    expect(
      resolvePushState({
        isSupported: true,
        isIos: false,
        isStandalone: false,
        permission: "default",
        hasSubscription: false,
      })
    ).toBe("idle");
  });
});

describe("pushBroadcast batch & station filtering", () => {
  it("uses batch size 50 as specified in PRD", () => {
    expect(PUSH_BROADCAST_BATCH_SIZE).toBe(50);
  });

  it("filters subscriptions by elevated stations and minLevel", () => {
    const report: Kp2cReport = {
      tweetId: "1",
      tweetUrl: "https://x.com/kp2c_info/status/1",
      postedAt: "2026-12-26T01:00:00Z",
      rawText: "Info KP2C",
      summaryLevel: "SIAGA_2",
      readings: [
        { stationId: "cileungsi", normalLimitCm: 100, observedTime: "08.00", tmaCm: 50, weather: "cerah" },
        { stationId: "cikeas", normalLimitCm: 200, observedTime: "08.00", tmaCm: 290, weather: "hujan" },
        { stationId: "p2c", normalLimitCm: 350, observedTime: "08.00", tmaCm: 180, weather: "cerah" },
      ],
    };

    const elevated = getElevatedStations(report, "SIAGA_3");
    expect(elevated).toEqual(["cikeas"]);

    const subCikeas: PushSubscriptionRecord = {
      endpoint: "https://fcm.googleapis.com/fcm/send/abc",
      p256dhKey: "k",
      authKey: "a",
      minLevel: "SIAGA_3",
      stations: ["cikeas"],
    };
    const subBekasiOnly: PushSubscriptionRecord = {
      ...subCikeas,
      stations: ["bekasi"],
    };

    expect(shouldSendToSubscription(subCikeas, "SIAGA_2", elevated)).toBe(true);
    expect(shouldSendToSubscription(subBekasiOnly, "SIAGA_2", elevated)).toBe(false);
  });
});
