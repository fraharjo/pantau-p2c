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
  if (level === "SIAGA_1") return "text-[#B3201B]";
  if (level === "SIAGA_2") return "text-[#C25B00]";
  if (level === "SIAGA_3") return "text-[#9A7B00]";
  if (level === "NORMAL") return "text-[#1B7F4B]";
  return isAboveNormal ? "text-[#9A7B00]" : "text-[#556560]";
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
      colorClass: isAbove ? "text-[#C25B00]" : "text-[#1B7F4B]",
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
      const projColor =
        inspected.p2c !== null && inspected.p2c > 550
          ? "text-[#B3201B]"
          : inspected.p2c !== null && inspected.p2c > 450
          ? "text-[#C25B00]"
          : inspected.p2c !== null && inspected.p2c > 350
          ? "text-[#9A7B00]"
          : "text-[#5B3FA0]";
      return { text: `Proyeksi P2C`, color: projColor };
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
      barColor: "#B0367A",
      valueColor: "text-[#B0367A]",
      value: inspected?.cileungsi ?? null,
      explicitLevel: inspected?.levels.cileungsi,
    },
    {
      id: "cikeas",
      name: "Hulu Cikeas",
      barColor: "#475569",
      valueColor: "text-[#475569]",
      value: inspected?.cikeas ?? null,
      explicitLevel: inspected?.levels.cikeas,
    },
    {
      id: "p2c",
      name: "Pertemuan Cileungsi–Cikeas (P2C)",
      barColor: "#5B3FA0",
      valueColor: "text-[#5B3FA0]",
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

        {/* Legend above chart */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-[#14201C]">
          <span className="inline-flex items-center gap-1.5">
            <svg width="22" height="10" aria-hidden="true">
              <line x1="0" y1="5" x2="22" y2="5" stroke="#5B3FA0" strokeWidth="3.5" strokeLinecap="round" />
            </svg>
            P2C
          </span>
          <span className="inline-flex items-center gap-1.5">
            <svg width="22" height="10" aria-hidden="true">
              <line x1="0" y1="5" x2="22" y2="5" stroke="#B0367A" strokeWidth="2" strokeLinecap="round" />
            </svg>
            Cileungsi
          </span>
          <span className="inline-flex items-center gap-1.5">
            <svg width="22" height="10" aria-hidden="true">
              <line x1="0" y1="5" x2="22" y2="5" stroke="#475569" strokeWidth="2" strokeDasharray="5 3" strokeLinecap="round" />
            </svg>
            Cikeas
          </span>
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
            {/* Horizontal grid, Y labels & P2C threshold labels */}
            {[0, 150, 350, 450, 550, 700].map((val) => {
              const y = yAt(val);
              const isSiaga1 = val === 550;
              const isSiaga2 = val === 450;
              const isNormal = val === 350;
              const thresholdLabel = isSiaga1
                ? "550 Siaga 1"
                : isSiaga2
                ? "450 Siaga 3"
                : isNormal
                ? "350 Normal"
                : null;
              const thresholdColor = isSiaga1
                ? "#B3201B"
                : isSiaga2
                ? "#C25B00"
                : "#1B7F4B";
              return (
                <g key={val}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={width - padR}
                    y2={y}
                    stroke={
                      isSiaga1
                        ? "#B3201B"
                        : isSiaga2
                        ? "#E8710A"
                        : isNormal
                        ? "#1B7F4B"
                        : "#e5eae6"
                    }
                    strokeWidth={isSiaga1 ? 1.4 : isSiaga2 || isNormal ? 1.1 : 1}
                    strokeDasharray={isSiaga1 || val === 0 || val === 700 ? "0" : "4 4"}
                    opacity={isSiaga1 ? 0.85 : isSiaga2 || isNormal ? 0.8 : 1}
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
                  {thresholdLabel && (
                    <text
                      x={width - padR - 2}
                      y={y - 5}
                      textAnchor="end"
                      fontSize="11"
                      fontWeight="700"
                      fill={thresholdColor}
                    >
                      {thresholdLabel}
                    </text>
                  )}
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

            {/* Historical lines (distinct color + width + dash for accessibility) */}
            {cilPath && (
              <path
                d={cilPath}
                fill="none"
                stroke="#B0367A"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {cikPath && (
              <path
                d={cikPath}
                fill="none"
                stroke="#475569"
                strokeWidth="2"
                strokeDasharray="5 4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {p2cPath && (
              <path
                d={p2cPath}
                fill="none"
                stroke="#5B3FA0"
                strokeWidth="3.5"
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
                  stroke={
                    projectedP2CPeakCm > 550
                      ? "#B3201B"
                      : projectedP2CPeakCm > 450
                      ? "#E8710A"
                      : projectedP2CPeakCm > 350
                      ? "#F2C200"
                      : "#5B3FA0"
                  }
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

            {/* Distinct markers on EVERY non-null actual hour (larger on selected hour) */}
            {safePoints.map((p, i) => {
              const active = i === inspectedIdx;
              const sqSize = active ? 10 : 6;
              return (
                <g key={`dot-${i}`}>
                  {p.cileungsi !== null && (
                    <circle
                      cx={xAt(i)}
                      cy={yAt(p.cileungsi)}
                      r={active ? 6 : 3.2}
                      fill="#ffffff"
                      stroke="#B0367A"
                      strokeWidth={active ? 2.8 : 1.8}
                    />
                  )}
                  {p.cikeas !== null && (
                    <rect
                      x={xAt(i) - sqSize / 2}
                      y={yAt(p.cikeas) - sqSize / 2}
                      width={sqSize}
                      height={sqSize}
                      rx={1}
                      fill="#ffffff"
                      stroke="#475569"
                      strokeWidth={active ? 2.6 : 1.6}
                    />
                  )}
                  {p.p2c !== null && (
                    <circle
                      cx={xAt(i)}
                      cy={yAt(p.p2c)}
                      r={active ? 6.5 : 3.5}
                      fill={active ? "#ffffff" : "#5B3FA0"}
                      stroke="#5B3FA0"
                      strokeWidth={active ? 3 : 0}
                    />
                  )}
                </g>
              );
            })}

            {/* Dots on EVERY projected hour */}
            {futurePoints.map((fp, idx) => {
              const slotIdx = nowIdx + idx + 1;
              const active = slotIdx === inspectedIdx;
              const strokeColor =
                fp.p2c > 550
                  ? "#B3201B"
                  : fp.p2c > 450
                  ? "#E8710A"
                  : fp.p2c > 350
                  ? "#F2C200"
                  : "#5B3FA0";
              return (
                <circle
                  key={`fp-${idx}`}
                  cx={xAt(slotIdx)}
                  cy={yAt(fp.p2c)}
                  r={active ? 6 : 3.4}
                  fill={active ? "#ffffff" : strokeColor}
                  stroke={active ? strokeColor : "#ffffff"}
                  strokeWidth={active ? 2.8 : 1.4}
                />
              );
            })}
          </svg>
        </div>

        <p className="text-xs text-[#64746f] leading-relaxed">
          Ketuk grafik untuk lihat detail per jam. Garis batas berlaku untuk P2C.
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
