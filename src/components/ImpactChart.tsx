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
  const padT = 20;
  const padB = 32;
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
        <rect
          x={padL}
          y={padT}
          width={plotW}
          height={Math.max(0, y550 - padT)}
          fill="#ef4444"
          opacity="0.14"
        />
        <rect
          x={padL}
          y={y550}
          width={plotW}
          height={Math.max(0, y350 - y550)}
          fill="#f59e0b"
          opacity="0.09"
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
                stroke="#334155"
                strokeWidth="1"
                strokeDasharray={val === 550 ? "0" : "3 3"}
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="12"
                fill="#94a3b8"
              >
                {val}
              </text>
            </g>
          );
        })}

        {labels.map((lbl, i) => (
          <text
            key={`${lbl}-${i}`}
            x={xAt(i)}
            y={height - 8}
            textAnchor="middle"
            fontSize="12"
            fill={i > nowIdx ? "#38bdf8" : "#94a3b8"}
          >
            {lbl}
          </text>
        ))}

        <line
          x1={xAt(nowIdx)}
          y1={padT}
          x2={xAt(nowIdx)}
          y2={padT + plotH}
          stroke="#64748b"
          strokeWidth="1"
          strokeDasharray="4 4"
        />

        <line
          x1={padL}
          y1={y550}
          x2={width - padR}
          y2={y550}
          stroke="#ef4444"
          strokeWidth="2"
        />
        <text
          x={width - padR - 4}
          y={y550 - 6}
          textAnchor="end"
          fontSize="12"
          fontWeight="700"
          fill="#f87171"
        >
          MAX BANJIR 550 cm (Siaga 1)
        </text>

        <line
          x1={padL}
          y1={y450}
          x2={width - padR}
          y2={y450}
          stroke="#f59e0b"
          strokeWidth="1"
          strokeDasharray="4 4"
          opacity="0.7"
        />
        <line
          x1={padL}
          y1={y350}
          x2={width - padR}
          y2={y350}
          stroke="#10b981"
          strokeWidth="1.2"
          strokeDasharray="4 4"
        />
        <text
          x={width - padR - 4}
          y={y350 - 6}
          textAnchor="end"
          fontSize="12"
          fill="#34d399"
        >
          Batas Normal P2C (350 cm)
        </text>

        <path
          d={toPath(points.map((p) => p.cileungsi))}
          fill="none"
          stroke="#38bdf8"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={toPath(points.map((p) => p.cikeas))}
          fill="none"
          stroke="#a78bfa"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={toPath(points.map((p) => p.p2c))}
          fill="none"
          stroke="#f59e0b"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <path
          d={projPath}
          fill="none"
          stroke={projectedP2CPeakCm > 550 ? "#ef4444" : "#f59e0b"}
          strokeWidth="3"
          strokeDasharray="6 4"
          strokeLinecap="round"
        />

        <circle cx={xAt(nowIdx)} cy={yAt(last.cileungsi)} r="4" fill="#38bdf8" />
        <circle cx={xAt(nowIdx)} cy={yAt(last.cikeas)} r="4" fill="#a78bfa" />
        <circle cx={xAt(nowIdx)} cy={yAt(last.p2c)} r="4.5" fill="#f59e0b" />
        <circle
          cx={peakX}
          cy={peakY}
          r="5.5"
          fill={projectedP2CPeakCm > 550 ? "#ef4444" : "#f59e0b"}
        />
        <text
          x={peakX - 8}
          y={Math.max(padT + 14, peakY - 8)}
          textAnchor="end"
          fontSize="12"
          fontWeight="700"
          fill={projectedP2CPeakCm > 550 ? "#f87171" : "#fbbf24"}
        >
          Est. {projectedP2CPeakCm} cm
        </text>
      </svg>
    </div>
  );
}
