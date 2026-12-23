"use client";

import { useState, type ReactNode } from "react";
import { ALERT_LABEL, STATION_META } from "@/lib/flood";
import type { AlertLevel } from "@/lib/types";

export interface ChartPoint {
  label: string;
  cileungsi: number | null;
  cikeas: number | null;
  p2c: number | null;
  levels?: Partial<Record<"cileungsi" | "cikeas" | "p2c", AlertLevel>>;
}

interface ImpactChartProps {
  points: ChartPoint[];
  projectedP2CPeakCm: number;
  showProjection?: boolean;
  headerAction?: ReactNode;
}

const P2C_RANGE_LABEL: Record<AlertLevel, string> = {
  NORMAL: "≤ 350 cm",
  SIAGA_3: "351–450 cm",
  SIAGA_2: "451–550 cm",
  SIAGA_1: "> 550 cm",
};

function levelTextColor(level: AlertLevel | null, isAboveNormal: boolean): string {
  if (level === "SIAGA_1") return "text-[#b91c1c]";
  if (level === "SIAGA_2") return "text-[#c2410c]";
  if (level === "SIAGA_3") return "text-[#b45309]";
  if (level === "NORMAL") return "text-[#2F6B66]";
  return isAboveNormal ? "text-[#b45309]" : "text-[#556560]";
}

function getStationStatusInfo(
  stationId: "cileungsi" | "cikeas" | "p2c",
  value: number | null,
  explicitLevel: AlertLevel | undefined,
  isFuture: boolean
): { statusText: string; detailSubtext: string; colorClass: string } {
  const limit = STATION_META[stationId].normalLimitCm;
  if (value === null) {
    return {
      statusText: "–",
      detailSubtext: `Belum ada data · batas ${limit} cm`,
      colorClass: "text-[#64746f]",
    };
  }

  if (isFuture && stationId === "p2c") {
    const isAbove = value > limit;
    return {
      statusText: "Proyeksi",
      detailSubtext: isAbove
        ? `Di atas batas normal · batas ${limit} cm`
        : `Di bawah batas normal · batas ${limit} cm`,
      colorClass: isAbove ? "text-[#c2410c]" : "text-[#2F6B66]",
    };
  }

  if (explicitLevel) {
    const sub =
      stationId === "p2c"
        ? `${ALERT_LABEL[explicitLevel]} · ${P2C_RANGE_LABEL[explicitLevel]}`
        : `${ALERT_LABEL[explicitLevel]} · batas ${limit} cm`;
    return {
      statusText: ALERT_LABEL[explicitLevel],
      detailSubtext: sub,
      colorClass: levelTextColor(explicitLevel, false),
    };
  }

  const isAbove = value > limit;
  const statusText = isAbove ? "Di atas batas normal" : "Di bawah batas normal";
  return {
    statusText,
    detailSubtext: `${statusText} · batas ${limit} cm`,
    colorClass: levelTextColor(null, isAbove),
  };
}

/**
 * Builds segmented SVG path strings so `null` gaps break the line
 * instead of drawing missing readings as 0.
 */
function buildSegmentedPath(
  values: Array<number | null>,
  xAt: (i: number) => number,
  yAt: (v: number) => number
): string {
  const segments: string[] = [];
  let inSegment = false;

  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v === null || !Number.isFinite(v)) {
      inSegment = false;
      continue;
    }
    const cmd = inSegment ? "L" : "M";
    segments.push(`${cmd} ${xAt(i).toFixed(1)} ${yAt(v).toFixed(1)}`);
    inSegment = true;
  }

  return segments.join(" ");
}

