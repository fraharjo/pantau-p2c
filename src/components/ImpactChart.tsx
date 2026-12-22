"use client";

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
  const height = 290;
  const padL = 46;
  const padR = 24;
  const padT = 22;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxY = 700;

  const last = points[points.length - 1] ?? {
    label: "Sekarang",
    cileungsi: 50,
    cikeas: 140,
    p2c: 170,
  };

  const labels = [...points.map((p) => p.label), "+2j", "+4j"];
  const totalSlots = Math.max(2, labels.length);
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

  const nowIdx = points.length - 1;
  const projPath = [
    { i: nowIdx, v: last.p2c },
    { i: nowIdx + 1, v: Math.round((last.p2c + projectedP2CPeakCm) / 2) },
    { i: nowIdx + 2, v: projectedP2CPeakCm },
  ]
    .map(
      (pt, idx) =>
        `${idx === 0 ? "M" : "L"} ${xAt(pt.i).toFixed(1)} ${yAt(pt.v).toFixed(1)}`
    )
    .join(" ");

  const y550 = yAt(550);
  const y450 = yAt(450);
  const y350 = yAt(350);
  const peakX = xAt(nowIdx + 2);
  const peakY = yAt(projectedP2CPeakCm);

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto min-w-[320px]"
        role="img"
        aria-label="Grafik perbandingan TMA Hulu Cileungsi, Hulu Cikeas, dan P2C"
      >
        {/* Soft flood risk bands */}
        <rect
          x={padL}
          y={padT}
          width={plotW}
          height={Math.max(0, y550 - padT)}
          fill="#fee2e2"
          opacity="0.7"
        />
        <rect
          x={padL}
          y={y550}
          width={plotW}
          height={Math.max(0, y350 - y550)}
          fill="#fef3c7"
          opacity="0.55"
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
                fontSize="12"
                fill="#5c6b66"
              >
                {val}
              </text>
            </g>
          );
        })}

        {labels.map((lbl, i) => {
          const isProjected = i > nowIdx;
          const isEdge = i === 0 || i === nowIdx || i === labels.length - 1;
          const showLabel =
            labels.length <= 7 || isEdge || isProjected || i % 2 === 0;
          if (!showLabel) return null;
          return (
            <text
              key={`${lbl}-${i}`}
              x={xAt(i)}
              y={height - 10}
              textAnchor="middle"
              fontSize="11"
              fontWeight={isProjected ? "600" : "400"}
              fill={isProjected ? "#0d6e6e" : "#5c6b66"}
            >
              {lbl}
            </text>
          );
        })}

        {/* Current reading divider */}
        <line
          x1={xAt(nowIdx)}
          y1={padT}
          x2={xAt(nowIdx)}
          y2={padT + plotH}
          stroke="#94a39d"
          strokeWidth="1"
          strokeDasharray="4 4"
        />

        {/* Siaga 1 max flood threshold */}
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

        {/* Siaga 2 reference */}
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

        {/* Normal limit P2C */}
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

        {/* Series: Hulu Cileungsi (river teal), Hulu Cikeas (slate blue), P2C (amber/terracotta) */}
        <path
          d={toPath(points.map((p) => p.cileungsi))}
          fill="none"
          stroke="#0d6e6e"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={toPath(points.map((p) => p.cikeas))}
          fill="none"
          stroke="#3b5b92"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={toPath(points.map((p) => p.p2c))}
          fill="none"
          stroke="#c2410c"
          strokeWidth="3"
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

        {/* Latest observed points */}
        <circle cx={xAt(nowIdx)} cy={yAt(last.cileungsi)} r="4" fill="#ffffff" stroke="#0d6e6e" strokeWidth="2.25" />
        <circle cx={xAt(nowIdx)} cy={yAt(last.cikeas)} r="4" fill="#ffffff" stroke="#3b5b92" strokeWidth="2.25" />
        <circle cx={xAt(nowIdx)} cy={yAt(last.p2c)} r="4.5" fill="#c2410c" />

        {/* Projection peak marker with crisp pill background */}
        <circle
          cx={peakX}
          cy={peakY}
          r="5"
          fill={projectedP2CPeakCm > 550 ? "#b91c1c" : "#c2410c"}
        />
        <rect
          x={peakX - 96}
          y={Math.max(padT + 2, peakY + 8)}
          width="90"
          height="20"
          rx="4"
          fill="#ffffff"
          opacity="0.92"
          stroke="#e2e8f0"
          strokeWidth="1"
        />
        <text
          x={peakX - 12}
          y={Math.max(padT + 16, peakY + 22)}
          textAnchor="end"
          fontSize="11"
          fontWeight="700"
          fill={projectedP2CPeakCm > 550 ? "#991b1b" : "#9a3412"}
        >
          Est. {projectedP2CPeakCm} cm
        </text>
      </svg>
    </div>
  );
}
