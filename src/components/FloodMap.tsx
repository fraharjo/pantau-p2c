"use client";

import { useState } from "react";
import {
  FLOOD_DEPTH_META,
  FLOOD_PRESET_AREAS,
  STATION_COORDS,
  STATION_META,
} from "@/lib/flood";
import type { FloodAreaReport, StationId } from "@/lib/types";

interface FloodMapProps {
  reports: FloodAreaReport[];
  onSelectLocation?: (area: { areaName: string; lat: number; lng: number }) => void;
}

// Bounding box covering Hulu Cileungsi/Cikeas → P2C → Bendung Bekasi → Teluk Pucung
const BOUNDS = {
  minLat: -6.388,
  maxLat: -6.208,
  minLng: 106.918,
  maxLng: 107.032,
};

const WIDTH = 560;
const HEIGHT = 430;

function project(lat: number, lng: number): { x: number; y: number } {
  const padX = 28;
  const padY = 26;
  const innerW = WIDTH - padX * 2;
  const innerH = HEIGHT - padY * 2;
  const x = padX + ((lng - BOUNDS.minLng) / (BOUNDS.maxLng - BOUNDS.minLng)) * innerW;
  const y = padY + ((BOUNDS.maxLat - lat) / (BOUNDS.maxLat - BOUNDS.minLat)) * innerH;
  return { x, y };
}

