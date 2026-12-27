"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  ALERT_LABEL,
  STATION_META,
  type DailyChartPoint,
  type ProjectedP2CPoint,
} from "@/lib/flood";
import type { AlertLevel, StationId } from "@/lib/types";

export type ChartPoint = DailyChartPoint;

interface ImpactChartProps {
  points: DailyChartPoint[];
  projectedP2CPeakCm: number;
  projectedPoints?: ProjectedP2CPoint[];
  showProjection?: boolean;
  headerAction?: ReactNode;
}

interface SlotItem {
  label: string;
  cileungsi: number | null;
  cikeas: number | null;
  p2c: number | null;
  bekasi: number | null;
  levels: Partial<Record<StationId, AlertLevel>>;
  weather: Partial<Record<StationId, string>>;
  isFuture?: boolean;
}

const P2C_RANGE_TEXT: Record<AlertLevel, string> = {
  NORMAL: "≤ 350 cm",
  SIAGA_3: "351–450 cm",
  SIAGA_2: "451–550 cm",
  SIAGA_1: "> 550 cm",
};

function levelTextColor(level: AlertLevel | null, isAboveNormal: boolean): string {
  if (level === "SIAGA_1") return "text-[#C81E1E]";
  if (level === "SIAGA_2") return "text-[#E56B00]";
  if (level === "SIAGA_3") return "text-[#D99B00]";
  if (level === "NORMAL") return "text-[#168055]";
  return isAboveNormal ? "text-[#D99B00]" : "text-[#5F6B66]";
}

function getStationStatusInfo(
  stationId: StationId,
  value: number | null,
  explicitLevel: AlertLevel | undefined,
  isFuture?: boolean
): {
  statusText: string;
  limitText: string;
  colorClass: string;
} {
  const limit = STATION_META[stationId].normalLimitCm;
  if (isFuture && stationId !== "p2c") {
    return {
      statusText: "Estimasi",
      limitText: `batas ${limit} cm`,
      colorClass: "text-[#5F6B66]",
    };
  }
  if (value === null) {
    return {
      statusText: "Belum update",
      limitText:
        stationId === "bekasi"
          ? "Update setelah Cileungsi / P2C Siaga"
          : `batas ${limit} cm`,
      colorClass: "text-[#5F6B66]",
    };
  }

  const isAbove = value > limit;
  if (explicitLevel) {
    const levelWord = ALERT_LABEL[explicitLevel];
    const limitPart =
      stationId === "p2c" ? P2C_RANGE_TEXT[explicitLevel] : `batas ${limit} cm`;
    return {
      statusText: levelWord,
      limitText: limitPart,
      colorClass: levelTextColor(explicitLevel, isAbove),
    };
  }

  if (stationId === "p2c") {
    const p2cLevel: AlertLevel =
      value > 550 ? "SIAGA_1" : value > 450 ? "SIAGA_2" : value > 350 ? "SIAGA_3" : "NORMAL";
    return {
      statusText: ALERT_LABEL[p2cLevel],
      limitText: P2C_RANGE_TEXT[p2cLevel],
      colorClass: levelTextColor(p2cLevel, isAbove),
    };
  }

  return {
    statusText: isAbove ? "Di atas normal" : "Normal",
    limitText: `batas ${limit} cm`,
    colorClass: isAbove ? "text-[#D99B00]" : "text-[#168055]",
  };
}

function buildSegmentedPath(
  values: Array<number | null>,
  xAt: (i: number) => number,
  yAt: (v: number) => number
): string {
  const parts: string[] = [];
  let penDown = false;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v === null || !Number.isFinite(v)) {
      penDown = false;
      continue;
    }
    const x = xAt(i).toFixed(1);
    const y = yAt(v).toFixed(1);
    parts.push(`${penDown ? "L" : "M"} ${x} ${y}`);
    penDown = true;
  }
  return parts.join(" ");
}

