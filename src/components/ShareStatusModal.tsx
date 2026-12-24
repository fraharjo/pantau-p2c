"use client";

import { useMemo, useRef, useState } from "react";
import {
  STATION_META,
  formatTma,
  getStationBarSeverity,
  sortStationReadingsChronological,
  type StationBarSeverity,
} from "@/lib/flood";
import type { Kp2cReport, StationId, StationReading } from "@/lib/types";

type ShareFormat = "4:5" | "9:16";
type ShareCardStyle = "clean" | "poster";

interface ShareStatusModalProps {
  open: boolean;
  onClose: () => void;
  report: Kp2cReport | null;
  effectiveReadings: StationReading[];
  headerTime: string;
  highestStationId: StationId;
  highestSeverity: StationBarSeverity;
  highestLabel: string;
  summaryText: string;
  explicitSiagaLabels: Partial<Record<StationId, StationBarSeverity>>;
}

interface StationShareItem {
  id: StationId;
  name: string;
  val: number | null;
  valDisplay: string;
  limit: number;
  status: string;
  severity: StationBarSeverity;
  trend: string;
}

interface TrendBarItem {
  jam: string;
  val: number;
  severity: StationBarSeverity;
}

const SEVERITY_TOKENS: Record<
  StationBarSeverity,
  {
    text: string;
    bg: string;
    border: string;
    bar: string;
    track: string;
    headerHex: string;
    headerDarkHex: string;
    stripBg: string;
    stripBorder: string;
    stripText: string;
  }
> = {
  NORMAL: {
    text: "#168055",
    bg: "#ECFDF5",
    border: "#A7F3D0",
    bar: "#168055",
    track: "#E5ECE9",
    headerHex: "#1F655E",
    headerDarkHex: "#168055",
    stripBg: "#ECFDF5",
    stripBorder: "#A7F3D0",
    stripText: "#166534",
  },
  OVER_NORMAL: {
    text: "#D99B00",
    bg: "#FEF9E7",
    border: "#FDE68A",
    bar: "#D99B00",
    track: "#FEF08A",
    headerHex: "#CA8A04",
    headerDarkHex: "#A16207",
    stripBg: "#FEFCE8",
    stripBorder: "#FDE047",
    stripText: "#854D0E",
  },
  SIAGA_4: {
    text: "#2563EB",
    bg: "#EFF6FF",
    border: "#BFDBFE",
    bar: "#2563EB",
    track: "#DBEAFE",
    headerHex: "#2563EB",
    headerDarkHex: "#1D4ED8",
    stripBg: "#EFF6FF",
    stripBorder: "#BFDBFE",
    stripText: "#1E40AF",
  },
  SIAGA_3: {
    text: "#D99B00",
    bg: "#FEF9E7",
    border: "#FDE68A",
    bar: "#D99B00",
    track: "#FEF08A",
    headerHex: "#D99B00",
    headerDarkHex: "#A16207",
    stripBg: "#FEFCE8",
    stripBorder: "#FDE047",
    stripText: "#854D0E",
  },
  SIAGA_2: {
    text: "#E56B00",
    bg: "#FFF7ED",
    border: "#FDBA74",
    bar: "#E56B00",
    track: "#FED7AA",
    headerHex: "#E56B00",
    headerDarkHex: "#C2410C",
    stripBg: "#FFF7ED",
    stripBorder: "#FDBA74",
    stripText: "#9A3412",
  },
  SIAGA_1: {
    text: "#C81E1E",
    bg: "#FEF2F2",
    border: "#FECACA",
    bar: "#C81E1E",
    track: "#FECACA",
    headerHex: "#C81E1E",
    headerDarkHex: "#991B1B",
    stripBg: "#FEF2F2",
    stripBorder: "#FECACA",
    stripText: "#991B1B",
  },
};

const SEV_LABEL: Record<StationBarSeverity, string> = {
  NORMAL: "Normal",
  OVER_NORMAL: "Di atas normal",
  SIAGA_4: "Siaga 4",
  SIAGA_3: "Siaga 3",
  SIAGA_2: "Siaga 2",
  SIAGA_1: "Siaga 1",
};

const STATION_ORDER: StationId[] = ["cileungsi", "cikeas", "p2c", "bekasi"];

function computeTrend(series: StationReading[]): string {
  if (series.length < 2) return "→ Stabil";
  const prev = series[series.length - 2].tmaCm;
  const curr = series[series.length - 1].tmaCm;
  if (curr - prev >= 5) return "↗ Naik";
  if (prev - curr >= 5) return "↘ Turun";
  return "→ Stabil";
}

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
) {
  const words = text.split(" ");
  let line = "";
  let currY = y;
  for (let i = 0; i < words.length; i++) {
    const testLine = `${line}${words[i]} `;
    if (ctx.measureText(testLine).width > maxWidth && i > 0) {
      ctx.fillText(line.trim(), x, currY);
      line = `${words[i]} `;
      currY += lineHeight;
    } else {
      line = testLine;
    }
  }
  ctx.fillText(line.trim(), x, currY);
  return currY;
}

function drawWaveIconCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  boxSize: number
) {
  ctx.save();
  drawRoundRect(ctx, x, y, boxSize, boxSize, boxSize * 0.25);
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.fill();

  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = Math.max(3, boxSize * 0.08);
  ctx.lineCap = "round";
  const pad = boxSize * 0.22;
  const w = boxSize - pad * 2;
  [0.34, 0.52, 0.7].forEach((ratio) => {
    const cy = y + boxSize * ratio;
    ctx.beginPath();
    ctx.moveTo(x + pad, cy);
    ctx.quadraticCurveTo(x + pad + w * 0.25, cy - boxSize * 0.1, x + pad + w * 0.5, cy);
    ctx.quadraticCurveTo(x + pad + w * 0.75, cy + boxSize * 0.1, x + pad + w, cy);
    ctx.stroke();
  });
  ctx.restore();
}

function drawMiniQrCanvas(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  drawRoundRect(ctx, x, y, size, size, 12);
  ctx.fillStyle = "#F4F6F5";
  ctx.fill();
  ctx.strokeStyle = "#D5DDD9";
  ctx.lineWidth = 3;
  ctx.stroke();

  const u = size / 10;
  ctx.fillStyle = "#181D1B";
  [
    [1.2, 1.2],
    [6.2, 1.2],
    [1.2, 6.2],
  ].forEach(([px, py]) => {
    ctx.fillRect(x + px * u, y + py * u, 2.6 * u, 2.6 * u);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(x + (px + 0.65) * u, y + (py + 0.65) * u, 1.3 * u, 1.3 * u);
    ctx.fillStyle = "#181D1B";
  });
  [
    [4.6, 1.8],
    [4.6, 4.6],
    [6.4, 4.6],
    [8.0, 4.6],
    [4.6, 6.6],
    [6.4, 6.6],
    [7.8, 7.6],
    [4.6, 8.0],
  ].forEach(([px, py]) => {
    ctx.fillRect(x + px * u, y + py * u, 1.1 * u, 1.1 * u);
  });
  ctx.restore();
}

function drawTrendCanvas(
  ctx: CanvasRenderingContext2D,
  trendTitle: string,
  trendData: TrendBarItem[],
  x: number,
  y: number,
  w: number,
  h: number
) {
  drawRoundRect(ctx, x, y, w, h, 28);
  ctx.fillStyle = "#F8FAF9";
  ctx.fill();
  ctx.strokeStyle = "#E5E7EB";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#181D1B";
  ctx.font = '700 28px "Inter", system-ui, sans-serif';
  ctx.fillText(trendTitle, x + 32, y + 48);

  if (trendData.length === 0) return;

  const maxVal = Math.max(...trendData.map((d) => d.val), 150);
  const plotTop = y + 90;
  const plotBottom = y + h - 54;
  const plotH = plotBottom - plotTop;
  const colW = (w - 64) / trendData.length;

  trendData.forEach((d, idx) => {
    const cx = x + 32 + idx * colW + colW / 2;
    const barW = Math.min(72, colW * 0.56);
    const barH = Math.max(26, (d.val / maxVal) * plotH);
    const tk = SEVERITY_TOKENS[d.severity] ?? SEVERITY_TOKENS.NORMAL;

    drawRoundRect(ctx, cx - barW / 2, plotBottom - barH, barW, barH, 12);
    ctx.fillStyle = tk.bar;
    ctx.fill();

    ctx.fillStyle = "#181D1B";
    ctx.font = '700 24px "JetBrains Mono", monospace';
    ctx.textAlign = "center";
    ctx.fillText(String(d.val), cx, plotBottom - barH - 12);

    ctx.fillStyle = "#5F6B66";
    ctx.font = '600 22px "Inter", system-ui, sans-serif';
    ctx.fillText(d.jam, cx, plotBottom + 32);
  });
  ctx.textAlign = "left";
}

function MiniQrSvg() {
  return (
    <svg width="34" height="34" viewBox="0 0 28 28" fill="none" aria-hidden="true" className="shrink-0">
      <rect width="28" height="28" rx="4" fill="#F4F6F5" stroke="#D5DDD9" strokeWidth="1" />
      <rect x="4" y="4" width="7" height="7" rx="1" fill="#181D1B" />
      <rect x="6" y="6" width="3" height="3" fill="#FFFFFF" />
      <rect x="17" y="4" width="7" height="7" rx="1" fill="#181D1B" />
      <rect x="19" y="6" width="3" height="3" fill="#FFFFFF" />
      <rect x="4" y="17" width="7" height="7" rx="1" fill="#181D1B" />
      <rect x="6" y="19" width="3" height="3" fill="#FFFFFF" />
      <rect x="13" y="5" width="2" height="2" fill="#181D1B" />
      <rect x="13" y="9" width="2" height="4" fill="#181D1B" />
      <rect x="5" y="13" width="4" height="2" fill="#181D1B" />
      <rect x="11" y="13" width="4" height="2" fill="#181D1B" />
      <rect x="17" y="13" width="3" height="2" fill="#181D1B" />
      <rect x="22" y="13" width="2" height="4" fill="#181D1B" />
      <rect x="13" y="17" width="3" height="3" fill="#181D1B" />
      <rect x="18" y="17" width="2" height="2" fill="#181D1B" />
      <rect x="13" y="22" width="2" height="2" fill="#181D1B" />
      <rect x="17" y="21" width="4" height="3" fill="#181D1B" />
      <rect x="22" y="19" width="2" height="5" fill="#181D1B" />
    </svg>
  );
}

