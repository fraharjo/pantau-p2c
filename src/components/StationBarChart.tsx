"use client";

import { STATION_META, formatTma } from "@/lib/flood";
import type { StationId, StationReading } from "@/lib/types";

interface StationBarChartProps {
  stationId: StationId;
  readings: StationReading[];
  onChangeStation: (id: StationId) => void;
}

export default function StationBarChart({
  stationId,
  readings,
  onChangeStation,
}: StationBarChartProps) {
  const meta = STATION_META[stationId];
  const stationReadings = readings.filter((r) => r.stationId === stationId);
  const maxVal = Math.max(
    meta.normalLimitCm,
    ...stationReadings.map((r) => r.tmaCm),
    100
  );

  return (
    <section className="rounded-xl border border-[#DDE3E0] bg-white p-4 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <h2 className="text-sm font-bold text-[#14201C]">
          {meta.name} hari ini (cm)
        </h2>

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
        <div className="overflow-x-auto pb-1">
          <div className="flex items-end gap-2 sm:gap-2.5 min-w-[320px] pt-6">
            {stationReadings.map((r, idx) => {
              const overNormal = r.tmaCm > meta.normalLimitCm;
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
                      className={`w-full rounded-t-[4px] transition-all duration-300 ${
                        overNormal ? "bg-[#A92E27]" : "bg-[#2F6B66]"
                      }`}
                      style={{ height: `${pct}%` }}
                      title={`${r.observedTime}: ${formatTma(r.tmaCm, r.isPlus)} cm${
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
      )}
    </section>
  );
}
