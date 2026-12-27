"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { formatReportHeaderTime } from "@/lib/flood";
import type { StatusResponse } from "@/lib/types";

interface AdminDesktopShellProps {
  title?: string;
  subtitle?: string;
  floodCount?: number;
  liveTimeLabel?: string;
  headerRight?: ReactNode;
  children: ReactNode;
}

const NAV_ITEMS = [
  { id: "home", label: "Beranda", shortLabel: "Beranda", href: "/?tab=home" },
  { id: "chart", label: "Grafik & Simulasi", shortLabel: "Grafik", href: "/?tab=chart" },
  { id: "map", label: "Peta & Posko", shortLabel: "Peta", href: "/?tab=map" },
  { id: "kp2c", label: "Data", shortLabel: "Data", href: "/?tab=kp2c" },
  { id: "notify", label: "Notifikasi", shortLabel: "Notif", href: "/?tab=notify" },
] as const;

function SidebarNavIcon({ id }: { id: (typeof NAV_ITEMS)[number]["id"] }) {
  const cls = "w-5 h-5 shrink-0";
  if (id === "home") {
    return (
      <svg
        className={cls}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        <polyline points="9 22 9 12 15 12 15 22" />
      </svg>
    );
  }
  if (id === "chart") {
    return (
      <svg
        className={cls}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3 3v18h18" />
        <path d="m19 9-5 5-4-4-3 3" />
      </svg>
    );
  }
  if (id === "map") {
    return (
      <svg
        className={cls}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
        <circle cx="12" cy="10" r="3" />
      </svg>
    );
  }
  if (id === "kp2c") {
    return (
      <svg
        className={cls}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="16" y1="13" x2="8" y2="13" />
        <line x1="16" y1="17" x2="8" y2="17" />
      </svg>
    );
  }
  return (
    <svg
      className={cls}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

export default function AdminDesktopShell({
  title = "Portal Admin · Siaga P2C",
  subtitle = "Input manual laporan KP2C, moderasi laporan warga, dan manajemen posko",
  floodCount,
  liveTimeLabel,
  headerRight,
  children,
}: AdminDesktopShellProps) {
  const [fetchedLiveTime, setFetchedLiveTime] = useState<string>("");
  const [fetchedFloodCount, setFetchedFloodCount] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    if (liveTimeLabel === undefined) {
      fetch("/api/status", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: StatusResponse | null) => {
          if (!active || !d?.latestReport) return;
          const label = formatReportHeaderTime(d.latestReport);
          if (label) setFetchedLiveTime(label);
        })
        .catch(() => {});
    }
    if (floodCount === undefined) {
      fetch("/api/reports", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { reports?: unknown[] } | null) => {
          if (!active || !Array.isArray(d?.reports)) return;
          setFetchedFloodCount(d.reports.length);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [liveTimeLabel, floodCount]);

  const effectiveFloodCount = floodCount ?? fetchedFloodCount;
  const effectiveLiveLabel = liveTimeLabel || fetchedLiveTime || "Koridor Cileungsi–Cikeas";

  return (
    <div className="min-h-screen flex bg-transparent text-[#171A21]">
      {/* 1. FLOATING FROSTED LEFT SIDEBAR (Desktop only) */}
      <aside className="hidden lg:flex fixed top-4 bottom-4 left-4 z-50 w-64 glass-card rounded-[28px] overflow-hidden flex-col justify-between">
        <div>
          {/* Brand Header */}
          <div className="h-[72px] px-5 flex items-center justify-between border-b border-white/70">
            <Link href="/" className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-brand-dark flex items-center justify-center shadow-[0_6px_16px_rgba(29,78,216,0.28)] shrink-0">
                <svg
                  width="20"
                  height="20"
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
              <div className="min-w-0">
                <p className="text-[16px] font-extrabold tracking-tight text-brand-dark leading-tight">
                  Siaga P2C
                </p>
                <p className="text-[11px] font-medium text-[#636E82] truncate">
                  Sungai Cileungsi–Cikeas
                </p>
              </div>
            </Link>
          </div>

          {/* 5 Main Navigation Links */}
          <nav className="p-3.5 space-y-1.5">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-full text-[13.5px] font-semibold text-left transition-all text-[#535E72] hover:bg-white/75 hover:text-[#171A21]"
              >
                <span className="flex items-center gap-3 min-w-0">
                  <SidebarNavIcon id={item.id} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === "map" && effectiveFloodCount !== null && (
                  <span className="shrink-0 text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-[#FDE2E4] text-[#BE123C]">
                    {effectiveFloodCount > 99 ? "99+" : effectiveFloodCount}
                  </span>
                )}
              </Link>
            ))}
          </nav>
        </div>

        {/* Sidebar Footer: Live Update + Active Portal Admin */}
        <div className="p-4 border-t border-white/70 space-y-3 bg-white/35">
          <div className="rounded-[20px] bg-gradient-to-br from-[#DDF5EC]/85 to-white/85 border border-white/90 p-3.5 space-y-1 shadow-sm">
            <div className="flex items-center gap-1.5">
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#10B981]" />
              </span>
              <span className="text-[10.5px] font-extrabold text-[#0F7657] uppercase tracking-wider">
                Live Data KP2C
              </span>
            </div>
            <p className="text-[11.5px] font-semibold text-[#171A21] leading-snug truncate">
              {effectiveLiveLabel}
            </p>
          </div>

          <div
            aria-current="page"
            className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-full bg-brand-primary text-white text-[13px] font-bold text-left shadow-[0_8px_18px_-6px_rgba(37,99,235,0.4)]"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <svg
                className="w-4 h-4 shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </svg>
              <span className="truncate">Portal Admin</span>
            </span>
          </div>
        </div>
      </aside>

      {/* 2. MAIN CONTENT COLUMN */}
      <div className="flex-1 lg:pl-[288px] flex flex-col min-w-0 pb-safe-dock lg:pb-10">
        {/* STICKY FROSTED TOP HEADER BAR */}
        <header className="sticky top-0 z-30 min-h-[72px] bg-white/55 backdrop-blur-2xl border-b border-white/75 px-4 lg:px-7 py-3 pt-safe lg:pt-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="min-w-0">
              <h1 className="text-[16px] sm:text-[18px] lg:text-[19px] font-extrabold tracking-tight text-[#171A21] leading-snug">
                {title}
              </h1>
              <p className="text-[12px] font-medium text-[#636E82] truncate hidden sm:block">
                {subtitle}
              </p>
            </div>
          </div>

          {headerRight !== null && (
            <div className="flex items-center gap-2 shrink-0">
              {headerRight ?? (
                <Link
                  href="/?tab=home"
                  className="inline-flex items-center gap-1.5 rounded-full glass-pill hover:bg-white/95 active:scale-95 transition px-3.5 py-2 text-[12px] sm:text-[12.5px] font-bold text-[#171A21] whitespace-nowrap"
                >
                  <span>← Kembali</span>
                </Link>
              )}
            </div>
          )}
        </header>

        {/* MAIN WORKSPACE CONTAINER */}
        <main className="flex-1 p-4 lg:p-7 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      {/* Floating Frosted Glass Bottom Dock (Mobile only — iOS & Android Safe-Area) */}
      <nav
        aria-label="Navigasi utama"
        className="lg:hidden fixed bottom-safe-dock left-1/2 -translate-x-1/2 z-30 glass-dock rounded-full px-2.5 py-2 flex items-center gap-1.5 max-w-[calc(100vw-24px)]"
      >
        {NAV_ITEMS.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            className="relative flex flex-col items-center justify-center w-[54px] h-[52px] rounded-full text-[#636E82] hover:bg-white/60 hover:text-[#171A21] active:scale-95 transition-all"
          >
            <div className="relative">
              <SidebarNavIcon id={item.id} />
              {item.id === "map" && effectiveFloodCount !== null && effectiveFloodCount > 0 && (
                <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#FDE2E4] text-[#BE123C] text-[9px] font-bold flex items-center justify-center">
                  {effectiveFloodCount > 99 ? "99+" : effectiveFloodCount}
                </span>
              )}
            </div>
            <span className="text-[9.5px] font-semibold leading-none mt-0.5">
              {item.shortLabel}
            </span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
