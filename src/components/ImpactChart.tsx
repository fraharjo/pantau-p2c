"use client";

import { useState } from "react";
import { ALERT_LABEL, classifyP2CLevel } from "@/lib/flood";

export interface ChartPoint {
  label: string;
  cileungsi: number;
  cikeas: number;
  p2c: number;
}

interface ImpactChartProps {
  points: ChartPoint[];
  projectedP2CPeakCm: number;
}

export default function ImpactChart({
  points,
  projectedP2CPeakCm,
}: ImpactChartProps) {
  const width = 640;
  const height = 300;
  const padL = 46;
  const padR = 24;
  const padT = 24;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxY = 720;

  const safePoints: ChartPoint[] =
    points.length > 0
      ? points
      : [{ label: "Sekarang", cileungsi: 50, cikeas: 140, p2c: 170 }];

  const last = safePoints[safePoints.length - 1];
  const nowIdx = safePoints.length - 1;

  // 4-step hourly projection reflecting river travel time (Cikeas 2-3j, Cileungsi 3-4j)
  const delta = projectedP2CPeakCm - last.p2c;
  const futurePoints = [
    { label: "+1j", p2c: Math.round(last.p2c + delta * 0.18) },
    { label: "+2j", p2c: Math.round(last.p2c + delta * 0.45) },
    { label: "+3j", p2c: Math.round(last.p2c + delta * 0.78) },
    { label: "+4j", p2c: projectedP2CPeakCm },
  ];

  const allSlots = [
    ...safePoints.map((p) => ({
      label: p.label,
      isFuture: false,
      cileungsi: p.cileungsi as number | null,
      cikeas: p.cikeas as number | null,
      p2c: p.p2c,
    })),
    ...futurePoints.map((fp) => ({
      label: fp.label,
      isFuture: true,
      cileungsi: null as number | null,
      cikeas: null as number | null,
      p2c: fp.p2c,
    })),
  ];

  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const inspectedIdx =
    activeIdx !== null && activeIdx < allSlots.length ? activeIdx : nowIdx;
  const inspected = allSlots[inspectedIdx];
  const inspectedLevel = classifyP2CLevel(inspected.p2c);

  const totalSlots = Math.max(2, allSlots.length);
  const xAt = (i: number) => padL + (i / (totalSlots - 1)) * plotW;
  const yAt = (v: number) =>
    padT + plotH - (Math.min(maxY, Math.max(0, v)) / maxY) * plotH;

  const toPath = (arr: number[]) =>
    arr
      .map(
        (v, i) =>
          `${i === 0 ? "M" : "L"} ${xAt(i).toFixed(1)} ${yAt(v).toFixed(1)}`
      )
      .join(" ");

  const projPath = [
    { i: nowIdx, v: last.p2c },
    ...futurePoints.map((fp, idx) => ({ i: nowIdx + idx + 1, v: fp.p2c })),
  ]
    .map(
      (pt, idx) =>
        `${idx === 0 ? "M" : "L"} ${xAt(pt.i).toFixed(1)} ${yAt(pt.v).toFixed(1)}`
    )
    .join(" ");

  const y550 = yAt(550);
  const y450 = yAt(450);
  const y350 = yAt(350);
  const peakX = xAt(allSlots.length - 1);
  const peakY = yAt(projectedP2CPeakCm);

  return (
    <div className="space-y-2.5">
      {/* Live Readout Strip (updates on hover / tap any hour) */}
      <div className="rounded-lg border border-[#e2e8e4] bg-[#f8faf8] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-mono font-bold text-[#0f1f1c]">
            {inspected.isFuture ? `Prediksi ${inspected.label}` : `Jam ${inspected.label}`}
          </span>
          <span
            className={`px-1.5 py-0.5 rounded font-semibold ${
              inspectedLevel === "SIAGA_1"
                ? "bg-[#fef2f2] text-[#991b1b]"
                : inspectedLevel === "SIAGA_2" || inspectedLevel === "SIAGA_3"
                ? "bg-[#fffbeb] text-[#92400e]"
                : "bg-[#ecfdf5] text-[#166534]"
            }`}
          >
            {ALERT_LABEL[inspectedLevel]}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
          {inspected.cileungsi !== null && (
            <span className="text-[#0d6e6e]">
              Cil: <strong>{inspected.cileungsi}</strong> cm
            </span>
          )}
          {inspected.cikeas !== null && (
            <span className="text-[#3b5b92]">
              Cik: <strong>{inspected.cikeas}</strong> cm
            </span>
          )}
          <span className={inspected.isFuture ? "text-[#b91c1c]" : "text-[#c2410c]"}>
            {inspected.isFuture ? "Est. P2C" : "P2C"}:{" "}
            <strong>{inspected.p2c}</strong> cm
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[320px] select-none"
          role="img"
          aria-label="Grafik pergerakan per jam Hulu Cileungsi, Hulu Cikeas, dan proyeksi P2C"
          onMouseLeave={() => setActiveIdx(null)}
        >
          {/* Soft risk bands */}
          <rect
            x={padL}
            y={padT}
            width={plotW}
            height={Math.max(0, y550 - padT)}
            fill="#fee2e2"
            opacity="0.68"
          />
          <rect
            x={padL}
            y={y550}
            width={plotW}
            height={Math.max(0, y350 - y550)}
            fill="#fef3c7"
            opacity="0.52"
          />

          {/* Subtle future projection zone */}
          <rect
            x={xAt(nowIdx)}
            y={padT}
            width={Math.max(0, width - padR - xAt(nowIdx))}
            height={plotH}
            fill="#0d6e6e"
            opacity="0.045"
          />

          {[0, 150, 350, 450, 550, 700].map((val) => {
            const y = yAt(val);
            return (
              <g key={val}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="#dce3de"
                  strokeWidth="1"
                  strokeDasharray={val === 550 ? "0" : "3 3"}
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="#5c6b66"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {/* X-axis tick labels */}
          {allSlots.map((slot, i) => {
            const isEdge = i === 0 || i === nowIdx || i === allSlots.length - 1;
            const showLabel =
              allSlots.length <= 9 || isEdge || slot.isFuture || i % 2 === 0;
            if (!showLabel) return null;
            return (
              <text
                key={`${slot.label}-${i}`}
                x={xAt(i)}
                y={height - 10}
                textAnchor="middle"
                fontSize="11"
                fontWeight={i === inspectedIdx || slot.isFuture ? "600" : "400"}
                fill={slot.isFuture ? "#0d6e6e" : i === inspectedIdx ? "#0f1f1c" : "#5c6b66"}
              >
                {slot.label}
              </text>
            );
          })}

          {/* Current reading divider */}
          <line
            x1={xAt(nowIdx)}
            y1={padT}
            x2={xAt(nowIdx)}
            y2={padT + plotH}
            stroke="#64746f"
            strokeWidth="1.2"
            strokeDasharray="4 4"
          />
          <text
            x={xAt(nowIdx) + 4}
            y={padT + 12}
            textAnchor="start"
            fontSize="10"
            fontWeight="600"
            fill="#0d6e6e"
          >
            Prediksi →
          </text>

          {/* Threshold lines (labels on left so right projection stays uncluttered) */}
          <line
            x1={padL}
            y1={y550}
            x2={width - padR}
            y2={y550}
            stroke="#b91c1c"
            strokeWidth="1.75"
          />
          <text
            x={padL + 6}
            y={y550 - 6}
            textAnchor="start"
            fontSize="11"
            fontWeight="700"
            fill="#991b1b"
          >
            Siaga 1 · Max 550 cm
          </text>

          <line
            x1={padL}
            y1={y450}
            x2={width - padR}
            y2={y450}
            stroke="#d97706"
            strokeWidth="1"
            strokeDasharray="4 4"
            opacity="0.7"
          />

          <line
            x1={padL}
            y1={y350}
            x2={width - padR}
            y2={y350}
            stroke="#15803d"
            strokeWidth="1.25"
            strokeDasharray="4 3"
          />
          <text
            x={padL + 6}
            y={y350 - 6}
            textAnchor="start"
            fontSize="11"
            fill="#166534"
          >
            Batas Normal P2C (350 cm)
          </text>

          {/* Active hover/tap crosshair */}
          <line
            x1={xAt(inspectedIdx)}
            y1={padT}
            x2={xAt(inspectedIdx)}
            y2={padT + plotH}
            stroke="#0f1f1c"
            strokeWidth="1"
            opacity="0.25"
          />

          {/* Historical lines */}
          <path
            d={toPath(safePoints.map((p) => p.cileungsi))}
            fill="none"
            stroke="#0d6e6e"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={toPath(safePoints.map((p) => p.cikeas))}
            fill="none"
            stroke="#3b5b92"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={toPath(safePoints.map((p) => p.p2c))}
            fill="none"
            stroke="#c2410c"
            strokeWidth="2.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Projected P2C curve */}
          <path
            d={projPath}
            fill="none"
            stroke={projectedP2CPeakCm > 550 ? "#b91c1c" : "#c2410c"}
            strokeWidth="2.75"
            strokeDasharray="6 4"
            strokeLinecap="round"
          />

          {/* Dots on EVERY actual hour */}
          {safePoints.map((p, i) => {
            const active = i === inspectedIdx;
            return (
              <g key={`dot-${i}`}>
                <circle
                  cx={xAt(i)}
                  cy={yAt(p.cileungsi)}
                  r={active ? 5 : 3}
                  fill="#ffffff"
                  stroke="#0d6e6e"
                  strokeWidth={active ? 2.5 : 1.75}
                />
                <circle
                  cx={xAt(i)}
                  cy={yAt(p.cikeas)}
                  r={active ? 5 : 3}
                  fill="#ffffff"
                  stroke="#3b5b92"
                  strokeWidth={active ? 2.5 : 1.75}
                />
                <circle
                  cx={xAt(i)}
                  cy={yAt(p.p2c)}
                  r={active ? 5.5 : 3.2}
                  fill="#c2410c"
                  stroke={active ? "#ffffff" : "none"}
                  strokeWidth="1.5"
                />
              </g>
            );
          })}

          {/* Dots on EVERY projected hour */}
          {futurePoints.map((fp, idx) => {
            const slotIdx = nowIdx + idx + 1;
            const active = slotIdx === inspectedIdx;
            return (
              <circle
                key={`fp-${idx}`}
                cx={xAt(slotIdx)}
                cy={yAt(fp.p2c)}
                r={active ? 6 : 3.8}
                fill={fp.p2c > 550 ? "#b91c1c" : "#c2410c"}
                stroke="#ffffff"
                strokeWidth="1.5"
              />
            );
          })}

          {/* Peak badge */}
          <rect
            x={peakX - 96}
            y={Math.min(padT + plotH - 22, Math.max(padT + 2, peakY + 8))}
            width="90"
            height="20"
            rx="4"
            fill="#ffffff"
            opacity="0.94"
            stroke="#e2e8f0"
            strokeWidth="1"
          />
          <text
            x={peakX - 12}
            y={Math.min(padT + plotH - 8, Math.max(padT + 16, peakY + 22))}
            textAnchor="end"
            fontSize="11"
            fontWeight="700"
            fill={projectedP2CPeakCm > 550 ? "#991b1b" : "#9a3412"}
          >
            Est. {projectedP2CPeakCm} cm
          </text>

          {/* Invisible hit zones for smooth hover & tap scrubbing */}
          {allSlots.map((_, i) => {
            const stepW = plotW / Math.max(1, totalSlots - 1);
            return (
              <rect
                key={`hit-${i}`}
                x={xAt(i) - stepW / 2}
                y={padT}
                width={stepW}
                height={plotH + padB}
                fill="transparent"
                className="cursor-crosshair"
                onMouseEnter={() => setActiveIdx(i)}
                onClick={() => setActiveIdx(i)}
              />
            );
          })}
        </svg>
      </div>

      <p className="text-[11px] text-[#64746f]">
        Arahkan kursor atau ketuk titik jam pada grafik untuk melihat angka TMA &amp; prediksi tiap jam.
      </p>
    </div>
  );
}
