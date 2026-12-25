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
  { id: "home", label: "Beranda", href: "/?tab=home" },
  { id: "chart", label: "Grafik & Simulasi", href: "/?tab=chart" },
  { id: "map", label: "Peta & Posko", href: "/?tab=map" },
  { id: "kp2c", label: "Laporan KP2C", href: "/?tab=kp2c" },
  { id: "notify", label: "Notifikasi", href: "/?tab=notify" },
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
  const [sidebarOpen, setSidebarOpen] = useState(false);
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
    <div className="min-h-screen flex bg-[#F4F6F5] text-[#181D1B]">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-black/40 z-40 lg:hidden"
          aria-hidden="true"
        />
      )}

      {/* 1. FIXED LEFT SIDEBAR (256px) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-[#E5E7EB] flex flex-col justify-between transform transition-transform duration-200 lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div>
          {/* Brand Header */}
          <div className="h-16 px-5 flex items-center justify-between border-b border-[#E5E7EB]">
            <Link href="/" className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#1F655E] flex items-center justify-center shadow-sm shrink-0">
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
              <div className="min-w-0">
                <p className="text-[16px] font-extrabold tracking-tight text-[#181D1B] leading-tight">
                  Siaga P2C
                </p>
                <p className="text-[11px] font-medium text-[#5F6B66] truncate">
                  Sungai Cileungsi–Cikeas
                </p>
              </div>
            </Link>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1.5 rounded-lg text-gray-500 hover:bg-gray-100"
              aria-label="Tutup menu"
            >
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
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>

          {/* 5 Main Navigation Links */}
          <nav className="p-3.5 space-y-1">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[13.5px] font-semibold text-left transition-colors text-[#4A5651] hover:bg-[#F4F6F5] hover:text-[#181D1B]"
              >
                <span className="flex items-center gap-3 min-w-0">
                  <SidebarNavIcon id={item.id} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === "map" && effectiveFloodCount !== null && (
                  <span className="shrink-0 text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-[#FEF2F2] text-[#C81E1E]">
                    {effectiveFloodCount > 99 ? "99+" : effectiveFloodCount}
                  </span>
                )}
              </Link>
            ))}
          </nav>
        </div>

        {/* Sidebar Footer: Live Update + Active Portal Admin */}
        <div className="p-4 border-t border-[#E5E7EB] space-y-3 bg-[#FAFBFB]">
          <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] p-3 space-y-1">
            <div className="flex items-center gap-1.5">
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#168055] opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#168055]" />
              </span>
              <span className="text-[11px] font-extrabold text-[#168055] uppercase tracking-wide">
                Live Data KP2C
              </span>
            </div>
            <p className="text-[11.5px] font-semibold text-[#181D1B] leading-snug truncate">
              {effectiveLiveLabel}
            </p>
          </div>

          <div
            aria-current="page"
            className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[#1F655E] text-white text-[13px] font-bold text-left shadow-sm"
          >
            <span className="flex items-center gap-3 min-w-0">
              <svg
                className="w-5 h-5 shrink-0"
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
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* STICKY TOP HEADER BAR (h-16) */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-md border-b border-[#E5E7EB] px-4 lg:px-7 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50"
              aria-label="Buka menu"
            >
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
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
            <div className="min-w-0">
              <h1 className="text-[17px] lg:text-[18px] font-extrabold text-[#181D1B] leading-tight truncate">
                {title}
              </h1>
              <p className="text-[12px] font-medium text-[#5F6B66] truncate hidden sm:block">
                {subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {headerRight ?? (
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE1DC] bg-white hover:bg-[#F4F6F5] active:scale-95 transition px-3.5 py-2 text-[12.5px] font-bold text-[#181D1B] whitespace-nowrap"
              >
                <span>← Kembali ke Pantauan</span>
              </Link>
            )}
          </div>
        </header>

        {/* MAIN WORKSPACE CONTAINER */}
        <main className="flex-1 p-4 lg:p-7 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
