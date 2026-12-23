"use client";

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

  return (
    <section className="rounded-xl border border-[#DDE3E0] bg-white p-4 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div>
          <h2 className="text-sm font-bold text-[#14201C]">
            {meta.name} hari ini (cm)
          </h2>
          <p className="text-[11px] text-[#55645E] mt-0.5">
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

        {/* Station switcher tabs */}
        <div className="flex flex-wrap gap-1.5">
          {(["cileungsi", "cikeas", "p2c", "bekasi"] as StationId[]).map((id) => {
            const active = id === stationId;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChangeStation(id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition border ${
                  active
                    ? "bg-[#2F6B66] text-white border-[#2F6B66]"
                    : "bg-[#F3F6F4] text-[#55645E] border-[#DDE3E0] hover:border-[#2F6B66]"
                }`}
              >
                {STATION_META[id].shortName}
              </button>
            );
          })}
        </div>
      </div>

      {stationReadings.length === 0 ? (
        <div className="py-8 text-center text-xs text-[#55645E]">
          Belum ada data per jam untuk pos ini.
        </div>
      ) : (
        <>
          <div className="overflow-x-auto pb-1">
            <div className="flex items-end gap-2 sm:gap-2.5 min-w-[320px] pt-6">
              {stationReadings.map((r, idx) => {
                const isLatestHour = idx === stationReadings.length - 1;
                const info = getStationBarSeverity(
                  stationId,
                  r.tmaCm,
                  explicitForStation,
                  isLatestHour
                );
                const pct = Math.max(4, Math.round((r.tmaCm / maxVal) * 100));
                return (
                  <div
                    key={`${r.observedTime}-${idx}`}
                    className="flex-1 min-w-[34px] flex flex-col items-center gap-1.5"
                  >
                    <span className="text-[11px] font-bold tabular-nums text-[#14201C]">
                      {formatTma(r.tmaCm, r.isPlus)}
                    </span>
                    <div className="w-full h-[132px] flex items-end">
                      <div
                        className={`w-full rounded-t-[4px] transition-all duration-300 ${info.barClass}`}
                        style={{ height: `${pct}%` }}
                        title={`${r.observedTime}: ${formatTma(r.tmaCm, r.isPlus)} cm · ${info.label}${
                          r.weather ? ` (${r.weather})` : ""
                        }`}
                      />
                    </div>
                    <span className="text-[11px] font-medium tabular-nums text-[#55645E]">
                      {r.observedTime}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 border-t border-[#eef2ef] text-[10px] text-[#55645E]">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-sm bg-[#1B7F4B]" /> Normal
            </span>
            {stationId !== "p2c" && (
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-[#1D6FB8]" /> Siaga 4
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-sm bg-[#F2C200]" />{" "}
              {stationId === "p2c" ? "Siaga 3" : "Siaga 3 / Di atas normal"}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-sm bg-[#E8710A]" /> Siaga 2
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-sm bg-[#B3201B]" /> Siaga 1
            </span>
          </div>
        </>
      )}
    </section>
  );
}