function WaveIconSvg({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="white"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 7c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
      <path d="M2 12c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
      <path d="M2 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
    </svg>
  );
}

export default function ShareStatusModal({
  open,
  onClose,
  report,
  effectiveReadings,
  headerTime,
  highestStationId,
  highestSeverity,
  highestLabel,
  summaryText,
  explicitSiagaLabels,
}: ShareStatusModalProps) {
  const [format, setFormat] = useState<ShareFormat>("4:5");
  const [cardStyle, setCardStyle] = useState<ShareCardStyle>("clean");
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [actionToast, setActionToast] = useState("");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const shareData = useMemo(() => {
    const stations: StationShareItem[] = STATION_ORDER.map((id) => {
      const meta = STATION_META[id];
      const series = sortStationReadingsChronological(
        effectiveReadings.filter((r) => r.stationId === id)
      );
      const latestReading = series[series.length - 1] ?? null;
      const val = latestReading?.tmaCm ?? null;
      const sevInfo =
        val !== null
          ? getStationBarSeverity(id, val, explicitSiagaLabels[id], true)
          : null;
      const severity: StationBarSeverity = sevInfo?.severity ?? "NORMAL";
      return {
        id,
        name: meta.name,
        val,
        valDisplay: val !== null ? formatTma(val, latestReading?.isPlus) : "–",
        limit: meta.normalLimitCm,
        status: val !== null ? SEV_LABEL[severity] : "–",
        severity,
        trend: computeTrend(series),
      };
    });

    const criticalStation =
      stations.find((s) => s.id === highestStationId) ?? stations[2];
    const otherStations = stations.filter((s) => s.id !== criticalStation.id);

    const critSeries = sortStationReadingsChronological(
      effectiveReadings.filter((r) => r.stationId === criticalStation.id)
    ).slice(-6);

    const trendData: TrendBarItem[] = critSeries.map((r, idx) => {
      const isLast = idx === critSeries.length - 1;
      const sevInfo = getStationBarSeverity(
        criticalStation.id,
        r.tmaCm,
        explicitSiagaLabels[criticalStation.id],
        isLast
      );
      return {
        jam: r.observedTime,
        val: r.tmaCm,
        severity: sevInfo.severity,
      };
    });

    const timestampCard = headerTime
      ? `${headerTime.replace(", pukul ", " · ")} WIB`
      : "Update terbaru KP2C";

    const badgeText = `● ${highestLabel.toUpperCase()}`;
    const prefixIcon =
      highestSeverity === "SIAGA_1"
        ? "🚨"
        : highestSeverity === "NORMAL"
          ? "✓"
          : "⚠️";
    const summaryLine =
      highestSeverity === "NORMAL"
        ? `✓ ${summaryText}`
        : `${prefixIcon} ${criticalStation.name} ${criticalStation.valDisplay} cm (${criticalStation.status}) · ${summaryText}`;

    const partsText = stations
      .map((s) => `${s.name} ${s.status} (${s.valDisplay} cm)`)
      .join(", ");
    const captionPrefix = highestSeverity === "SIAGA_1" ? "DARURAT TMA KP2C" : "Update TMA KP2C";
    const caption = `${captionPrefix} (${timestampCard}): ${partsText}. Cek grafik & peta banjir warga: siaga-p2c.vercel.app`;

    return {
      stations,
      criticalStation,
      otherStations,
      trendTitle: `Tren ${trendData.length} Pembacaan Terakhir (${criticalStation.name})`,
      trendData,
      timestampCard,
      badgeText,
      summaryLine,
      caption,
      tokens: SEVERITY_TOKENS[highestSeverity] ?? SEVERITY_TOKENS.NORMAL,
    };
  }, [
    effectiveReadings,
    explicitSiagaLabels,
    headerTime,
    highestLabel,
    highestSeverity,
    highestStationId,
    summaryText,
  ]);

  if (!open) return null;

  const isStory = format === "9:16";
  const tk = shareData.tokens;

  function showMiniToast(msg: string) {
    setActionToast(msg);
    window.setTimeout(() => setActionToast(""), 2400);
  }

  function generateCardCanvas(): HTMLCanvasElement | null {
    const canvas = canvasRef.current;
    if (!canvas) return null;

    const W = 1080;
    const H = isStory ? 1920 : 1350;
    canvas.width = W;
    canvas.height = H;

    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, W, H);

    if (cardStyle === "clean") {
      const headerH = 220;
      ctx.fillStyle = tk.headerHex;
      ctx.fillRect(0, 0, W, headerH);

      drawWaveIconCanvas(ctx, 56, 48, 76);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = '800 46px "Inter", system-ui, sans-serif';
      ctx.fillText("Siaga P2C", 152, 102);

      ctx.font = '800 28px "Inter", system-ui, sans-serif';
      const bw = ctx.measureText(shareData.badgeText).width + 54;
      drawRoundRect(ctx, W - 56 - bw, 56, bw, 58, 29);
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(shareData.badgeText, W - 56 - bw + 27, 95);

      ctx.font = '600 30px "JetBrains Mono", monospace';
      ctx.fillStyle = "rgba(255,255,255,0.95)";
      ctx.fillText(shareData.timestampCard, 56, 178);

      drawRoundRect(ctx, 56, 260, W - 112, 114, 24);
      ctx.fillStyle = tk.stripBg;
      ctx.fill();
      ctx.strokeStyle = tk.stripBorder;
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = tk.stripText;
      ctx.font = '700 28px "Inter", system-ui, sans-serif';
      wrapCanvasText(ctx, shareData.summaryLine, 84, 306, W - 168, 36);

      const cardW = (W - 112 - 28) / 2;
      const cardH = isStory ? 330 : 320;
      const startY = 408;

      shareData.stations.forEach((st, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const cx = 56 + col * (cardW + 28);
        const cy = startY + row * (cardH + 28);
        const stTk = SEVERITY_TOKENS[st.severity] ?? SEVERITY_TOKENS.NORMAL;
        const isAlert = st.severity !== "NORMAL";

        drawRoundRect(ctx, cx, cy, cardW, cardH, 28);
        ctx.fillStyle = isAlert ? stTk.bg : "#F8FAF9";
        ctx.fill();
        ctx.strokeStyle = isAlert ? stTk.border : "#E5E7EB";
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.fillStyle = "#181D1B";
        ctx.font = '700 28px "Inter", system-ui, sans-serif';
        ctx.fillText(st.name, cx + 28, cy + 54);

        ctx.font = '800 22px "Inter", system-ui, sans-serif';
        const sbw = ctx.measureText(st.status).width + 28;
        drawRoundRect(ctx, cx + cardW - 28 - sbw, cy + 26, sbw, 40, 12);
        ctx.fillStyle = isAlert ? stTk.bar : "#ECFDF5";
        ctx.fill();
        ctx.fillStyle = isAlert ? "#FFFFFF" : "#168055";
        ctx.fillText(st.status, cx + cardW - 28 - sbw + 14, cy + 54);

        ctx.fillStyle = "#181D1B";
        ctx.font = '800 76px "JetBrains Mono", monospace';
        ctx.fillText(st.valDisplay, cx + 28, cy + 168);
        const valW = ctx.measureText(st.valDisplay).width;
        ctx.fillStyle = "#5F6B66";
        ctx.font = '600 30px "Inter", system-ui, sans-serif';
        ctx.fillText("cm", cx + 38 + valW, cy + 168);

        ctx.fillStyle = stTk.text;
        ctx.font = '700 26px "Inter", system-ui, sans-serif';
        ctx.textAlign = "right";
        ctx.fillText(st.trend, cx + cardW - 28, cy + 166);
        ctx.textAlign = "left";

        const pct = st.val !== null ? Math.min(1, st.val / st.limit) : 0;
        drawRoundRect(ctx, cx + 28, cy + 206, cardW - 56, 20, 10);
        ctx.fillStyle = stTk.track;
        ctx.fill();
        if (pct > 0) {
          drawRoundRect(ctx, cx + 28, cy + 206, Math.max(24, (cardW - 56) * pct), 20, 10);
          ctx.fillStyle = stTk.bar;
          ctx.fill();
        }

        ctx.fillStyle = "#5F6B66";
        ctx.font = '600 24px "Inter", system-ui, sans-serif';
        ctx.fillText(`Batas normal ${st.limit} cm`, cx + 28, cy + 272);
      });

      if (isStory) {
        drawTrendCanvas(ctx, shareData.trendTitle, shareData.trendData, 56, 1140, W - 112, 480);
      }
    } else {
      const crit = shareData.criticalStation;
      const others = shareData.otherStations;
      const topH = isStory ? 680 : 580;

      const grad = ctx.createLinearGradient(0, 0, W, topH);
      grad.addColorStop(0, tk.headerHex);
      grad.addColorStop(1, tk.headerDarkHex);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, topH);

      drawWaveIconCanvas(ctx, 56, 52, 64);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = '800 38px "Inter", system-ui, sans-serif';
      ctx.fillText("Siaga P2C", 138, 98);

      ctx.font = '600 26px "JetBrains Mono", monospace';
      ctx.textAlign = "right";
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.fillText(shareData.timestampCard, W - 56, 94);
      ctx.textAlign = "left";

      ctx.font = '700 34px "Inter", system-ui, sans-serif';
      ctx.fillStyle = "rgba(255,255,255,0.88)";
      ctx.fillText(crit.name.toUpperCase(), 56, 224);

      ctx.font = '800 170px "JetBrains Mono", monospace';
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(crit.valDisplay, 56, 390);
      const cw = ctx.measureText(crit.valDisplay).width;
      ctx.font = '700 58px "Inter", system-ui, sans-serif';
      ctx.fillText("cm", 74 + cw, 390);

      const pillLabel = `${crit.trend} · ${crit.status}`;
      ctx.font = '800 30px "Inter", system-ui, sans-serif';
      const pw = ctx.measureText(pillLabel).width + 52;
      drawRoundRect(ctx, 56, 434, pw, 56, 28);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.fillStyle = "#181D1B";
      ctx.fillText(pillLabel, 82, 472);

      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.font = '600 28px "Inter", system-ui, sans-serif';
      ctx.fillText(`Batas normal ${crit.limit} cm`, 56 + pw + 24, 472);

      drawRoundRect(ctx, 56, topH - 104, W - 112, 68, 20);
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = '600 26px "Inter", system-ui, sans-serif';
      ctx.fillText(summaryText.slice(0, 62), 84, topH - 60);

      const listY = topH + 36;
      const rowH = 142;
      drawRoundRect(ctx, 56, listY, W - 112, rowH * 3 + 20, 28);
      ctx.fillStyle = "#F8FAF9";
      ctx.fill();
      ctx.strokeStyle = "#E5E7EB";
      ctx.lineWidth = 3;
      ctx.stroke();

      others.forEach((st, idx) => {
        const ry = listY + 10 + idx * rowH;
        const stTk = SEVERITY_TOKENS[st.severity] ?? SEVERITY_TOKENS.NORMAL;
        if (idx > 0) {
          ctx.strokeStyle = "#E5E7EB";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(86, ry);
          ctx.lineTo(W - 86, ry);
          ctx.stroke();
        }

        ctx.fillStyle = "#181D1B";
        ctx.font = '700 32px "Inter", system-ui, sans-serif';
        ctx.fillText(st.name, 88, ry + 62);

        ctx.fillStyle = "#5F6B66";
        ctx.font = '500 24px "Inter", system-ui, sans-serif';
        ctx.fillText(`Batas normal ${st.limit} cm`, 88, ry + 106);

        ctx.textAlign = "right";
        ctx.fillStyle = "#181D1B";
        ctx.font = '800 44px "JetBrains Mono", monospace';
        ctx.fillText(`${st.valDisplay} cm`, W - 88, ry + 66);

        ctx.fillStyle = stTk.text;
        ctx.font = '700 24px "Inter", system-ui, sans-serif';
        ctx.fillText(`${st.status} · ${st.trend}`, W - 88, ry + 108);
        ctx.textAlign = "left";
      });

      if (isStory) {
        drawTrendCanvas(
          ctx,
          shareData.trendTitle,
          shareData.trendData,
          56,
          listY + rowH * 3 + 44,
          W - 112,
          440
        );
      }
    }

    // Footer Kredibilitas
    const footerH = 196;
    const footerY = H - footerH;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, footerY, W, footerH);
    ctx.strokeStyle = "#E5E7EB";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, footerY);
    ctx.lineTo(W, footerY);
    ctx.stroke();

    ctx.fillStyle = "#181D1B";
    ctx.font = '700 30px "Inter", system-ui, sans-serif';
    ctx.fillText("Sumber: Data Asli KP2C (@kp2c_info)", 56, footerY + 68);

    ctx.fillStyle = "#1F655E";
    ctx.font = '700 28px "JetBrains Mono", monospace';
    ctx.fillText("Pantau live: siaga-p2c.vercel.app", 56, footerY + 116);

    drawMiniQrCanvas(ctx, W - 56 - 112, footerY + 36, 112);
    return canvas;
  }

  async function handleCopyCaption() {
    try {
      await navigator.clipboard.writeText(shareData.caption);
      setCopiedCaption(true);
      showMiniToast("Caption WhatsApp disalin");
      window.setTimeout(() => setCopiedCaption(false), 2000);
    } catch {
      showMiniToast("Gagal menyalin caption");
    }
  }

  function handleDownloadPng() {
    const canvas = generateCardCanvas();
    if (!canvas) {
      showMiniToast("Gagal membuat gambar PNG");
      return;
    }
    const link = document.createElement("a");
    link.download = `siaga-p2c-${format === "9:16" ? "story" : "status"}.png`;
    link.href = canvas.toDataURL("image/png");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showMiniToast(
      `Gambar PNG (${isStory ? "1080×1920" : "1080×1350"}) berhasil disimpan!`
    );
  }

  function handleShareToWA() {
    const canvas = generateCardCanvas();
    if (!canvas) {
      window.open(`https://wa.me/?text=${encodeURIComponent(shareData.caption)}`, "_blank");
      return;
    }
    canvas.toBlob(async (blob) => {
      if (blob && typeof navigator.share === "function" && typeof navigator.canShare === "function") {
        const file = new File([blob], "siaga-p2c-status.png", { type: "image/png" });
        const payload: ShareData = {
          title: "Siaga P2C — Update TMA",
          text: shareData.caption,
          files: [file],
        };
        if (navigator.canShare(payload)) {
          try {
            await navigator.share(payload);
            return;
          } catch {
            // User cancelled or share failed; fall through to copy/WA link
          }
        }
      }
      try {
        await navigator.clipboard.writeText(shareData.caption);
      } catch {
        // Ignore clipboard error
      }
      window.open(`https://wa.me/?text=${encodeURIComponent(shareData.caption)}`, "_blank");
      showMiniToast("Membuka WhatsApp & caption disalin!");
    }, "image/png");
  }

  const maxTrendVal = Math.max(...shareData.trendData.map((d) => d.val), 150);

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-end justify-center bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
    >
      {actionToast && (
        <div className="pointer-events-none fixed top-4 left-1/2 -translate-x-1/2 z-[1200]">
          <div className="rounded-full bg-[#181D1B] text-white text-xs font-semibold px-4 py-2.5 shadow-lg flex items-center gap-2 whitespace-nowrap">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
            <span>{actionToast}</span>
          </div>
        </div>
      )}

      <div
        className="w-full max-w-md max-h-[92dvh] flex flex-col rounded-t-3xl bg-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal */}
        <div className="px-5 pt-3 pb-3 border-b border-[#E5E7EB] shrink-0">
          <div className="w-10 h-1 rounded-full bg-[#D5DDD9] mx-auto mb-3" />
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[17px] font-extrabold text-[#181D1B] leading-tight">
                Bagikan Kartu Status
              </h2>
              <p className="text-[11.5px] font-medium text-[#5F6B66] mt-0.5">
                Siap dibagikan ke grup WA warga atau Story
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup modal"
              className="w-9 h-9 rounded-full bg-[#F4F6F5] hover:bg-[#E6EAE8] active:scale-95 transition flex items-center justify-center text-[#4A5651] shrink-0"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 bg-[#F8FAF9]">
          {/* Toggle Format & Gaya Visual */}
          <div className="grid grid-cols-2 gap-2">
            <div className="p-1 rounded-xl bg-[#EAEFED] grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => setFormat("4:5")}
                className={`rounded-lg py-1.5 px-1.5 text-[11px] whitespace-nowrap transition ${
                  format === "4:5"
                    ? "bg-white text-[#1F655E] font-bold shadow-sm"
                    : "text-[#5F6B66] font-semibold"
                }`}
              >
                Grup WA (4:5)
              </button>
              <button
                type="button"
                onClick={() => setFormat("9:16")}
                className={`rounded-lg py-1.5 px-1.5 text-[11px] whitespace-nowrap transition ${
                  format === "9:16"
                    ? "bg-white text-[#1F655E] font-bold shadow-sm"
                    : "text-[#5F6B66] font-semibold"
                }`}
              >
                Story (9:16)
              </button>
            </div>

            <div className="p-1 rounded-xl bg-[#EAEFED] grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => setCardStyle("clean")}
                className={`rounded-lg py-1.5 px-1.5 text-[11px] whitespace-nowrap transition ${
                  cardStyle === "clean"
                    ? "bg-white text-[#1F655E] font-bold shadow-sm"
                    : "text-[#5F6B66] font-semibold"
                }`}
              >
                Clean
              </button>
              <button
                type="button"
                onClick={() => setCardStyle("poster")}
                className={`rounded-lg py-1.5 px-1.5 text-[11px] whitespace-nowrap transition ${
                  cardStyle === "poster"
                    ? "bg-white text-[#1F655E] font-bold shadow-sm"
                    : "text-[#5F6B66] font-semibold"
                }`}
              >
                Alert Poster
              </button>
            </div>
          </div>

          {/* Live Preview Card */}
          <div className="flex justify-center py-1">
            <div
              className={`w-full mx-auto transition-all duration-300 ${
                isStory ? "max-w-[290px]" : "max-w-[320px]"
              }`}
            >
              <div className="rounded-2xl bg-white border border-[#DCE1DC] shadow-md overflow-hidden flex flex-col">
                {cardStyle === "clean" ? (
                  <>
                    <div
                      className="px-3.5 py-3 space-y-1 shrink-0"
                      style={{
                        background: `linear-gradient(135deg, ${tk.headerHex} 0%, ${tk.headerDarkHex} 100%)`,
                        color: "#FFFFFF",
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div
                            className="w-7 h-7 rounded-lg flex items-center justify-center"
                            style={{ background: "rgba(255,255,255,0.2)" }}
                          >
                            <WaveIconSvg size={16} />
                          </div>
                          <span className="text-[13.5px] font-extrabold tracking-tight text-white">
                            Siaga P2C
                          </span>
                        </div>
                        <span
                          className="rounded-full px-2.5 py-0.5 text-[9.5px] font-extrabold tracking-wide whitespace-nowrap text-white"
                          style={{
                            background: "rgba(255,255,255,0.22)",
                            border: "1px solid rgba(255,255,255,0.35)",
                          }}
                        >
                          {shareData.badgeText}
                        </span>
                      </div>
                      <p className="text-[10px] font-semibold font-mono text-white/90">
                        {shareData.timestampCard}
                      </p>
                    </div>

                    <div className="p-3 flex flex-col gap-2.5">
                      <div
                        className="rounded-xl px-2.5 py-2 text-[10px] font-bold leading-snug"
                        style={{
                          background: tk.stripBg,
                          border: `1px solid ${tk.stripBorder}`,
                          color: tk.stripText,
                        }}
                      >
                        {shareData.summaryLine}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        {shareData.stations.map((st) => {
                          const stTk = SEVERITY_TOKENS[st.severity] ?? SEVERITY_TOKENS.NORMAL;
                          const isAlert = st.severity !== "NORMAL";
                          const pct =
                            st.val !== null ? Math.min(100, Math.round((st.val / st.limit) * 100)) : 0;

                          return (
                            <div
                              key={st.id}
                              className="rounded-xl p-2.5 flex flex-col justify-between gap-1.5"
                              style={{
                                background: isAlert ? stTk.bg : "#F8FAF9",
                                border: `1px solid ${isAlert ? stTk.border : "#E5E7EB"}`,
                              }}
                            >
                              <div className="flex items-start justify-between gap-1">
                                <span className="text-[10px] font-bold text-[#181D1B] leading-tight">
                                  {st.name}
                                </span>
                                <span
                                  className="shrink-0 rounded-md px-1.5 py-0.5 text-[8.5px] font-extrabold whitespace-nowrap"
                                  style={{
                                    background: isAlert ? stTk.bar : "#ECFDF5",
                                    color: isAlert ? "#FFFFFF" : "#168055",
                                  }}
                                >
                                  {st.status}
                                </span>
                              </div>
                              <div className="flex items-baseline justify-between gap-1">
                                <div>
                                  <span className="text-[18px] font-extrabold font-mono text-[#181D1B] leading-none">
                                    {st.valDisplay}
                                  </span>
                                  <span className="text-[9px] font-semibold text-[#5F6B66] ml-0.5">
                                    cm
                                  </span>
                                </div>
                                <span
                                  className="text-[9px] font-bold whitespace-nowrap"
                                  style={{ color: stTk.text }}
                                >
                                  {st.trend}
                                </span>
                              </div>
                              <div className="space-y-1">
                                <div
                                  className="w-full h-1.5 rounded-full overflow-hidden"
                                  style={{ background: stTk.track }}
                                >
                                  <div
                                    className="h-full rounded-full"
                                    style={{ width: `${pct}%`, background: stTk.bar }}
                                  />
                                </div>
                                <p className="text-[8.5px] font-medium text-[#5F6B66]">
                                  Batas normal {st.limit} cm
                                </p>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {isStory && shareData.trendData.length > 0 && (
                        <div className="rounded-xl bg-[#F8FAF9] border border-[#E5E7EB] p-2.5 space-y-1.5">
                          <p className="text-[9.5px] font-bold text-[#181D1B]">
                            {shareData.trendTitle}
                          </p>
                          <div className="flex items-end justify-between gap-1.5 h-[72px] pt-1">
                            {shareData.trendData.map((d, i) => {
                              const pct = Math.max(16, Math.round((d.val / maxTrendVal) * 100));
                              const bTk = SEVERITY_TOKENS[d.severity] ?? SEVERITY_TOKENS.NORMAL;
                              return (
                                <div
                                  key={`${d.jam}-${i}`}
                                  className="flex-1 flex flex-col items-center justify-end h-full gap-1"
                                >
                                  <span className="text-[8.5px] font-bold font-mono text-[#181D1B]">
                                    {d.val}
                                  </span>
                                  <div
                                    className="w-full max-w-[24px] rounded-t-md"
                                    style={{ height: `${pct * 0.65}%`, background: bTk.bar }}
                                  />
                                  <span className="text-[8px] font-medium text-[#5F6B66]">
                                    {d.jam}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div
                      className="px-4 py-3.5 flex flex-col gap-2.5 shrink-0"
                      style={{
                        background: `linear-gradient(135deg, ${tk.headerHex} 0%, ${tk.headerDarkHex} 100%)`,
                        color: "#FFFFFF",
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <div
                            className="w-6 h-6 rounded-md flex items-center justify-center"
                            style={{ background: "rgba(255,255,255,0.2)" }}
                          >
                            <WaveIconSvg size={14} />
                          </div>
                          <span className="text-[12px] font-extrabold text-white">Siaga P2C</span>
                        </div>
                        <span className="text-[9.5px] font-semibold font-mono text-white/90">
                          {shareData.timestampCard}
                        </span>
                      </div>
                      <div className="space-y-1 py-0.5">
                        <p className="text-[10.5px] font-bold uppercase tracking-wider text-white/90">
                          {shareData.criticalStation.name}
                        </p>
                        <div className="flex items-baseline gap-2">
                          <span className="text-[42px] font-extrabold font-mono leading-none tracking-tight text-white">
                            {shareData.criticalStation.valDisplay}
                          </span>
                          <span className="text-[15px] font-bold text-white/90">cm</span>
                        </div>
                        <div className="pt-1 flex flex-wrap items-center gap-1.5">
                          <span
                            className="rounded-full px-2.5 py-0.5 text-[9.5px] font-extrabold text-white"
                            style={{
                              background: "rgba(255,255,255,0.22)",
                              border: "1px solid rgba(255,255,255,0.35)",
                            }}
                          >
                            {shareData.criticalStation.trend} · {shareData.criticalStation.status}
                          </span>
                          <span className="text-[9.5px] font-semibold text-white/90">
                            Batas normal {shareData.criticalStation.limit} cm
                          </span>
                        </div>
                      </div>
                      <div
                        className="rounded-xl px-2.5 py-1.5 text-[9.5px] font-semibold text-white"
                        style={{ background: "rgba(0,0,0,0.18)" }}
                      >
                        {summaryText}
                      </div>
                    </div>

                    <div className="p-3 flex flex-col gap-2.5 bg-white">
                      <div className="rounded-xl bg-[#F8FAF9] border border-[#E5E7EB] px-3 py-1">
                        {shareData.otherStations.map((st) => {
                          const stTk = SEVERITY_TOKENS[st.severity] ?? SEVERITY_TOKENS.NORMAL;
                          return (
                            <div
                              key={st.id}
                              className="flex items-center justify-between gap-2 py-1.5 border-b border-[#EEF0EC] last:border-b-0"
                            >
                              <div className="min-w-0">
                                <p className="text-[10.5px] font-bold text-[#181D1B] truncate">
                                  {st.name}
                                </p>
                                <p className="text-[8.5px] font-medium text-[#5F6B66]">
                                  Batas normal {st.limit} cm
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[13px] font-extrabold font-mono text-[#181D1B]">
                                  {st.valDisplay}{" "}
                                  <span className="text-[9px] font-semibold text-[#5F6B66]">cm</span>
                                </span>
                                <span
                                  className="rounded-md px-1.5 py-0.5 text-[8.5px] font-extrabold whitespace-nowrap"
                                  style={{
                                    background: stTk.bg,
                                    color: stTk.text,
                                    border: `1px solid ${stTk.border}`,
                                  }}
                                >
                                  {st.status} · {st.trend}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {isStory && shareData.trendData.length > 0 && (
                        <div className="rounded-xl bg-[#F8FAF9] border border-[#E5E7EB] p-2.5 space-y-1.5">
                          <p className="text-[9.5px] font-bold text-[#181D1B]">
                            {shareData.trendTitle}
                          </p>
                          <div className="flex items-end justify-between gap-1.5 h-[72px] pt-1">
                            {shareData.trendData.map((d, i) => {
                              const pct = Math.max(16, Math.round((d.val / maxTrendVal) * 100));
                              const bTk = SEVERITY_TOKENS[d.severity] ?? SEVERITY_TOKENS.NORMAL;
                              return (
                                <div
                                  key={`${d.jam}-${i}`}
                                  className="flex-1 flex flex-col items-center justify-end h-full gap-1"
                                >
                                  <span className="text-[8.5px] font-bold font-mono text-[#181D1B]">
                                    {d.val}
                                  </span>
                                  <div
                                    className="w-full max-w-[24px] rounded-t-md"
                                    style={{ height: `${pct * 0.65}%`, background: bTk.bar }}
                                  />
                                  <span className="text-[8px] font-medium text-[#5F6B66]">
                                    {d.jam}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}

                {/* Footer Kartu */}
                <div className="px-3.5 py-2.5 bg-white border-t border-[#E5E7EB] flex items-center justify-between gap-2 shrink-0">
                  <div className="min-w-0">
                    <p className="text-[9.5px] font-bold text-[#181D1B] leading-snug">
                      Sumber: Data Asli KP2C (@kp2c_info)
                    </p>
                    <p className="text-[9px] font-semibold text-[#1F655E] font-mono leading-snug">
                      Pantau live: siaga-p2c.vercel.app
                    </p>
                  </div>
                  <MiniQrSvg />
                </div>
              </div>
            </div>
          </div>

          {/* Caption Otomatis WhatsApp */}
          <div className="rounded-xl bg-white border border-[#E5E7EB] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-bold text-[#181D1B]">
                Caption Otomatis WhatsApp
              </span>
              <button
                type="button"
                onClick={handleCopyCaption}
                className="shrink-0 rounded-lg bg-[#F4F6F5] border border-[#DCE1DC] hover:bg-[#EAEFED] active:scale-95 transition px-2.5 py-1 text-[11px] font-bold text-[#1F655E]"
              >
                {copiedCaption ? "Tersalin ✓" : "Salin Caption"}
              </button>
            </div>
            <p className="text-[11.5px] leading-relaxed text-[#4A5651] break-words">
              {shareData.caption}
            </p>
          </div>
        </div>

        {/* Sticky Bottom Action Buttons */}
        <div className="px-4 pt-3 pb-6 bg-white border-t border-[#E5E7EB] grid grid-cols-2 gap-2.5 shrink-0">
          <button
            type="button"
            disabled={!report}
            onClick={handleShareToWA}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1F655E] hover:bg-[#17504A] active:scale-[0.98] transition py-3 px-3 text-[13px] font-bold text-white shadow-sm disabled:opacity-40"
          >
            <span>Bagikan ke WA</span>
          </button>

          <button
            type="button"
            disabled={!report}
            onClick={handleDownloadPng}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D5DDD9] bg-white hover:bg-[#F4F6F5] active:scale-[0.98] transition py-3 px-3 text-[13px] font-bold text-[#181D1B] disabled:opacity-40"
          >
            <span>Simpan PNG</span>
          </button>
        </div>
      </div>

      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
}
