"use client";

import { useEffect, useMemo, useState } from "react";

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

const WEEKDAYS_ID = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

function parseDateKey(dateKey: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) return null;
  return {
    year: Number(m[1]),
    month: Number(m[2]) - 1,
    day: Number(m[3]),
  };
}

function toDateKey(year: number, monthIndex: number, day: number): string {
  const y = String(year);
  const m = String(monthIndex + 1).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function DatePickerModal({
  open,
  value,
  maxDateKey,
  availableDateKeys,
  onSelect,
  onClose,
}: {
  open: boolean;
  value: string;
  maxDateKey: string;
  availableDateKeys?: Set<string>;
  onSelect: (dateKey: string) => void;
  onClose: () => void;
}) {
  const initialParsed = parseDateKey(value || maxDateKey) ?? parseDateKey(maxDateKey);
  const maxParsed = parseDateKey(maxDateKey);

  const [viewYear, setViewYear] = useState<number>(initialParsed?.year ?? 2026);
  const [viewMonth, setViewMonth] = useState<number>(initialParsed?.month ?? 0);

  useEffect(() => {
    if (!open) return;
    const parsed = parseDateKey(value || maxDateKey) ?? parseDateKey(maxDateKey);
    if (parsed) {
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
    }
  }, [open, value, maxDateKey]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const calendarCells = useMemo(() => {
    const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number; dateKey: string } | null> = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, dateKey: toDateKey(viewYear, viewMonth, d) });
    }
    return cells;
  }, [viewYear, viewMonth]);

  if (!open) return null;

  const canGoNext =
    !maxParsed ||
    viewYear < maxParsed.year ||
    (viewYear === maxParsed.year && viewMonth < maxParsed.month);

  function goPrevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function goNextMonth() {
    if (!canGoNext) return;
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pilih tanggal grafik"
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm bg-white rounded-t-3xl sm:rounded-3xl p-5 pb-6 shadow-2xl space-y-4">
        <div className="w-10 h-1 rounded-full bg-gray-300 mx-auto sm:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[15px] font-extrabold text-[#181D1B]">
            Pilih Tanggal
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup kalender"
            className="w-8 h-8 rounded-full bg-[#F4F6F5] hover:bg-gray-200 text-[#5F6B66] flex items-center justify-center text-sm font-bold transition"
          >
            ✕
          </button>
        </div>

        {/* Month Navigation */}
        <div className="flex items-center justify-between gap-2 bg-[#F8FAF9] border border-[#E5E9E7] rounded-2xl px-2 py-1.5">
          <button
            type="button"
            onClick={goPrevMonth}
            aria-label="Bulan sebelumnya"
            className="w-9 h-9 rounded-xl bg-white border border-[#E5E9E7] hover:bg-[#EEF2F0] flex items-center justify-center text-[#181D1B] active:scale-95 transition"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
          <span className="text-[13.5px] font-extrabold text-[#181D1B]">
            {MONTH_NAMES_ID[viewMonth]} {viewYear}
          </span>
          <button
            type="button"
            disabled={!canGoNext}
            onClick={goNextMonth}
            aria-label="Bulan berikutnya"
            className="w-9 h-9 rounded-xl bg-white border border-[#E5E9E7] hover:bg-[#EEF2F0] flex items-center justify-center text-[#181D1B] active:scale-95 transition disabled:opacity-35 disabled:pointer-events-none"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m9 18 6-6-6-6" />
            </svg>
          </button>
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAYS_ID.map((wd) => (
            <span
              key={wd}
              className="text-[11px] font-bold text-[#6B7772] py-1"
            >
              {wd}
            </span>
          ))}
        </div>

        {/* Days Grid */}
        <div className="grid grid-cols-7 gap-1">
          {calendarCells.map((cell, idx) => {
            if (!cell) {
              return <div key={`empty-${idx}`} className="h-10" />;
            }
            const isDisabled = Boolean(maxDateKey && cell.dateKey > maxDateKey);
            const isSelected = cell.dateKey === value;
            const isToday = cell.dateKey === maxDateKey;
            const hasData = availableDateKeys?.has(cell.dateKey) ?? false;

            return (
              <button
                key={cell.dateKey}
                type="button"
                disabled={isDisabled}
                onClick={() => {
                  onSelect(cell.dateKey);
                  onClose();
                }}
                className={`relative h-10 rounded-xl text-[13px] flex flex-col items-center justify-center transition ${
                  isSelected
                    ? "bg-[#1F655E] text-white font-extrabold shadow-sm"
                    : isDisabled
                      ? "text-[#B8C2BE] cursor-not-allowed"
                      : isToday
                        ? "bg-[#EEF6F4] text-[#1F655E] font-bold border border-[#CBE0DC] hover:bg-[#DFECE9]"
                        : "text-[#181D1B] font-semibold hover:bg-[#F4F6F5]"
                }`}
              >
                <span className="leading-none">{cell.day}</span>
                {hasData && (
                  <span
                    className={`w-1 h-1 rounded-full mt-1 ${
                      isSelected ? "bg-white" : "bg-[#168055]"
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              if (maxDateKey) {
                onSelect(maxDateKey);
                onClose();
              }
            }}
            className="flex-1 rounded-xl bg-[#EEF6F4] hover:bg-[#DFECE9] border border-[#CBE0DC] py-2.5 text-[12.5px] font-bold text-[#1F655E] transition"
          >
            Hari Ini
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl border border-gray-200 bg-[#F8FAF9] hover:bg-gray-100 py-2.5 text-[12.5px] font-semibold text-[#5F6B66] transition"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
