"use client";

import { useCallback, useEffect, useState } from "react";
import type { AlertLevel, StationId } from "@/lib/types";

export type PushNotificationState =
  | "loading"
  | "unsupported"
  | "ios-needs-install"
  | "idle"
  | "active"
  | "needs-resubscribe"
  | "denied";

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(new ArrayBuffer(rawData.length));
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function resolvePushState(params: {
  isSupported: boolean;
  isIos: boolean;
  isStandalone: boolean;
  permission: NotificationPermission | "unsupported";
  hasSubscription: boolean;
}): PushNotificationState {
  if (params.isIos && !params.isStandalone) {
    return "ios-needs-install";
  }
  if (!params.isSupported || params.permission === "unsupported") {
    return "unsupported";
  }
  if (params.permission === "denied") {
    return "denied";
  }
  if (params.permission === "granted") {
    return params.hasSubscription ? "active" : "needs-resubscribe";
  }
  return "idle";
}

export function usePushNotification(options: {
  isIos: boolean;
  isStandalone: boolean;
  minLevel: AlertLevel;
  stations: StationId[];
}) {
  const { isIos, isStandalone, minLevel, stations } = options;

  const [state, setState] = useState<PushNotificationState>("loading");
  const [busy, setBusy] = useState<boolean>(false);
  const [testBusy, setTestBusy] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const syncState = useCallback(async () => {
    if (typeof window === "undefined") return;

    const isSupported =
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;

    if (isIos && !isStandalone) {
      setState("ios-needs-install");
      return;
    }

    if (!isSupported) {
      setState("unsupported");
      return;
    }

    const permission = Notification.permission;
    let hasSubscription = false;

    if (permission === "granted") {
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        hasSubscription = sub !== null;
      } catch {
        hasSubscription = false;
      }
    }

    setState(
      resolvePushState({
        isSupported,
        isIos,
        isStandalone,
        permission,
        hasSubscription,
      })
    );
  }, [isIos, isStandalone]);

  useEffect(() => {
    void syncState();

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void syncState();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
    };
  }, [syncState]);

  const subscribe = useCallback(
    async (overridePrefs?: {
      minLevel?: AlertLevel;
      stations?: StationId[];
    }): Promise<{ ok: boolean; error?: string }> => {
      setBusy(true);
      setStatusMessage(null);
      try {
        const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
        if (!vapidKey) {
          const msg = "VAPID public key belum diset di environment server.";
          setStatusMessage(msg);
          return { ok: false, error: msg };
        }

        if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
          setState("unsupported");
          const msg = "Browser ini belum mendukung Web Push Notification.";
          setStatusMessage(msg);
          return { ok: false, error: msg };
        }

        const permission =
          Notification.permission === "granted"
            ? "granted"
            : await Notification.requestPermission();

        if (permission !== "granted") {
          await syncState();
          const msg =
            permission === "denied"
              ? "Izin notifikasi diblokir di browser."
              : "Izin notifikasi belum diberikan.";
          setStatusMessage(msg);
          return { ok: false, error: msg };
        }

        const reg = await navigator.serviceWorker.ready;
        const existingSub = await reg.pushManager.getSubscription();
        const sub =
          existingSub ??
          (await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapidKey),
          }));

        const json = sub.toJSON();
        const res = await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            endpoint: json.endpoint,
            keys: json.keys,
            minLevel: overridePrefs?.minLevel ?? minLevel,
            stations: overridePrefs?.stations ?? stations,
          }),
        });

        if (!res.ok) {
          throw new Error("Gagal menyimpan langganan notifikasi ke server.");
        }

        setState("active");
        setStatusMessage("Notifikasi aktif untuk perangkat ini.");
        return { ok: true };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Gagal mengaktifkan notifikasi.";
        setStatusMessage(msg);
        await syncState();
        return { ok: false, error: msg };
      } finally {
        setBusy(false);
      }
    },
    [minLevel, stations, syncState]
  );

  const quickResubscribe = useCallback(async () => {
    return subscribe();
  }, [subscribe]);

  const unsubscribe = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    setBusy(true);
    setStatusMessage(null);
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub?.endpoint) {
          await fetch("/api/push/unsubscribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint: sub.endpoint }),
          }).catch(() => {});
          await sub.unsubscribe().catch(() => {});
        }
      }
      await syncState();
      setStatusMessage("Notifikasi dimatikan (izin browser tetap tersimpan).");
      return { ok: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Gagal mematikan notifikasi.";
      setStatusMessage(msg);
      return { ok: false, error: msg };
    } finally {
      setBusy(false);
    }
  }, [syncState]);

  const sendTestPush = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    setTestBusy(true);
    setStatusMessage("Mengirim notifikasi tes ke perangkat ini...");
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        throw new Error("Browser ini belum mendukung Web Push Notification.");
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (!sub?.endpoint) {
        await syncState();
        throw new Error("Perangkat ini belum mengaktifkan notifikasi. Aktifkan dulu.");
      }

      const res = await fetch("/api/push/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.status === 410) {
        await sub.unsubscribe().catch(() => {});
        await syncState();
        const msg =
          data?.message ||
          "Langganan push perangkat ini sudah kedaluwarsa. Silakan aktifkan ulang.";
        setStatusMessage(msg);
        return { ok: false, message: msg };
      }

      if (!res.ok) {
        throw new Error(data?.message || data?.error || "Gagal mengirim notifikasi tes.");
      }

      const msg =
        data?.message || "Notifikasi tes terkirim! Cek banner/push notification di perangkat kamu.";
      setStatusMessage(msg);
      return { ok: true, message: msg };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Gagal mengirim notifikasi tes.";
      setStatusMessage(msg);
      return { ok: false, message: msg };
    } finally {
      setTestBusy(false);
    }
  }, [syncState]);

  return {
    state,
    busy,
    testBusy,
    statusMessage,
    setStatusMessage,
    syncState,
    subscribe,
    quickResubscribe,
    unsubscribe,
    sendTestPush,
  };
}