export default function ImpactChart({
  points,
  projectedP2CPeakCm,
  projectedPoints,
  showProjection = true,
  headerAction,
}: ImpactChartProps) {
  const safePoints: DailyChartPoint[] = points;
  const latestActualIdx = Math.max(0, safePoints.length - 1);
  const [activeIdx, setActiveIdx] = useState<number>(latestActualIdx);
  const [visibleSeries, setVisibleSeries] = useState<Record<StationId, boolean>>({
    p2c: true,
    cileungsi: true,
    cikeas: true,
    bekasi: true,
  });

  useEffect(() => {
    setActiveIdx(Math.max(0, safePoints.length - 1));
  }, [safePoints]);

  function toggleSeries(id: StationId) {
    setVisibleSeries((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  const lastP2c =
    [...safePoints].reverse().find((p) => p.p2c !== null)?.p2c ?? 170;

  const futurePoints: Array<{ label: string; p2c: number }> =
    showProjection && safePoints.length > 0
      ? projectedPoints && projectedPoints.length > 0
        ? projectedPoints
        : [
            {
              label: "+1j",
              p2c: Math.round(lastP2c + (projectedP2CPeakCm - lastP2c) * 0.35),
            },
            {
              label: "+2j",
              p2c: Math.round(lastP2c + (projectedP2CPeakCm - lastP2c) * 0.72),
            },
            {
              label: "+3j",
              p2c: projectedP2CPeakCm,
            },
            {
              label: "+4j",
              p2c: Math.round(
                projectedP2CPeakCm - Math.max(0, projectedP2CPeakCm - lastP2c) * 0.12
              ),
            },
          ]
      : [];

  const allSlots: SlotItem[] = [
    ...safePoints.map((p) => ({
      label: p.label,
      cileungsi: p.cileungsi,
      cikeas: p.cikeas,
      p2c: p.p2c,
      bekasi: p.bekasi ?? null,
      levels: p.levels ?? {},
      weather: p.weather ?? {},
      isFuture: false,
    })),
    ...futurePoints.map((fp) => ({
      label: fp.label,
      cileungsi: null,
      cikeas: null,
      p2c: fp.p2c,
      bekasi: null,
      levels: {},
      weather: {},
      isFuture: true,
    })),
  ];

  const width = 360;
  const height = 205;
  const padL = 32;
  const padR = 16;
  const padT = 14;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxY = 700;

  const xAt = (idx: number) =>
    allSlots.length <= 1
      ? padL + plotW / 2
      : padL + (idx / (allSlots.length - 1)) * plotW;

  const yAt = (val: number) =>
    padT + plotH - (Math.max(0, Math.min(maxY, val)) / maxY) * plotH;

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
  const bekPath = buildSegmentedPath(
    safePoints.map((p) => p.bekasi ?? null),
    xAt,
    yAt
  );

  const nowIdx = safePoints.length - 1;
  const projPath =
    futurePoints.length > 0 && nowIdx >= 0
      ? `M ${xAt(nowIdx).toFixed(1)} ${yAt(lastP2c).toFixed(1)} ` +
        futurePoints
          .map(
            (fp, i) =>
              `L ${xAt(nowIdx + i + 1).toFixed(1)} ${yAt(fp.p2c).toFixed(1)}`
          )
          .join(" ")
      : "";

  const inspectedIdx = Math.min(Math.max(0, activeIdx), Math.max(0, allSlots.length - 1));
  const inspected = allSlots[inspectedIdx] ?? null;

  function selectClosestSlot(clientX: number, svgEl: SVGSVGElement) {
    if (allSlots.length === 0) return;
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
    if (!inspected || !p2cSummary) return { text: "–", color: "text-[#5F6B66]" };
    if (inspected.isFuture) {
      const val = inspected.p2c ?? 0;
      const lvl = val > 550 ? "Siaga 1" : val > 450 ? "Siaga 2" : val > 350 ? "Siaga 3" : "Normal";
      const col =
        val > 550
          ? "text-[#C81E1E]"
          : val > 450
          ? "text-[#E56B00]"
          : val > 350
          ? "text-[#D99B00]"
          : "text-[#168055]";
      return { text: `Est. ${lvl} di P2C`, color: col };
    }
    if (inspected.levels.p2c) {
      return {
        text: `${ALERT_LABEL[inspected.levels.p2c]} di P2C`,
        color: levelTextColor(inspected.levels.p2c, false),
      };
    }
    if (inspected.p2c === null) {
      return { text: "–", color: "text-[#5F6B66]" };
    }
    return {
      text: `${p2cSummary.statusText} di P2C`,
      color: p2cSummary.colorClass,
    };
  })();

  const getInspectedStationData = (stationId: StationId) => {
    const directVal = inspected ? inspected[stationId] : null;
    if (directVal !== null) {
      return {
        value: directVal,
        explicitLevel: inspected?.levels[stationId],
        weather: inspected?.weather[stationId] ?? "",
        fallbackTime: null as string | null,
      };
    }
    if (inspected && !inspected.isFuture) {
      const limitIdx = Math.min(inspectedIdx, safePoints.length - 1);
      for (let i = limitIdx; i >= 0; i--) {
        const pt = safePoints[i];
        const v = pt[stationId];
        if (v !== null && v !== undefined) {
          return {
            value: v,
            explicitLevel: pt.levels?.[stationId],
            weather: pt.weather?.[stationId] ?? "",
            fallbackTime: pt.label,
          };
        }
      }
    }
    return {
      value: null as number | null,
      explicitLevel: inspected?.levels[stationId],
      weather: inspected?.weather[stationId] ?? "",
      fallbackTime: null as string | null,
    };
  };

  const cilData = getInspectedStationData("cileungsi");
  const cikData = getInspectedStationData("cikeas");
  const p2cData = getInspectedStationData("p2c");
  const bekData = getInspectedStationData("bekasi");

  const detailRows: Array<{
    id: StationId;
    name: string;
    barColor: string;
    valueColor: string;
    value: number | null;
    explicitLevel: AlertLevel | undefined;
    weather: string;
    fallbackTime: string | null;
  }> = [
    {
      id: "cileungsi",
      name: "Hulu Cileungsi",
      barColor: "#0D9488",
      valueColor:
        (cilData.value ?? 0) > 100 ? "text-[#D97706]" : "text-[#0D9488]",
      value: cilData.value,
      explicitLevel: cilData.explicitLevel,
      weather: cilData.weather,
      fallbackTime: cilData.fallbackTime,
    },
    {
      id: "cikeas",
      name: "Hulu Cikeas",
      barColor: "#6366F1",
      valueColor:
        (cikData.value ?? 0) > 200 ? "text-[#EA580C]" : "text-[#6366F1]",
      value: cikData.value,
      explicitLevel: cikData.explicitLevel,
      weather: cikData.weather,
      fallbackTime: cikData.fallbackTime,
    },
    {
      id: "p2c",
      name: "Pertemuan Cileungsi–Cikeas (P2C)",
      barColor: "#2563EB",
      valueColor:
        (p2cData.value ?? 0) > 350 ? "text-[#D97706]" : "text-[#2563EB]",
      value: p2cData.value,
      explicitLevel: p2cData.explicitLevel,
      weather: p2cData.weather,
      fallbackTime: p2cData.fallbackTime,
    },
    {
      id: "bekasi",
      name: "Bawah Bendung Bekasi",
      barColor: "#0284C7",
      valueColor:
        (bekData.value ?? 0) > 250 ? "text-[#D97706]" : "text-[#0284C7]",
      value: bekData.value,
      explicitLevel: bekData.explicitLevel,
      weather: bekData.weather,
      fallbackTime: bekData.fallbackTime,
    },
  ];

  const projStrokeColor =
    projectedP2CPeakCm > 550
      ? "#EF4444"
      : projectedP2CPeakCm > 450
      ? "#EA580C"
      : projectedP2CPeakCm > 350
      ? "#F59E0B"
      : "#6366F1";

  return (
    <div className="space-y-4">
      {/* CHART CARD — Soft Pastel Glassmorphism */}
      <section className="glass-card rounded-[26px] p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[16px] font-extrabold tracking-tight text-[#171A21]">
            Tinggi muka air (cm)
          </h2>
          {headerAction}
        </div>

        {/* Click-toggle legend for 4 stations */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => toggleSeries("p2c")}
            className={`inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#181D1B] cursor-pointer transition ${
              visibleSeries.p2c ? "" : "opacity-35 line-through"
            }`}
          >
            <span className="w-4 h-[3px] rounded-full bg-chart-p2c" />
            P2C
          </button>
          <button
            type="button"
            onClick={() => toggleSeries("cileungsi")}
            className={`inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#181D1B] cursor-pointer transition ${
              visibleSeries.cileungsi ? "" : "opacity-35 line-through"
            }`}
          >
            <span className="w-4 h-[2.5px] rounded-full bg-chart-cileungsi" />
            Cileungsi
          </button>
          <button
            type="button"
            onClick={() => toggleSeries("cikeas")}
            className={`inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#181D1B] cursor-pointer transition ${
              visibleSeries.cikeas ? "" : "opacity-35 line-through"
            }`}
          >
            <span className="w-4 border-t-[2.5px] border-dashed border-chart-cikeas" />
            Cikeas
          </button>
          <button
            type="button"
            onClick={() => toggleSeries("bekasi")}
            className={`inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#181D1B] cursor-pointer transition ${
              visibleSeries.bekasi ? "" : "opacity-35 line-through"
            }`}
          >
            <span className="w-4 border-t-[2.5px] border-dotted border-chart-bekasi" />
            Bendung Bekasi
          </button>
        </div>

        <div className="relative w-full select-none pt-1">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto overflow-visible touch-manipulation cursor-crosshair"
            role="img"
            aria-label="Grafik pergerakan per jam Hulu Cileungsi, Hulu Cikeas, P2C, dan Bendung Bekasi"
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
                ? "450 Siaga 2"
                : isNormal
                ? "350 Normal"
                : null;
              const thresholdColor = isSiaga1
                ? "#EF4444"
                : isSiaga2
                ? "#F59E0B"
                : "#10B981";
              return (
                <g key={val}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={width - padR}
                    y2={y}
                    stroke={
                      isSiaga1
                        ? "#EF4444"
                        : isSiaga2
                        ? "#F59E0B"
                        : isNormal
                        ? "#10B981"
                        : "#E5EAF2"
                    }
                    strokeWidth={isSiaga1 || isSiaga2 || isNormal ? 1.1 : 1}
                    strokeDasharray={isSiaga1 || isSiaga2 || isNormal ? "3 3" : undefined}
                  />
                  <text
                    x={padL - 6}
                    y={y + 3}
                    textAnchor="end"
                    fontSize="9"
                    fontWeight="500"
                    fill="#7D8E89"
                  >
                    {val}
                  </text>
                  {thresholdLabel && (
                    <text
                      x={width - padR}
                      y={y - 4}
                      textAnchor="end"
                      fontSize="8.5"
                      fontWeight="700"
                      fill={thresholdColor}
                    >
                      {thresholdLabel}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Active vertical crosshair line (soft blue) */}
            {inspected && (
              <line
                x1={xAt(inspectedIdx)}
                y1={padT}
                x2={xAt(inspectedIdx)}
                y2={padT + plotH}
                stroke="#60A5FA"
                strokeWidth="1.4"
                strokeOpacity="0.85"
              />
            )}

            {/* Historical lines */}
            {visibleSeries.bekasi && bekPath && (
              <path
                d={bekPath}
                fill="none"
                stroke="#0284C7"
                strokeWidth="2"
                strokeDasharray="2 3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {visibleSeries.cileungsi && cilPath && (
              <path
                d={cilPath}
                fill="none"
                stroke="#0D9488"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {visibleSeries.cikeas && cikPath && (
              <path
                d={cikPath}
                fill="none"
                stroke="#6366F1"
                strokeWidth="2"
                strokeDasharray="4 3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {visibleSeries.p2c && p2cPath && (
              <path
                d={p2cPath}
                fill="none"
                stroke="#2563EB"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Projection dashed line */}
            {visibleSeries.p2c && projPath && (
              <>
                <path
                  d={projPath}
                  fill="none"
                  stroke={projStrokeColor}
                  strokeWidth="2.4"
                  strokeDasharray="4 3"
                  strokeLinecap="round"
                />
                <text
                  x={xAt(allSlots.length - 1) - 2}
                  y={Math.max(padT + 10, yAt(projectedP2CPeakCm) - 8)}
                  textAnchor="end"
                  fontSize="8.5"
                  fontWeight="700"
                  fill={projStrokeColor}
                >
                  Proyeksi
                </text>
              </>
            )}

            {/* Markers on EVERY non-null actual hour */}
            {safePoints.map((p, i) => {
              const active = i === inspectedIdx;
              const sqSize = active ? 7.5 : 5;
              const bek = p.bekasi ?? null;
              return (
                <g key={`dot-${i}`}>
                  {visibleSeries.bekasi && bek !== null && (
                    <circle
                      cx={xAt(i)}
                      cy={yAt(bek)}
                      r={active ? 4.5 : 2.8}
                      fill="#ffffff"
                      stroke="#0284C7"
                      strokeWidth={active ? 2.4 : 1.7}
                    />
                  )}
                  {visibleSeries.cileungsi && p.cileungsi !== null && (
                    <circle
                      cx={xAt(i)}
                      cy={yAt(p.cileungsi)}
                      r={active ? 4.5 : 2.8}
                      fill="#ffffff"
                      stroke="#0D9488"
                      strokeWidth={active ? 2.4 : 1.7}
                    />
                  )}
                  {visibleSeries.cikeas && p.cikeas !== null && (
                    <rect
                      x={xAt(i) - sqSize / 2}
                      y={yAt(p.cikeas) - sqSize / 2}
                      width={sqSize}
                      height={sqSize}
                      rx={1.2}
                      fill="#ffffff"
                      stroke="#6366F1"
                      strokeWidth={active ? 2.3 : 1.7}
                    />
                  )}
                  {visibleSeries.p2c && p.p2c !== null && (
                    <circle
                      cx={xAt(i)}
                      cy={yAt(p.p2c)}
                      r={active ? 5 : 3}
                      fill={active ? "#2563EB" : "#ffffff"}
                      stroke="#2563EB"
                      strokeWidth={active ? 2.2 : 1.9}
                    />
                  )}
                </g>
              );
            })}

            {/* Markers on EVERY projected hour */}
            {visibleSeries.p2c &&
              futurePoints.map((fp, idx) => {
                const slotIdx = nowIdx + idx + 1;
                const active = slotIdx === inspectedIdx;
                const strokeColor =
                  fp.p2c > 550
                    ? "#EF4444"
                    : fp.p2c > 450
                    ? "#EA580C"
                    : fp.p2c > 350
                    ? "#F59E0B"
                    : "#6366F1";
                return (
                  <circle
                    key={`fp-${idx}`}
                    cx={xAt(slotIdx)}
                    cy={yAt(fp.p2c)}
                    r={active ? 5 : 3}
                    fill={active ? strokeColor : "#ffffff"}
                    stroke={strokeColor}
                    strokeWidth={active ? 2.2 : 1.8}
                  />
                );
              })}

            {/* X-axis tick labels */}
            {allSlots.map((slot, i) => {
              const isEdge = i === 0 || i === nowIdx || i === allSlots.length - 1;
              const step = Math.max(1, Math.ceil(allSlots.length / 5));
              const showLabel = allSlots.length <= 6 || isEdge || i % step === 0;
              if (!showLabel) return null;
              return (
                <text
                  key={`${slot.label}-${i}`}
                  x={xAt(i)}
                  y={height - 6}
                  textAnchor={i === 0 ? "start" : i === allSlots.length - 1 ? "end" : "middle"}
                  fontSize="9"
                  fontWeight={i === inspectedIdx ? "700" : "500"}
                  fill={i === inspectedIdx ? "#2563EB" : "#7D8E89"}
                >
                  {slot.label}
                </text>
              );
            })}
          </svg>
        </div>

        {/* Time Pills Strip */}
        {allSlots.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5 pb-0.5">
            {allSlots.map((slot, idx) => {
              const active = idx === inspectedIdx;
              return (
                <button
                  key={`${slot.label}-${idx}`}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold transition cursor-pointer active:scale-95 ${
                    active
                      ? "bg-brand-primary text-white shadow-[0_4px_12px_-3px_rgba(37,99,235,0.45)]"
                      : "glass-pill text-[#535E72] hover:bg-white/95"
                  }`}
                >
                  {slot.label}
                </button>
              );
            })}
          </div>
        )}

        <p className="text-[11.5px] leading-relaxed text-[#636E82]">
          Ketuk grafik atau jam di atas untuk lihat detail per jam. Garis batas berlaku untuk P2C.
        </p>
      </section>

      {/* DETAIL PANEL CARD BELOW CHART */}
      <section className="glass-card rounded-[26px] p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/75">
          <div className="flex items-center gap-2">
            <h3 className="text-[16px] font-extrabold text-[#171A21] tabular-nums">
              {inspected ? `Pukul ${inspected.label}` : "Belum ada data"}
            </h3>
            {inspected?.isFuture && (
              <span className="text-[10px] font-bold uppercase tracking-wide bg-[#FEF1C7] text-[#92400E] px-2.5 py-0.5 rounded-full">
                Proyeksi
              </span>
            )}
          </div>
          <span className={`text-[12.5px] font-bold ${panelHeaderRight.color}`}>
            {panelHeaderRight.text}
          </span>
        </div>

        <div className="space-y-3.5">
          {detailRows.map((row) => {
            const info = getStationStatusInfo(
              row.id,
              row.value,
              row.explicitLevel,
              Boolean(inspected?.isFuture)
            );
            return (
              <div key={row.id} className="flex items-center justify-between gap-3">
                <div className="flex items-stretch gap-3 min-w-0">
                  <span
                    className="w-1 rounded-full shrink-0"
                    style={{ backgroundColor: row.barColor }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-[14px] font-bold text-[#181D1B] leading-snug">
                      {row.name}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5 text-[11.5px]">
                      <span className={`${info.colorClass} font-semibold`}>
                        {info.statusText}
                      </span>
                      <span className="text-[#A0B0AB]">·</span>
                      <span className="text-[#5F6B66]">
                        {row.fallbackTime
                          ? `Pukul ${row.fallbackTime} · ${info.limitText}`
                          : info.limitText}
                      </span>
                    </div>
                    {row.weather && (
                      <span className="inline-flex items-center mt-1 px-2 py-0.5 rounded-md bg-[#F2F5F4] text-[10.5px] font-medium text-[#5F6B66]">
                        {row.weather}
                      </span>
                    )}
                  </div>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  {row.value !== null ? (
                    <>
                      <span
                        className={`text-[22px] font-extrabold tracking-tight ${row.valueColor}`}
                      >
                        {row.value}
                      </span>
                      <span className="text-[12px] font-semibold text-[#5F6B66] ml-0.5">
                        cm
                      </span>
                    </>
                  ) : (
                    <span className="text-base font-semibold text-[#8A9490]">—</span>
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
