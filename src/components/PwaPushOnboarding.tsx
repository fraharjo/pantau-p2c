"use client";

import { useState } from "react";
import type { PWAInstallMode } from "@/hooks/usePWAInstall";
import type { PushNotificationState } from "@/hooks/usePushNotification";
import type { AlertLevel, StationId } from "@/lib/types";

const STATION_CHECKBOX_LIST: { id: StationId; label: string }[] = [
  { id: "cileungsi", label: "Hulu Cileungsi" },
  { id: "cikeas", label: "Hulu Cikeas" },
  { id: "p2c", label: "P2C" },
  { id: "bekasi", label: "Bendung Bekasi" },
];

const THRESHOLD_OPTIONS: { value: AlertLevel; label: string; shortLabel: string }[] = [
  { value: "SIAGA_3", label: "Siaga 3+", shortLabel: "Siaga 3+" },
  { value: "SIAGA_2", label: "Siaga 2+", shortLabel: "Siaga 2+" },
  { value: "SIAGA_1", label: "Siaga 1 saja", shortLabel: "Siaga 1 saja" },
];

function formatThresholdLabel(level: AlertLevel): string {
  return THRESHOLD_OPTIONS.find((t) => t.value === level)?.shortLabel ?? "Siaga 3+";
}

function formatStationsSummary(stations: StationId[]): string {
  if (stations.length === 0 || stations.length === 4) {
    return "Hulu Cileungsi, Hulu Cikeas, P2C, Bendung Bekasi";
  }
  return stations
    .map((id) => STATION_CHECKBOX_LIST.find((s) => s.id === id)?.label ?? id)
    .join(", ");
}

export function HeaderInstallPill({
  visible,
  onClick,
}: {
  visible: boolean;
  onClick: () => void;
}) {
  if (!visible) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded-full glass-pill hover:bg-white/95 active:scale-95 transition px-3 py-1.5 text-[11px] font-bold text-[#171A21] whitespace-nowrap shrink-0"
    >
      <svg
        width="13"
        height="13"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" y1="15" x2="12" y2="3" />
      </svg>
      <span>Pasang App</span>
    </button>
  );
}