function buildRiverPath(coords: Array<{ lat: number; lng: number }>): string {
  return coords
    .map((c, idx) => {
      const { x, y } = project(c.lat, c.lng);
      return `${idx === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
}

const KALI_CILEUNGSI_PATH = buildRiverPath([
  { lat: -6.384, lng: 106.970 },
  { lat: -6.3735, lng: 106.9642 },
  { lat: -6.352, lng: 106.968 },
  { lat: -6.329, lng: 106.966 },
  { lat: -6.3095, lng: 106.9689 },
]);

const KALI_CIKEAS_PATH = buildRiverPath([
  { lat: -6.382, lng: 106.932 },
  { lat: -6.3512, lng: 106.9421 },
  { lat: -6.330, lng: 106.953 },
  { lat: -6.316, lng: 106.962 },
  { lat: -6.3095, lng: 106.9689 },
]);

const KALI_BEKASI_PATH = buildRiverPath([
  { lat: -6.3095, lng: 106.9689 },
  { lat: -6.298, lng: 106.971 },
  { lat: -6.284, lng: 106.974 },
  { lat: -6.269, lng: 106.989 },
  { lat: -6.2414, lng: 106.9997 },
  { lat: -6.221, lng: 107.011 },
  { lat: -6.210, lng: 107.018 },
]);

export default function FloodMap({ reports, onSelectLocation }: FloodMapProps) {
  const [selectedReport, setSelectedReport] = useState<FloodAreaReport | null>(null);

  return (
    <div className="space-y-2.5">
      <div className="relative rounded-lg border border-[#dde3de] bg-[#eef2ef] overflow-hidden">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="w-full h-auto block"
          role="img"
          aria-label="Peta koridor banjir Sungai Cileungsi, Cikeas, P2C, dan Kali Bekasi"
        >
          {/* Subtle topographic grid */}
          <defs>
            <pattern id="mapGrid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path
                d="M 40 0 L 0 0 0 40"
                fill="none"
                stroke="#e0e7e2"
                strokeWidth="1"
              />
            </pattern>
          </defs>
          <rect width={WIDTH} height={HEIGHT} fill="url(#mapGrid)" />

          {/* Urban zone hints */}
          <text x="115" y="102" fontSize="12" fill="#889892" fontWeight="600">
            BEKASI UTARA
          </text>
          <text x="415" y="210" fontSize="12" fill="#889892" fontWeight="600">
            BEKASI TIMUR
          </text>
          <text x="90" y="265" fontSize="12" fill="#889892" fontWeight="600">
            JATIASIH
          </text>
          <text x="360" y="340" fontSize="12" fill="#889892" fontWeight="600">
            BOJONGKULUR
          </text>

          {/* River corridors (soft halo + core) */}
          {[KALI_CILEUNGSI_PATH, KALI_CIKEAS_PATH, KALI_BEKASI_PATH].map((d, i) => (
            <path
              key={`halo-${i}`}
              d={d}
              fill="none"
              stroke="#cce3e3"
              strokeWidth="13"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          <path
            d={KALI_CILEUNGSI_PATH}
            fill="none"
            stroke="#0d6e6e"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={KALI_CIKEAS_PATH}
            fill="none"
            stroke="#3b5b92"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={KALI_BEKASI_PATH}
            fill="none"
            stroke="#0f766e"
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Clickable preset residential areas */}
          {FLOOD_PRESET_AREAS.map((area) => {
            const { x, y } = project(area.lat, area.lng);
            const hasReport = reports.some(
              (r) => r.areaName.toLowerCase() === area.name.toLowerCase()
            );
            return (
              <g
                key={area.name}
                className={onSelectLocation ? "cursor-pointer" : ""}
                onClick={() =>
                  onSelectLocation?.({
                    areaName: area.name,
                    lat: area.lat,
                    lng: area.lng,
                  })
                }
              >
                <circle
                  cx={x}
                  cy={y}
                  r={hasReport ? 5 : 4}
                  fill="#ffffff"
                  stroke="#94a39d"
                  strokeWidth="1.5"
                />
                <text
                  x={x + 8}
                  y={y + 4}
                  fontSize="11"
                  fill="#52605b"
                >
                  {area.name.split(" (")[0].split(" /")[0]}
                </text>
              </g>
            );
          })}

          {/* 4 KP2C Monitoring Stations */}
          {(["cileungsi", "cikeas", "p2c", "bekasi"] as StationId[]).map((id) => {
            const pt = project(STATION_COORDS[id].lat, STATION_COORDS[id].lng);
            const label = STATION_META[id].shortName;
            const isP2c = id === "p2c";
            return (
              <g key={id}>
                <rect
                  x={pt.x - (isP2c ? 8 : 6)}
                  y={pt.y - (isP2c ? 8 : 6)}
                  width={isP2c ? 16 : 12}
                  height={isP2c ? 16 : 12}
                  rx="3"
                  fill={isP2c ? "#0f1f1c" : "#ffffff"}
                  stroke={isP2c ? "#ffffff" : "#0d6e6e"}
                  strokeWidth="2"
                />
                <text
                  x={pt.x - 10}
                  y={pt.y + 4}
                  textAnchor="end"
                  fontSize="12"
                  fontWeight="700"
                  fill="#0f1f1c"
                >
                  {label}
                </text>
              </g>
            );
          })}

          {/* Live Flood Reports Pins */}
          {reports.map((report) => {
            const pt = project(report.lat, report.lng);
            const meta = FLOOD_DEPTH_META[report.depth];
            const isSelected = selectedReport?.id === report.id;
            return (
              <g
                key={report.id}
                className="cursor-pointer"
                onClick={() => setSelectedReport(report)}
              >
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isSelected ? 18 : 14}
                  fill={meta.color}
                  opacity="0.22"
                />
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isSelected ? 9 : 7.5}
                  fill={meta.color}
                  stroke="#ffffff"
                  strokeWidth="2.5"
                />
              </g>
            );
          })}

          {/* River labels */}
          <text x="195" y="388" fontSize="11" fontWeight="600" fill="#0d6e6e">
            Kali Cileungsi ↑
          </text>
          <text x="48" y="335" fontSize="11" fontWeight="600" fill="#3b5b92">
            Kali Cikeas ↑
          </text>
          <text x="342" y="132" fontSize="11" fontWeight="600" fill="#0f766e">
            Kali Bekasi ↑
          </text>
        </svg>

        {/* Empty state pill */}
        {reports.length === 0 && (
          <div className="absolute top-3 left-3 rounded-md bg-white/95 border border-[#dde3de] px-2.5 py-1.5 text-xs text-[#52605b] shadow-sm">
            Belum ada laporan banjir aktif.
          </div>
        )}
      </div>

      {/* Selected pin detail card */}
      {selectedReport && (
        <div
          className={`rounded-lg border p-3 text-xs flex items-start justify-between gap-2 ${
            FLOOD_DEPTH_META[selectedReport.depth].bgClass
          }`}
        >
          <div className="space-y-0.5">
            <div className="font-bold text-[#0f1f1c]">{selectedReport.areaName}</div>
            <div className={`font-semibold ${FLOOD_DEPTH_META[selectedReport.depth].textClass}`}>
              {FLOOD_DEPTH_META[selectedReport.depth].label}
            </div>
            {selectedReport.note && (
              <div className="text-[#374151]">{selectedReport.note}</div>
            )}
            <div className="text-[#64746f]">
              Dilaporkan{" "}
              {new Date(selectedReport.reportedAt).toLocaleString("id-ID", {
                hour: "2-digit",
                minute: "2-digit",
                day: "numeric",
                month: "short",
              })}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelectedReport(null)}
            className="text-xs text-[#52605b] hover:text-[#0f1f1c] underline cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Map legend */}
      <div className="flex flex-wrap items-center gap-3 text-xs text-[#556560]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#0f1f1c] inline-block" /> Pos KP2C
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#eab308] inline-block" /> Semata kaki
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#ea580c] inline-block" /> Selutut
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#dc2626] inline-block" /> Sepinggang
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#7f1d1d] inline-block" /> &gt; Pinggang
        </span>
      </div>
    </div>
  );
}
