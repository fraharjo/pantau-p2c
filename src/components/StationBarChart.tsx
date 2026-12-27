"use client";

import { useState } from "react";
import {
  STATION_META,
  formatTma,
  getStationBarSeverity,
  parseExplicitSiagaLabels,
  sortStationReadingsChronological,
} from "@/lib/flood";
import type { StationId, StationReading } from "@/lib/types";

interface StationBarChartProps {
  stationId: StationId;
  readings: StationReading[];
  rawText?: string;
  onChangeStation: (id: StationId) => void;
}

export default function StationBarChart({
  stationId,
  readings,
  rawText,
  onChangeStation,
}: StationBarChartProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const meta = STATION_META[stationId];
  const stationReadings = sortStationReadingsChronological(
    readings.filter((r) => r.stationId === stationId)
  );
  const explicitLabels = parseExplicitSiagaLabels(rawText);
  const explicitForStation = explicitLabels[stationId] ?? null;

  const maxVal = Math.max(
    meta.normalLimitCm,
    ...stationReadings.map((r) => r.tmaCm),
    100
  );

  const activeReading =
    selectedIdx !== null && stationReadings[selectedIdx]
      ? stationReadings[selectedIdx]
      : null;

  return (
    <section className="glass-card rounded-[26px] p-4 sm:p-5 space-y-3.5">
      <div>
        <h2 className="text-[15.5px] font-extrabold tracking-tight text-[#171A21]">
          {meta.name} hari ini (cm)
        </h2>
        <p className="text-[11.5px] font-medium text-[#636E82] mt-0.5">
          Batas normal: {meta.normalLimitCm} cm
          {stationId === "p2c"
            ? " · S3: 351–450 · S2: 451–550 · S1: >550"
            : explicitForStation && explicitForStation !== "NORMAL"
            ? ` · Status terbaru KP2C: ${
                explicitForStation === "SIAGA_4"
                  ? "Siaga 4"
                  : explicitForStation === "SIAGA_3"
                  ? "Siaga 3"
                  : explicitForStation === "SIAGA_2"
                  ? "Siaga 2"
                  : "Siaga 1"
              }`
            : ""}
        </p>
      </div>

      {/* 4 pill tab switcher — Obsidian Active Pill + Frosted Glass Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {(["cileungsi", "cikeas", "p2c", "bekasi"] as StationId[]).map((id) => {
          const active = id === stationId;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setSelectedIdx(null);
                onChangeStation(id);
              }}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-[12px] font-bold transition cursor-pointer active:scale-95 ${
                active
                  ? "bg-brand-primary text-white shadow-[0_6px_14px_-4px_rgba(37,99,235,0.4)]"
                  : "glass-pill text-[#535E72] hover:bg-white/95"
              }`}
            >
              {STATION_META[id].shortName}
            </button>
          );
        })}
      </div>

      {/* Tap tooltip */}
      {activeReading && (
        <div className="rounded-2xl glass-tile px-3.5 py-2 flex items-center justify-between text-[11.5px]">
          <span className="font-bold text-[#171A21]">
            Pukul {activeReading.observedTime} · TMA{" "}
            {formatTma(activeReading.tmaCm, activeReading.isPlus)} cm
          </span>
          <span className="font-semibold text-[#636E82]">
            {activeReading.weather ? `Cuaca: ${activeReading.weather}` : ""}
          </span>
        </div>
      )}

      {stationReadings.length === 0 ? (
        <div className="py-8 text-center text-xs text-[#5F6B66]">
          Belum ada data per jam untuk pos ini.
        </div>
      ) : (
        <>
          <div className="overflow-x-auto no-scrollbar pb-1">
            <div className="pt-3 pb-1 border-b border-[#E5E7EB] flex items-end justify-between gap-2 min-w-[280px] h-[175px]">
              {stationReadings.map((r, idx) => {
                const isLatestHour = idx === stationReadings.length - 1;
                const info = getStationBarSeverity(
                  stationId,
                  r.tmaCm,
                  explicitForStation,
                  isLatestHour
                );
                const pct = Math.max(12, Math.min(100, Math.round((r.tmaCm / maxVal) * 100)));
                return (
                  <button
                    key={`${r.observedTime}-${idx}`}
                    type="button"
                    onClick={() => setSelectedIdx(idx)}
                    className="flex-1 min-w-[34px] h-full flex flex-col items-center justify-end gap-1.5 group focus:outline-none cursor-pointer"
                    title={`${r.observedTime}: ${formatTma(r.tmaCm, r.isPlus)} cm · ${info.label}${
                      r.weather ? ` (${r.weather})` : ""
                    }`}
                  >
                    <span className="text-[11px] font-extrabold tabular-nums text-[#181D1B]">
                      {formatTma(r.tmaCm, r.isPlus)}
                    </span>
                    <div
                      className={`w-full max-w-[38px] rounded-t-lg transition-all duration-300 ${info.barClass}`}
                      style={{ height: `${pct * 0.72}%` }}
                    />
                    <span className="text-[10.5px] font-medium tabular-nums text-[#5F6B66] pt-0.5">
                      {r.observedTime}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 pt-0.5 text-[11px] font-medium text-[#5F6B66]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#168055]" /> Normal
            </span>
            {stationId !== "p2c" && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB]" /> Siaga 4
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#D99B00]" />{" "}
              {stationId === "p2c" ? "Siaga 3" : "Siaga 3 / Di atas normal"}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#E56B00]" /> Siaga 2
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#C81E1E]" /> Siaga 1
            </span>
          </div>
        </>
      )}
    </section>
  );
}
