"use client";

import { useCallback, useEffect, useState } from "react";

export type PWAInstallMode =
  | "installed"
  | "prompt-ready"
  | "ios-safari"
  | "in-app-browser"
  | "unavailable";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

const IN_APP_UA_RE = /FBAN|FBAV|Instagram|Line|MicroMessenger|WhatsApp/i;
const IOS_UA_RE = /iPad|iPhone|iPod/i;

export function isInAppBrowserUA(ua: string): boolean {
  return IN_APP_UA_RE.test(ua);
}

export function isIosDeviceUA(ua: string, maxTouchPoints = 0): boolean {
  if (IOS_UA_RE.test(ua)) return true;
  // iPadOS 13+ reports Macintosh in UA with touch points
  return /Macintosh/i.test(ua) && maxTouchPoints > 1;
}

export function detectInstallMode(params: {
  userAgent: string;
  maxTouchPoints?: number;
  isStandalone: boolean;
  hasPromptEvent: boolean;
}): PWAInstallMode {
  if (params.isStandalone) return "installed";
  if (isInAppBrowserUA(params.userAgent)) return "in-app-browser";
  if (isIosDeviceUA(params.userAgent, params.maxTouchPoints ?? 0)) return "ios-safari";
  if (params.hasPromptEvent) return "prompt-ready";
  return "unavailable";
}

function checkIsStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const displayModeStandalone =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches;
  const iosStandalone =
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return displayModeStandalone || iosStandalone;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(false);
  const [userAgent, setUserAgent] = useState<string>("");
  const [maxTouchPoints, setMaxTouchPoints] = useState<number>(0);
  const [cardDismissed, setCardDismissed] = useState<boolean>(false);
  const [installing, setInstalling] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const syncEnvironment = () => {
      setIsStandalone(checkIsStandalone());
      setUserAgent(window.navigator.userAgent || "");
      setMaxTouchPoints(window.navigator.maxTouchPoints || 0);
    };

    syncEnvironment();

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
    };

    const mql =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(display-mode: standalone)")
        : null;

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    mql?.addEventListener?.("change", syncEnvironment);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
      mql?.removeEventListener?.("change", syncEnvironment);
    };
  }, []);

  const mode = detectInstallMode({
    userAgent,
    maxTouchPoints,
    isStandalone,
    hasPromptEvent: deferredPrompt !== null,
  });

  const promptInstall = useCallback(async (): Promise<
    "accepted" | "dismissed" | "unavailable"
  > => {
    if (!deferredPrompt) return "unavailable";
    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      if (choice.outcome === "accepted") {
        setIsStandalone(true);
      }
      return choice.outcome;
    } catch {
      return "unavailable";
    } finally {
      setInstalling(false);
    }
  }, [deferredPrompt]);

  const dismissCard = useCallback(() => {
    setCardDismissed(true);
  }, []);

  const isIos = isIosDeviceUA(userAgent, maxTouchPoints);
  const showHeaderPill = mode === "prompt-ready" || mode === "ios-safari";

  return {
    mode,
    isStandalone,
    isIos,
    canInstallPrompt: deferredPrompt !== null,
    showHeaderPill,
    cardDismissed,
    installing,
    promptInstall,
    dismissCard,
  };
}
