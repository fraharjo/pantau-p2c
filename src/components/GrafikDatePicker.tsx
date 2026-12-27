"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CalendarDaySummary } from "@/lib/calendarSummary";
import type { AlertLevel } from "@/lib/types";

const MONTH_NAMES_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const MONTH_SHORT_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

const DAY_SHORT_ID = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const WEEKDAYS_MON_FIRST = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

const STATUS_DOT_META: Record<AlertLevel, { label: string; dot: string }> = {
  NORMAL: { label: "Normal", dot: "#168055" },
  SIAGA_3: { label: "Siaga 3", dot: "#D99B00" },
  SIAGA_2: { label: "Siaga 2", dot: "#E56B00" },
  SIAGA_1: { label: "Siaga 1", dot: "#C81E1E" },
};

/**
 * Parses YYYY-MM-DD strictly without calling `new Date("YYYY-MM-DD")`
 * to prevent iOS Safari timezone off-by-one shifts.
 */
export function parseIsoDateKey(
  dateKey: string
): { year: number; monthIndex: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const monthIndex = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (monthIndex < 0 || monthIndex > 11 || day < 1 || day > 31) return null;
  return { year, monthIndex, day };
}

export function formatIsoDateKey(
  year: number,
  monthIndex: number,
  day: number
): string {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(
    2,
    "0"
  )}`;
}

export function addDaysIsoKey(dateKey: string, deltaDays: number): string {
  const parsed = parseIsoDateKey(dateKey);
  if (!parsed) return dateKey;
  const dt = new Date(Date.UTC(parsed.year, parsed.monthIndex, parsed.day + deltaDays));
  return formatIsoDateKey(
    dt.getUTCFullYear(),
    dt.getUTCMonth(),
    dt.getUTCDate()
  );
}

export function formatShortIndonesianDate(dateKey: string): string {
  const parsed = parseIsoDateKey(dateKey);
  if (!parsed) return "Kalender";
  const dt = new Date(Date.UTC(parsed.year, parsed.monthIndex, parsed.day));
  const dayName = DAY_SHORT_ID[dt.getUTCDay()];
  const monthName = MONTH_SHORT_ID[parsed.monthIndex];
  return `${dayName}, ${parsed.day} ${monthName} ${parsed.year}`;
}

export function buildMondayFirstCalendarGrid(
  year: number,
  monthIndex: number
): Array<{ day: number; dateKey: string } | null> {
  // Date.UTC getUTCDay(): 0 = Sun, 1 = Mon, ... 6 = Sat -> convert to Mon=0 .. Sun=6
  const sunBased = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const leadingBlanks = (sunBased + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();

  const cells: Array<{ day: number; dateKey: string } | null> = [];
  for (let i = 0; i < leadingBlanks; i++) {
    cells.push(null);
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ day: d, dateKey: formatIsoDateKey(year, monthIndex, d) });
  }
  return cells;
}

export default function GrafikDatePicker({
  value,
  maxDateKey,
  summaries,
  instantSelect = true,
  onSelect,
}: {
  value: string;
  maxDateKey: string;
  summaries: Record<string, CalendarDaySummary>;
  instantSelect?: boolean;
  onSelect: (dateKey: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fetchedMonthsRef = useRef<Set<string>>(new Set());

  const [open, setOpen] = useState(false);
  const [previewDate, setPreviewDate] = useState<string>(value || maxDateKey);
  const [remoteSummaries, setRemoteSummaries] = useState<
    Record<string, CalendarDaySummary>
  >({});

  const initialParsed =
    parseIsoDateKey(value || maxDateKey) ?? parseIsoDateKey(maxDateKey);
  const maxParsed = parseIsoDateKey(maxDateKey);

  const [calYear, setCalYear] = useState<number>(initialParsed?.year ?? 2026);
  const [calMonth, setCalMonth] = useState<number>(initialParsed?.monthIndex ?? 11);

  const mergedSummaries = useMemo(
    () => ({ ...remoteSummaries, ...summaries }),
    [remoteSummaries, summaries]
  );

  const yesterdayKey = useMemo(() => addDaysIsoKey(maxDateKey, -1), [maxDateKey]);

  // Sync month & previewDate whenever opened
  useEffect(() => {
    if (!open) return;
    const target = value || maxDateKey;
    setPreviewDate(target);
    const parsed = parseIsoDateKey(target) ?? parseIsoDateKey(maxDateKey);
    if (parsed) {
      setCalYear(parsed.year);
      setCalMonth(parsed.monthIndex);
    }
  }, [open, value, maxDateKey]);

  // Fetch lightweight month summary from backend when navigating months
  useEffect(() => {
    if (!open) return;
    const monthKey = `${calYear}-${String(calMonth + 1).padStart(2, "0")}`;
    if (fetchedMonthsRef.current.has(monthKey)) return;
    fetchedMonthsRef.current.add(monthKey);

    let cancelled = false;
    fetch(`/api/tma/calendar-summary?month=${encodeURIComponent(monthKey)}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { summary?: Record<string, CalendarDaySummary> } | null) => {
        if (cancelled || !data?.summary) return;
        setRemoteSummaries((prev) => ({ ...prev, ...data.summary }));
      })
      .catch(() => {
        // Fallback silently to already-loaded summaries
      });

    return () => {
      cancelled = true;
    };
  }, [open, calYear, calMonth]);

  // Close on Escape + desktop click-outside + mobile body scroll lock
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        typeof window !== "undefined" &&
        window.innerWidth >= 1024 &&
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handlePointerDown);

    let prevOverflow = "";
    const isMobileViewport =
      typeof window !== "undefined" && window.innerWidth < 1024;
    if (isMobileViewport) {
      prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handlePointerDown);
      if (isMobileViewport) {
        document.body.style.overflow = prevOverflow;
      }
    };
  }, [open]);

  const calendarCells = useMemo(
    () => buildMondayFirstCalendarGrid(calYear, calMonth),
    [calYear, calMonth]
  );

  const canGoNext =
    !maxParsed ||
    calYear < maxParsed.year ||
    (calYear === maxParsed.year && calMonth < maxParsed.monthIndex);

  function changeMonth(delta: number) {
    let nextM = calMonth + delta;
    let nextY = calYear;
    if (nextM < 0) {
      nextM = 11;
      nextY -= 1;
    } else if (nextM > 11) {
      nextM = 0;
      nextY += 1;
    }
    if (
      delta > 0 &&
      maxParsed &&
      (nextY > maxParsed.year ||
        (nextY === maxParsed.year && nextM > maxParsed.monthIndex))
    ) {
      return;
    }
    setCalYear(nextY);
    setCalMonth(nextM);
  }

  function handleDayTap(key: string) {
    if (maxDateKey && key > maxDateKey) return;
    if (instantSelect) {
      onSelect(key);
      setOpen(false);
      return;
    }
    setPreviewDate(key);
  }

  function handleQuickPick(key: string) {
    const parsed = parseIsoDateKey(key);
    if (parsed) {
      setCalYear(parsed.year);
      setCalMonth(parsed.monthIndex);
    }
    if (instantSelect) {
      onSelect(key);
      setOpen(false);
    } else {
      setPreviewDate(key);
    }
  }

  const activeHighlightKey = instantSelect ? value : previewDate;
  const previewSummary = mergedSummaries[previewDate];
  const previewStatus = previewSummary
    ? STATUS_DOT_META[previewSummary.maxLevel]
    : null;

  const triggerLabel = "Kalender";

  const calendarBody = (
    <div className="p-4 space-y-3">
      {/* Header: Month/Year Navigation & Close */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => changeMonth(-1)}
            aria-label="Bulan sebelumnya"
            className="w-11 h-11 shrink-0 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F4F6F5] active:scale-95 flex items-center justify-center text-[#181D1B] transition"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <span className="px-1 text-[14px] sm:text-[14.5px] font-extrabold text-[#181D1B] whitespace-nowrap truncate text-center flex-1">
            {MONTH_NAMES_ID[calMonth]} {calYear}
          </span>
          <button
            type="button"
            disabled={!canGoNext}
            onClick={() => changeMonth(1)}
            aria-label="Bulan berikutnya"
            className="w-11 h-11 shrink-0 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F4F6F5] active:scale-95 disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center text-[#181D1B] transition"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Tutup kalender"
          className="w-11 h-11 shrink-0 rounded-full bg-[#F4F6F5] hover:bg-gray-200 text-[#5F6B66] flex items-center justify-center font-bold text-base transition"
        >
          ✕
        </button>
      </div>

      {/* Quick-Pick Chips: Hari Ini & Kemarin */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => handleQuickPick(maxDateKey)}
          className={`flex-1 min-h-[38px] rounded-full px-3 py-1.5 text-[12px] font-bold transition cursor-pointer ${
            activeHighlightKey === maxDateKey
              ? "bg-brand-primary text-white shadow-[0_6px_14px_-4px_rgba(37,99,235,0.35)]"
              : "glass-pill text-[#171A21] hover:bg-white/95"
          }`}
        >
          Hari Ini
        </button>
        <button
          type="button"
          onClick={() => handleQuickPick(yesterdayKey)}
          className={`flex-1 min-h-[38px] rounded-full px-3 py-1.5 text-[12px] font-bold transition cursor-pointer ${
            activeHighlightKey === yesterdayKey
              ? "bg-brand-primary text-white shadow-[0_6px_14px_-4px_rgba(37,99,235,0.35)]"
              : "glass-pill text-[#535E72] hover:bg-white/95"
          }`}
        >
          Kemarin
        </button>
      </div>

      {/* Weekday Header (Sen s/d Min) */}
      <div className="grid grid-cols-7 text-center pt-1">
        {WEEKDAYS_MON_FIRST.map((wd) => (
          <span key={wd} className="text-[11px] font-bold text-[#7D8E89]">
            {wd}
          </span>
        ))}
      </div>

      {/* Calendar Grid (44x44px minimum touch target) */}
      <div className="grid grid-cols-7 gap-1">
        {calendarCells.map((cell, idx) => {
          if (!cell) {
            return <div key={`empty-${idx}`} className="h-[44px]" />;
          }

          const isFuture = Boolean(maxDateKey && cell.dateKey > maxDateKey);
          const isSelected = cell.dateKey === activeHighlightKey;
          const isToday = cell.dateKey === maxDateKey;
          const summary = mergedSummaries[cell.dateKey];
          const statusMeta = summary ? STATUS_DOT_META[summary.maxLevel] : null;

          if (isFuture) {
            return (
              <button
                key={cell.dateKey}
                type="button"
                disabled
                className="h-[44px] min-w-[44px] w-full rounded-xl flex flex-col items-center justify-center text-slate-300 cursor-not-allowed select-none"
              >
                <span className="text-[13.5px] font-medium font-mono leading-none">
                  {cell.day}
                </span>
                <span className="w-[5px] h-[5px] mt-1" />
              </button>
            );
          }

          const dotColor = isSelected
            ? "#FFFFFF"
            : statusMeta
              ? statusMeta.dot
              : "transparent";

          return (
            <button
              key={cell.dateKey}
              type="button"
              onClick={() => handleDayTap(cell.dateKey)}
              className={`h-[44px] min-w-[44px] w-full rounded-xl flex flex-col items-center justify-center transition active:scale-95 ${
                isSelected
                  ? "bg-brand-primary text-white shadow-sm"
                  : isToday
                    ? "ring-[1.5px] ring-brand-primary/40 text-[#171A21] bg-white/80 hover:bg-white"
                    : "text-[#181D1B] hover:bg-[#F4F6F5]"
              }`}
            >
              <span
                className={`text-[13.5px] font-mono leading-none ${
                  isSelected || isToday ? "font-extrabold" : "font-semibold"
                }`}
              >
                {cell.day}
              </span>
              <span
                className="w-[5px] h-[5px] rounded-full mt-1"
                style={{ backgroundColor: dotColor }}
              />
            </button>
          );
        })}
      </div>

      {/* Compact Legend Row */}
      <div className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1 pt-1 text-[11px] font-semibold text-[#5F6B66]">
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-[#168055]" />
          Normal
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-[#D99B00]" />
          Siaga 3
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-[#E56B00]" />
          Siaga 2
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-[#C81E1E]" />
          Siaga 1
        </span>
      </div>

      {/* Preview + Terapkan Footer */}
      {!instantSelect && (
        <div className="pt-3 mt-1 border-t border-[#E5E7EB] space-y-2.5">
          <div className="rounded-xl bg-[#F4F6F5] border border-[#E5E7EB] px-3 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[12px] font-extrabold text-[#181D1B] truncate">
                {formatShortIndonesianDate(previewDate)}
              </p>
              {previewSummary && previewStatus ? (
                <p className="text-[11px] font-medium text-[#5F6B66] mt-0.5 truncate">
                  Puncak{" "}
                  <strong style={{ color: previewStatus.dot }}>
                    {previewStatus.label}
                  </strong>{" "}
                  · {previewSummary.station}{" "}
                  <span className="font-mono font-bold text-[#181D1B]">
                    {previewSummary.peakTma} cm
                  </span>
                </p>
              ) : (
                <p className="text-[11px] font-medium text-[#5F6B66] mt-0.5 truncate">
                  Belum ada data TMA tercatat
                </p>
              )}
            </div>
            {previewStatus && (
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: previewStatus.dot }}
              />
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              onSelect(previewDate);
              setOpen(false);
            }}
            className="w-full min-h-[46px] rounded-full bg-brand-primary hover:bg-brand-dark active:scale-[0.98] transition py-3 px-4 text-[13.5px] font-bold text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] cursor-pointer"
          >
            Lihat Grafik
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div ref={containerRef} className="relative">
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="inline-flex items-center gap-1.5 rounded-full glass-pill hover:bg-white/95 active:scale-95 transition px-3.5 py-1.5 min-h-[36px] text-[12px] font-bold text-[#171A21] whitespace-nowrap cursor-pointer"
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
        <span>{triggerLabel}</span>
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
          className={`transition-transform ${open ? "rotate-180" : ""}`}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {/* DESKTOP FLOATING POPOVER (>= lg) */}
      {open && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="Pilih tanggal grafik"
          className="hidden lg:block absolute right-0 top-[calc(100%+8px)] z-40 w-[356px] max-h-[85dvh] overflow-y-auto rounded-[26px] glass-sheet shadow-2xl"
        >
          {calendarBody}
        </div>
      )}

      {/* MOBILE BOTTOM SHEET (< lg) */}
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pilih tanggal grafik"
          className="fixed inset-0 z-50 lg:hidden flex items-end justify-center bg-[#15171C]/35 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="w-full max-h-[85dvh] overflow-y-auto rounded-t-[32px] glass-sheet pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="pt-3 pb-1 flex justify-center sticky top-0 bg-white/80 backdrop-blur-md z-10">
              <div className="w-10 h-1 rounded-full bg-[#CBD5E1]" />
            </div>
            {calendarBody}
          </div>
        </div>
      )}
    </div>
  );
}