export function PwaInstallCard({
  mode,
  cardDismissed,
  installing,
  hideInstalledBadge = false,
  showDismiss = true,
  onInstallClick,
  onDismiss,
  onShowIosGuide,
}: {
  mode: PWAInstallMode;
  cardDismissed: boolean;
  installing: boolean;
  hideInstalledBadge?: boolean;
  showDismiss?: boolean;
  onInstallClick: () => void;
  onDismiss: () => void;
  onShowIosGuide: () => void;
}) {
  const [copied, setCopied] = useState(false);

  if (mode === "installed") {
    if (hideInstalledBadge) return null;
    return (
      <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-5 h-5 rounded-full bg-[#168055] text-white flex items-center justify-center text-[11px] font-extrabold shrink-0">
            ✓
          </span>
          <span className="text-[12px] font-bold text-[#168055] truncate">
            Aplikasi Terpasang (Mode Standalone)
          </span>
        </div>
        <span className="text-[10.5px] font-mono text-[#168055]/80 shrink-0">PWA</span>
      </div>
    );
  }

  if (mode === "in-app-browser") {
    const handleCopyLink = async () => {
      try {
        await navigator.clipboard.writeText(window.location.href);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      } catch {
        // Fallback ignore
      }
    };

    return (
      <div className="rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] p-4 space-y-3">
        <div className="flex items-start gap-3">
          <div
            className="w-9 h-9 rounded-xl bg-white border border-[#FDE68A] text-[#B45309] flex items-center justify-center shrink-0 font-extrabold text-lg leading-none"
            title="Menu titik tiga"
          >
            ⋮
          </div>
          <div className="space-y-1 min-w-0">
            <h3 className="text-[13.5px] font-extrabold text-[#92400E] leading-snug">
              Buka di Chrome / Safari
            </h3>
            <p className="text-[11.5px] text-[#78350F] leading-relaxed">
              Kamu membuka dari browser WhatsApp/IG. Ketuk menu{" "}
              <strong>(⋮)</strong> di kanan atas lalu pilih{" "}
              <strong>Buka di Chrome / Safari</strong> untuk memasang aplikasi &amp;
              menyalakan notifikasi peringatan dini.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleCopyLink}
          className="w-full rounded-xl bg-white hover:bg-[#FEF3C7] border border-[#FCD34D] active:scale-[0.99] transition py-2.5 px-4 text-[12.5px] font-bold text-[#92400E]"
        >
          {copied ? "Tersalin ✓" : "Salin Link"}
        </button>
      </div>
    );
  }

  if (mode === "ios-safari") {
    return (
      <div className="glass-card rounded-[26px] p-4 sm:p-5 space-y-3">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-brand-dark flex items-center justify-center shrink-0 shadow-sm text-white">
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="white"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M2 7c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
              <path d="M2 12c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
              <path d="M2 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
            </svg>
          </div>
          <div className="space-y-1 min-w-0">
            <h3 className="text-[14px] font-extrabold text-[#181D1B] leading-snug">
              Pasang di Layar Utama iPhone
            </h3>
            <p className="text-[11.5px] text-[#5F6B66] leading-relaxed">
              Khusus iPhone, aplikasi perlu dipasang ke Layar Utama dulu agar notifikasi
              peringatan dini bisa aktif.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onShowIosGuide}
          className="w-full rounded-full bg-brand-primary hover:bg-brand-dark active:scale-[0.98] transition py-2.5 px-4 text-[12.5px] font-bold text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] cursor-pointer"
        >
          Lihat Cara Pasang (3 Langkah)
        </button>
      </div>
    );
  }

  if (mode === "prompt-ready" && !cardDismissed) {
    return (
      <div className="glass-card rounded-[26px] p-4 sm:p-5 space-y-3">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-brand-dark flex items-center justify-center shrink-0 shadow-sm text-white">
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="white"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M2 7c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
              <path d="M2 12c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
              <path d="M2 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
            </svg>
          </div>
          <div className="space-y-1 min-w-0">
            <h3 className="text-[14px] font-extrabold text-[#181D1B] leading-snug">
              Pasang Siaga P2C di Layar Utama
            </h3>
            <p className="text-[11.5px] text-[#5F6B66] leading-relaxed">
              Tanpa Play Store • Ukuran super ringan • Akses 1-tap saat darurat
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={installing}
            onClick={onInstallClick}
            className="flex-1 rounded-full bg-brand-primary hover:bg-brand-dark active:scale-[0.98] transition py-2.5 px-4 text-[12.5px] font-bold text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] cursor-pointer disabled:opacity-60"
          >
            {installing ? "Memasang..." : "Pasang Sekarang"}
          </button>
          {showDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-full glass-pill hover:bg-white/95 px-4 py-2.5 text-[12.5px] font-bold text-[#535E72] transition cursor-pointer"
            >
              Nanti
            </button>
          )}
        </div>
      </div>
    );
  }

  return null;
}