export default function ImpactChart({
  points,
  projectedP2CPeakCm,
  showProjection = true,
  headerAction,
}: ImpactChartProps) {
  const width = 640;
  const height = 276;
  const padL = 42;
  const padR = 16;
  const padT = 22;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxY = 700;

  const safePoints: ChartPoint[] = points;
  const last = safePoints.length > 0 ? safePoints[safePoints.length - 1] : null;
  const nowIdx = Math.max(0, safePoints.length - 1);

  const canProject =
    showProjection && last !== null && last.p2c !== null && Number.isFinite(projectedP2CPeakCm);

  const futurePoints = canProject
    ? (() => {
        const baseP2c = last.p2c as number;
        const delta = projectedP2CPeakCm - baseP2c;
        return [
          { label: "+1j", p2c: Math.round(baseP2c + delta * 0.18) },
          { label: "+2j", p2c: Math.round(baseP2c + delta * 0.45) },
          { label: "+3j", p2c: Math.round(baseP2c + delta * 0.78) },
          { label: "+4j", p2c: projectedP2CPeakCm },
        ];
      })()
    : [];

  const allSlots = [
    ...safePoints.map((p) => ({
      label: p.label,
      isFuture: false,
      cileungsi: p.cileungsi,
      cikeas: p.cikeas,
      p2c: p.p2c,
      levels: p.levels ?? {},
    })),
    ...futurePoints.map((fp) => ({
      label: fp.label,
      isFuture: true,
      cileungsi: null as number | null,
      cikeas: null as number | null,
      p2c: fp.p2c as number | null,
      levels: {} as Partial<Record<"cileungsi" | "cikeas" | "p2c", AlertLevel>>,
    })),
  ];

  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const inspectedIdx =
    allSlots.length === 0
      ? 0
      : activeIdx !== null && activeIdx < allSlots.length
      ? activeIdx
      : nowIdx;
  const inspected = allSlots[inspectedIdx] ?? null;

  const totalSlots = Math.max(2, allSlots.length);
  const xAt = (i: number) =>
    allSlots.length === 1
      ? padL + plotW * 0.15
      : padL + (i / (totalSlots - 1)) * plotW;
  const yAt = (v: number) =>
    padT + plotH - (Math.min(maxY, Math.max(0, v)) / maxY) * plotH;

  const cilPath = buildSegmentedPath(
    safePoints.map((p) => p.cileungsi),
    xAt,
    yAt
  );
  const cikPath = buildSegmentedPath(
    safePoints.map((p) => p.cikeas),
    xAt,
    yAt
  );
  const p2cPath = buildSegmentedPath(
    safePoints.map((p) => p.p2c),
    xAt,
    yAt
  );

  const projPath =
    canProject && last && last.p2c !== null
      ? [
          { i: nowIdx, v: last.p2c },
          ...futurePoints.map((fp, idx) => ({ i: nowIdx + idx + 1, v: fp.p2c })),
        ]
          .map(
            (pt, idx) =>
              `${idx === 0 ? "M" : "L"} ${xAt(pt.i).toFixed(1)} ${yAt(pt.v).toFixed(1)}`
          )
          .join(" ")
      : "";

  function selectClosestSlot(clientX: number, svgEl: SVGSVGElement | null) {
    if (!svgEl || allSlots.length === 0) return;
    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((clientX - rect.left) / rect.width) * width;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < allSlots.length; i++) {
      const dist = Math.abs(xAt(i) - svgX);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    setActiveIdx(bestIdx);
  }

  const p2cSummary = inspected
    ? getStationStatusInfo("p2c", inspected.p2c, inspected.levels.p2c, inspected.isFuture)
    : null;

  const panelHeaderRight = (() => {
    if (!inspected || !p2cSummary) return { text: "–", color: "text-[#64746f]" };
    if (inspected.isFuture) {
      return { text: `Proyeksi P2C`, color: "text-[#c2410c]" };
    }
    if (inspected.levels.p2c) {
      return {
        text: `${ALERT_LABEL[inspected.levels.p2c]} di P2C`,
        color: levelTextColor(inspected.levels.p2c, false),
      };
    }
    if (inspected.p2c === null) {
      return { text: "–", color: "text-[#64746f]" };
    }
    return {
      text: p2cSummary.statusText,
      color: p2cSummary.colorClass,
    };
  })();

  const detailRows: Array<{
    id: "cileungsi" | "cikeas" | "p2c";
    name: string;
    barColor: string;
    valueColor: string;
    value: number | null;
    explicitLevel: AlertLevel | undefined;
  }> = [
    {
      id: "cileungsi",
      name: "Hulu Cileungsi",
      barColor: "#0d6e6e",
      valueColor: "text-[#0d6e6e]",
      value: inspected?.cileungsi ?? null,
      explicitLevel: inspected?.levels.cileungsi,
    },
    {
      id: "cikeas",
      name: "Hulu Cikeas",
      barColor: "#3b5b92",
      valueColor: "text-[#3b5b92]",
      value: inspected?.cikeas ?? null,
      explicitLevel: inspected?.levels.cikeas,
    },
    {
      id: "p2c",
      name: "Pertemuan Cileungsi–Cikeas (P2C)",
      barColor: "#c2410c",
      valueColor: "text-[#c2410c]",
      value: inspected?.p2c ?? null,
      explicitLevel: inspected?.levels.p2c,
    },
  ];

  return (
    <div className="space-y-3">
      {/* CHART CARD */}
      <section className="rounded-xl border border-[#dde3de] bg-white p-4 space-y-2.5 shadow-[0_1px_2px_rgba(15,31,28,0.04)]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-bold text-[#0f1f1c]">
            Tinggi muka air (cm)
          </h2>
          {headerAction}
        </div>

        <div className="w-full">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto block select-none touch-manipulation cursor-crosshair"
            role="img"
            aria-label="Grafik pergerakan per jam Hulu Cileungsi, Hulu Cikeas, dan Pertemuan Cileungsi–Cikeas (P2C)"
            onClick={(e) => selectClosestSlot(e.clientX, e.currentTarget)}
            onPointerMove={(e) => {
              if (e.pointerType === "mouse" && e.buttons === 0) return;
              selectClosestSlot(e.clientX, e.currentTarget);
            }}
          >
            {/* Horizontal grid & Y labels */}
            {[0, 150, 350, 450, 550, 700].map((val) => {
              const y = yAt(val);
              const isSiaga1 = val === 550;
              const isSiaga2 = val === 450;
              const isNormal = val === 350;
              return (
                <g key={val}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={width - padR}
                    y2={y}
                    stroke={
                      isSiaga1
                        ? "#d95c5c"
                        : isSiaga2
                        ? "#d99b43"
                        : isNormal
                        ? "#6ca586"
                        : "#e5eae6"
                    }
                    strokeWidth={isSiaga1 ? 1.5 : 1}
                    strokeDasharray={isSiaga1 || val === 0 || val === 700 ? "0" : "4 4"}
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    fontSize="12"
                    fill="#64746f"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {/* X-axis tick labels */}
            {allSlots.map((slot, i) => {
              if (slot.isFuture) return null;
              const isEdge = i === 0 || i === nowIdx;
              const step = Math.max(1, Math.ceil(safePoints.length / 5));
              const showLabel =
                safePoints.length <= 5 || isEdge || i % step === 0;
              if (!showLabel) return null;
              return (
                <text
                  key={`${slot.label}-${i}`}
                  x={xAt(i)}
                  y={height - 10}
                  textAnchor={i === 0 ? "start" : i === allSlots.length - 1 ? "end" : "middle"}
                  fontSize="12"
                  fontWeight={i === inspectedIdx ? "700" : "400"}
                  fill={i === inspectedIdx ? "#0f1f1c" : "#64746f"}
                >
                  {slot.label}
                </text>
              );
            })}

            {/* Active vertical crosshair line */}
            {inspected && (
              <line
                x1={xAt(inspectedIdx)}
                y1={padT}
                x2={xAt(inspectedIdx)}
                y2={padT + plotH}
                stroke="#0f1f1c"
                strokeWidth="1.5"
                opacity="0.82"
              />
            )}

            {/* Historical lines (segmented so null values are NOT drawn as 0) */}
            {cilPath && (
              <path
                d={cilPath}
                fill="none"
                stroke="#0d6e6e"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {cikPath && (
              <path
                d={cikPath}
                fill="none"
                stroke="#3b5b92"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {p2cPath && (
              <path
                d={p2cPath}
                fill="none"
                stroke="#c2410c"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Projection dashed line */}
            {projPath && (
              <>
                <path
                  d={projPath}
                  fill="none"
                  stroke={projectedP2CPeakCm > 550 ? "#b91c1c" : "#c2410c"}
                  strokeWidth="2.6"
                  strokeDasharray="5 4"
                  strokeLinecap="round"
                />
                <text
                  x={xAt(allSlots.length - 1)}
                  y={Math.max(padT + 14, yAt(projectedP2CPeakCm) - 10)}
                  textAnchor="end"
                  fontSize="12"
                  fill="#64746f"
                >
                  Proyeksi
                </text>
              </>
            )}

            {/* Highlight dots ONLY on active/selected hour (and skip null values!) */}
            {inspected && !inspected.isFuture && (
              <g>
                {inspected.cileungsi !== null && (
                  <circle
                    cx={xAt(inspectedIdx)}
                    cy={yAt(inspected.cileungsi)}
                    r={6.5}
                    fill="#ffffff"
                    stroke="#0d6e6e"
                    strokeWidth={3}
                  />
                )}
                {inspected.cikeas !== null && (
                  <circle
                    cx={xAt(inspectedIdx)}
                    cy={yAt(inspected.cikeas)}
                    r={6.5}
                    fill="#ffffff"
                    stroke="#3b5b92"
                    strokeWidth={3}
                  />
                )}
                {inspected.p2c !== null && (
                  <circle
                    cx={xAt(inspectedIdx)}
                    cy={yAt(inspected.p2c)}
                    r={6.5}
                    fill="#ffffff"
                    stroke="#c2410c"
                    strokeWidth={3}
                  />
                )}
              </g>
            )}

            {inspected && inspected.isFuture && inspected.p2c !== null && (
              <circle
                cx={xAt(inspectedIdx)}
                cy={yAt(inspected.p2c)}
                r={6.5}
                fill="#ffffff"
                stroke={inspected.p2c > 550 ? "#b91c1c" : "#c2410c"}
                strokeWidth={3}
              />
            )}

            {/* Single-point visual dots when a day only has 1 timestamp */}
            {safePoints.length === 1 && !inspected?.isFuture && (
              <g>
                {safePoints[0].cileungsi !== null && (
                  <circle
                    cx={xAt(0)}
                    cy={yAt(safePoints[0].cileungsi)}
                    r={6.5}
                    fill="#ffffff"
                    stroke="#0d6e6e"
                    strokeWidth={3}
                  />
                )}
                {safePoints[0].cikeas !== null && (
                  <circle
                    cx={xAt(0)}
                    cy={yAt(safePoints[0].cikeas)}
                    r={6.5}
                    fill="#ffffff"
                    stroke="#3b5b92"
                    strokeWidth={3}
                  />
                )}
                {safePoints[0].p2c !== null && (
                  <circle
                    cx={xAt(0)}
                    cy={yAt(safePoints[0].p2c)}
                    r={6.5}
                    fill="#ffffff"
                    stroke="#c2410c"
                    strokeWidth={3}
                  />
                )}
              </g>
            )}
          </svg>
        </div>

        <p className="text-xs text-[#64746f] leading-relaxed">
          Ketuk grafik untuk lihat detail per jam. Garis merah: Siaga 1 P2C.
        </p>
      </section>

      {/* DETAIL PANEL CARD BELOW CHART */}
      <section className="rounded-xl border border-[#dde3de] bg-white p-4 space-y-2.5 shadow-[0_1px_2px_rgba(15,31,28,0.04)]">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#eef2ee]">
          <span className="text-[15px] font-bold text-[#0f1f1c] tabular-nums">
            {inspected
              ? inspected.isFuture
                ? `Proyeksi ${inspected.label}`
                : `Pukul ${inspected.label}`
              : "Belum ada data"}
          </span>
          <span className={`text-sm font-bold ${panelHeaderRight.color}`}>
            {panelHeaderRight.text}
          </span>
        </div>

        <div className="divide-y divide-[#eef2ee]">
          {detailRows.map((row) => {
            const info = getStationStatusInfo(
              row.id,
              row.value,
              row.explicitLevel,
              Boolean(inspected?.isFuture)
            );
            return (
              <div
                key={row.id}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-stretch gap-3 min-w-0">
                  <span
                    className="w-1 rounded-full shrink-0"
                    style={{ backgroundColor: row.barColor }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="text-[14px] font-bold text-[#0f1f1c] leading-snug">
                      {row.name}
                    </div>
                    <div className="text-xs text-[#556560] leading-snug mt-0.5">
                      {info.detailSubtext}
                    </div>
                  </div>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  {row.value !== null ? (
                    <span className="inline-flex items-baseline gap-1">
                      <span className={`text-[22px] font-bold leading-none ${row.valueColor}`}>
                        {row.value}
                      </span>
                      <span className="text-xs text-[#556560] font-medium">cm</span>
                    </span>
                  ) : (
                    <span className="text-lg font-semibold text-[#64746f]">–</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