export function PushAlarmCard({
  installMode,
  pushState,
  minLevel,
  stations,
  isElevated,
  busy,
  testBusy,
  statusMessage,
  hideWhenActive = false,
  onOpenSoftPrompt,
  onQuickResubscribe,
  onUnsubscribe,
  onSendTestPush,
  onShowIosGuide,
}: {
  installMode: PWAInstallMode;
  pushState: PushNotificationState;
  minLevel: AlertLevel;
  stations: StationId[];
  isElevated: boolean;
  busy: boolean;
  testBusy: boolean;
  statusMessage: string | null;
  hideWhenActive?: boolean;
  onOpenSoftPrompt: () => void;
  onQuickResubscribe: () => void;
  onUnsubscribe: () => void;
  onSendTestPush: () => void;
  onShowIosGuide: () => void;
}) {
  if (hideWhenActive && (pushState === "active" || pushState === "loading")) {
    return null;
  }

  if (installMode === "in-app-browser") {
    if (hideWhenActive) return null;
    return (
      <div className="rounded-2xl bg-[#F8FAF9] border border-[#E5E7EB] p-3.5 space-y-1">
        <p className="text-[13px] font-extrabold text-[#5F6B66]">
          Notifikasi Peringatan Dini (Menunggu Browser Penuh)
        </p>
        <p className="text-[11px] text-[#5F6B66]">
          Notifikasi otomatis hanya bisa diaktifkan lewat Chrome atau Safari.
        </p>
      </div>
    );
  }

  if (pushState === "ios-needs-install" || installMode === "ios-safari") {
    if (hideWhenActive) return null;
    return (
      <div className="rounded-2xl bg-[#F8FAF9] border border-[#E5E7EB] p-3.5 flex items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <p className="text-[13px] font-extrabold text-[#181D1B]">
            Notifikasi Peringatan Dini
          </p>
          <p className="text-[11px] text-[#5F6B66]">
            Tersedia setelah dipasang ke Layar Utama iPhone.
          </p>
        </div>
        <button
          type="button"
          onClick={onShowIosGuide}
          className="shrink-0 rounded-xl bg-white border border-gray-200 px-3 py-1.5 text-[11.5px] font-bold text-[#171A21]"
        >
          Cara Pasang
        </button>
      </div>
    );
  }

  if (pushState === "unsupported") {
    if (hideWhenActive) return null;
    return (
      <div className="rounded-2xl bg-[#F8FAF9] border border-[#E5E7EB] p-3.5 space-y-1">
        <p className="text-[13px] font-extrabold text-[#5F6B66]">
          Notifikasi Peringatan Dini
        </p>
        <p className="text-[11px] text-[#5F6B66]">
          Browser ini belum mendukung Web Push Notification.
        </p>
      </div>
    );
  }

  if (pushState === "active") {
    return (
      <div className="glass-card rounded-[26px] p-4 sm:p-5 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] px-2.5 py-0.5 text-[11px] font-extrabold text-[#168055]">
                ● Notifikasi Aktif
              </span>
              <span className="text-[11px] font-bold text-[#181D1B]">
                {formatThresholdLabel(minLevel)}
              </span>
            </div>
            <p className="text-[11px] text-[#5F6B66] pt-0.5">
              Pos: {formatStationsSummary(stations)}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={testBusy || busy}
            onClick={onSendTestPush}
            className="rounded-full glass-pill hover:bg-white/95 active:scale-[0.98] transition py-2 px-3 text-[12px] font-bold text-[#171A21] cursor-pointer disabled:opacity-50"
          >
            {testBusy ? "Mengirim..." : "Kirim Notif Tes"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onUnsubscribe}
            className="rounded-full glass-pill hover:bg-[#FDE2E4]/90 active:scale-[0.98] transition py-2 px-3 text-[12px] font-bold text-[#535E72] hover:text-[#BE123C] cursor-pointer disabled:opacity-50"
          >
            Matikan Notifikasi
          </button>
        </div>
        {statusMessage && (
          <p className="text-[11px] font-medium text-[#171A21] bg-[#EEF6F4] border border-[#CDE3DE] rounded-xl px-3 py-2">
            {statusMessage}
          </p>
        )}
        <p className="text-[10.5px] text-[#5F6B66] leading-snug bg-[#F8FAF9] rounded-xl p-2.5 border border-gray-100">
          Notif tes tidak muncul? Pastikan notifikasi Chrome tidak dimatikan di{" "}
          <strong>Pengaturan HP Android</strong>.
        </p>
      </div>
    );
  }

  if (pushState === "needs-resubscribe") {
    return (
      <div className="glass-card rounded-[26px] p-4 sm:p-5 space-y-3">
        <div className="space-y-1">
          <p className="text-[13.5px] font-extrabold text-[#181D1B]">
            Notifikasi Peringatan Dini Nonaktif
          </p>
          <p className="text-[11.5px] text-[#4A5651] leading-relaxed">
            Izin browser masih tersimpan (habis clear data / dimatikan manual).
            Aktifkan kembali dalam 1 ketukan tanpa popup izin.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onQuickResubscribe}
          className="w-full rounded-full bg-brand-primary hover:bg-brand-dark active:scale-[0.98] transition py-2.5 px-4 text-[12.5px] font-bold text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] cursor-pointer disabled:opacity-60"
        >
          {busy ? "Mengaktifkan..." : "Aktifkan Ulang (1-Tap)"}
        </button>
      </div>
    );
  }

  if (pushState === "denied") {
    return (
      <div className="rounded-2xl bg-[#FEF2F2] border border-[#FECACA] p-4 space-y-2.5">
        <div className="flex items-start gap-2.5">
          <span className="w-6 h-6 rounded-full bg-[#C81E1E] text-white text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5">
            !
          </span>
          <div className="space-y-1 min-w-0">
            <h3 className="text-[13.5px] font-extrabold text-[#991B1B]">
              Notifikasi Diblokir di Browser
            </h3>
            <p className="text-[11.5px] text-[#7F1D1D] leading-relaxed">
              Ketuk ikon <strong>setelan / gembok</strong> di sebelah kiri URL Chrome
              → pilih <strong>Izin</strong> → <strong>Aktifkan Notifikasi</strong>.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Idle / Loading state
  const highIntentBg = isElevated
    ? "glass-peach-tile border-white/90"
    : "glass-card border-white/90";
  const titleText = isElevated
    ? "TMA sedang naik. Aktifkan Notifikasi Peringatan Dini?"
    : "Aktifkan Notifikasi Peringatan Dini";

  return (
    <div className={`rounded-2xl ${highIntentBg} border p-4 space-y-3`}>
      <div className="space-y-1">
        <h3 className="text-[14px] font-extrabold text-[#181D1B] leading-snug">
          {titleText}
        </h3>
        <p className="text-[11.5px] text-[#5F6B66]">
          Bukan spam • Bebas pilih batas Siaga 3/2/1
        </p>
      </div>
      <button
        type="button"
        disabled={busy || pushState === "loading"}
        onClick={onOpenSoftPrompt}
        className="w-full rounded-full bg-brand-primary hover:bg-brand-dark active:scale-[0.98] transition py-2.5 px-4 text-[12.5px] font-bold text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] cursor-pointer disabled:opacity-60"
      >
        Aktifkan Notifikasi
      </button>
    </div>
  );
}

export function SoftPromptSheet({
  open,
  minLevel,
  stations,
  busy,
  onChangeMinLevel,
  onToggleStation,
  onConfirm,
  onClose,
}: {
  open: boolean;
  minLevel: AlertLevel;
  stations: StationId[];
  busy: boolean;
  onChangeMinLevel: (level: AlertLevel) => void;
  onToggleStation: (id: StationId) => void;
  onConfirm: () => void;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#15171C]/35 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md glass-sheet rounded-t-[32px] sm:rounded-[28px] p-5 pb-safe-sheet sm:pb-6 shadow-2xl space-y-4">
        <div className="w-10 h-1 rounded-full bg-gray-300 mx-auto sm:hidden" />
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-[16px] font-extrabold text-[#181D1B]">
              Aktifkan Notifikasi Peringatan Dini
            </h3>
            <p className="text-[12px] text-[#5F6B66] leading-snug">
              Dapatkan peringatan otomatis saat TMA sungai naik melewati batas.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="w-8 h-8 rounded-full bg-[#F4F6F5] text-[#5F6B66] hover:bg-gray-200 flex items-center justify-center text-sm font-bold shrink-0"
          >
            ✕
          </button>
        </div>

        <div className="space-y-2">
          <p className="text-[11.5px] font-bold text-[#181D1B]">
            Batas Siaga Minimum
          </p>
          <div className="grid grid-cols-3 gap-2">
            {THRESHOLD_OPTIONS.map((opt) => {
              const active = minLevel === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeMinLevel(opt.value)}
                  className={`rounded-full border py-2 px-2 text-[11.5px] text-center transition ${
                    active
                      ? "font-bold bg-brand-primary border-brand-primary text-white shadow-sm"
                      : "font-semibold bg-[#F8FAF9] border-gray-200 text-[#4A5651]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-[11.5px] font-bold text-[#181D1B]">
            Pos Pantau Dipantau
          </p>
          <div className="grid grid-cols-2 gap-2">
            {STATION_CHECKBOX_LIST.map((st) => {
              const checked = stations.includes(st.id);
              return (
                <label
                  key={st.id}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-[12px] font-semibold cursor-pointer transition ${
                    checked
                      ? "bg-[#EEF6F4] border-[#CBE0DC] text-[#181D1B]"
                      : "bg-[#F8FAF9] border-gray-200 text-[#5F6B66]"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleStation(st.id)}
                    className="accent-brand-primary w-4 h-4 rounded"
                  />
                  <span className="truncate">{st.label}</span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="flex-1 rounded-full bg-brand-primary hover:bg-brand-dark active:scale-[0.98] transition py-3 px-4 text-[13px] font-bold text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] cursor-pointer disabled:opacity-60"
          >
            {busy ? "Memproses..." : "Izinkan Notifikasi"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full glass-pill hover:bg-white/95 px-4 py-3 text-[12.5px] font-bold text-[#535E72] cursor-pointer"
          >
            Nanti
          </button>
        </div>
      </div>
    </div>
  );
}

export function IosInstallGuideSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#15171C]/35 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md glass-sheet rounded-t-[32px] sm:rounded-[28px] p-5 pb-safe-sheet sm:pb-6 shadow-2xl space-y-4">
        <div className="w-10 h-1 rounded-full bg-gray-300 mx-auto sm:hidden" />
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-[16px] font-extrabold text-[#181D1B]">
              Pasang di Layar Utama iPhone
            </h3>
            <p className="text-[12px] text-[#5F6B66]">
              3 langkah mudah agar Siaga P2C bisa mengirim notifikasi peringatan dini di iOS.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="w-8 h-8 rounded-full bg-[#F4F6F5] text-[#5F6B66] hover:bg-gray-200 flex items-center justify-center text-sm font-bold shrink-0"
          >
            ✕
          </button>
        </div>

        <div className="space-y-2.5">
          <div className="rounded-2xl bg-[#F8FAF9] border border-[#E5E7EB] p-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white border border-gray-200 text-[#007AFF] flex items-center justify-center shrink-0">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                <polyline points="16 6 12 2 8 6" />
                <line x1="12" y1="2" x2="12" y2="15" />
              </svg>
            </div>
            <p className="text-[12px] text-[#181D1B] leading-snug">
              <strong className="text-[#171A21]">1.</strong> Ketuk ikon{" "}
              <strong>Share</strong> (kotak panah ke atas) di bilah bawah Safari.
            </p>
          </div>

          <div className="rounded-2xl bg-[#F8FAF9] border border-[#E5E7EB] p-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white border border-gray-200 text-[#181D1B] flex items-center justify-center shrink-0">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="3" width="18" height="18" rx="4" />
                <line x1="12" y1="8" x2="12" y2="16" />
                <line x1="8" y1="12" x2="16" y2="12" />
              </svg>
            </div>
            <p className="text-[12px] text-[#181D1B] leading-snug">
              <strong className="text-[#171A21]">2.</strong> Gulir ke bawah, pilih{" "}
              <strong>Add to Home Screen</strong> (Tambahkan ke Layar Utama).
            </p>
          </div>

          <div className="rounded-2xl bg-[#F8FAF9] border border-[#E5E7EB] p-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-brand-dark text-white flex items-center justify-center shrink-0">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M2 7c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
                <path d="M2 12c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
                <path d="M2 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
              </svg>
            </div>
            <p className="text-[12px] text-[#181D1B] leading-snug">
              <strong className="text-[#171A21]">3.</strong> Buka{" "}
              <strong>Siaga P2C</strong> dari ikon Layar Utama, lalu aktifkan
              notifikasi peringatan dini.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-full bg-brand-primary hover:bg-brand-dark active:scale-[0.98] transition py-3 px-4 text-[12.5px] font-bold text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] cursor-pointer"
        >
          Mengerti
        </button>
      </div>
    </div>
  );
}

export function AndroidPostNotifInstallSheet({
  open,
  installing,
  onInstall,
  onClose,
}: {
  open: boolean;
  installing: boolean;
  onInstall: () => void;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#15171C]/35 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md glass-sheet rounded-t-[32px] sm:rounded-[28px] p-5 pb-safe-sheet sm:pb-6 shadow-2xl space-y-4">
        <div className="w-10 h-1 rounded-full bg-gray-300 mx-auto sm:hidden" />
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-brand-dark text-white flex items-center justify-center shrink-0 shadow-sm">
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="white"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M2 7c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
              <path d="M2 12c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
              <path d="M2 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
            </svg>
          </div>
          <div className="space-y-1 min-w-0">
            <span className="inline-block rounded-full bg-[#ECFDF5] border border-[#A7F3D0] px-2 py-0.5 text-[10.5px] font-bold text-[#168055]">
              Notifikasi Aktif ✓
            </span>
            <h3 className="text-[15.5px] font-extrabold text-[#181D1B] leading-snug">
              Pasang Siaga P2C di Layar Utama?
            </h3>
            <p className="text-[12px] text-[#5F6B66] leading-relaxed">
              Akses pantauan TMA dan laporan banjir lebih cepat 1-tap langsung dari
              Layar Utama saat darurat.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={installing}
            onClick={onInstall}
            className="flex-1 rounded-full bg-brand-primary hover:bg-brand-dark active:scale-[0.98] transition py-3 px-4 text-[12.5px] font-bold text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] cursor-pointer disabled:opacity-60"
          >
            {installing ? "Memasang..." : "Pasang di Layar Utama"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full glass-pill hover:bg-white/95 px-4 py-3 text-[12.5px] font-bold text-[#535E72] cursor-pointer"
          >
            Nanti saja
          </button>
        </div>
      </div>
    </div>
  );
}
