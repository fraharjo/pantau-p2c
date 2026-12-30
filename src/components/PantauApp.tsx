"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import ImpactChart, { type ChartPoint } from "@/components/ImpactChart";
import FloodMap from "@/components/FloodMap";
import ShareStatusModal from "@/components/ShareStatusModal";
import StationBarChart from "@/components/StationBarChart";
import EmergencySheet from "@/components/EmergencySheet";
import ShelterModal from "@/components/ShelterModal";
import LocationPreviewMap from "@/components/LocationPreviewMap";
import GrafikDatePicker from "@/components/GrafikDatePicker";
import { buildCalendarSummaryMap } from "@/lib/calendarSummary";
import { sanitizeKp2cRawText } from "@/lib/kp2c-parser";
import { usePWAInstall } from "@/hooks/usePWAInstall";
import { usePushNotification } from "@/hooks/usePushNotification";
import {
  AndroidPostNotifInstallSheet,
  IosInstallGuideSheet,
  PushAlarmCard,
  PwaInstallCard,
  SoftPromptSheet,
} from "@/components/PwaPushOnboarding";
import {
  ALERT_LABEL,
  FLOOD_DEPTH_META,
  STATION_META,
  addDaysToDateKey,
  buildDailyChartGroups,
  buildDateStripSlots,
  classifyP2CLevel,
  formatMonthYearLabel,
  formatReportHeaderTime,
  formatSelectedDateHeader,
  formatTma,
  getArrivalWindowText,
  getDefaultStripStart,
  getHighestStationStatus,
  getLatestDayMergedReadings,
  getLatestStationReadingAcrossHistory,
  getLatestStationTmaAcrossHistory,
  getPrimaryStation,
  getStationBarSeverity,
  getTodayWibDateKey,
  isDateInStrip,
  isReportDataStale,
  parseExplicitSiagaLabels,
  parseStationLevelsFromRawText,
  projectP2CPeak,
  projectP2CSeries,
  shiftStripStart,
  type DailyChartGroup,
  type StationBarSeverity,
} from "@/lib/flood";
import {
  CORRIDOR_POIS,
  calcDistanceKm,
  formatDistanceFromP2c,
} from "@/lib/shelters";
import type {
  AlertLevel,
  EvacuationShelter,
  FloodAreaReport,
  FloodDepth,
  StationId,
  StatusResponse,
} from "@/lib/types";

type TabId = "home" | "chart" | "map" | "raw" | "notify";
type MapDateFilter = "all" | "today" | "yesterday";

const SEVERITY_LABEL: Record<StationBarSeverity, string> = {
  NORMAL: "Normal",
  OVER_NORMAL: "Di atas normal",
  SIAGA_4: "Siaga 4",
  SIAGA_3: "Siaga 3",
  SIAGA_2: "Siaga 2",
  SIAGA_1: "Siaga 1",
};

const STATION_ORDER: StationId[] = ["cileungsi", "cikeas", "p2c", "bekasi"];
const MAP_REPORTS_PER_PAGE = 20;
const SHELTERS_PER_PAGE = 20;
const formatCap999 = (n: number) => (n > 999 ? "999+" : String(n));

function prdBannerStyle(level: StationBarSeverity) {
  if (level === "SIAGA_1") {
    return {
      bg: "bg-gradient-to-br from-[#FDE2E4]/95 via-[#FFF0F1]/92 to-white/92 text-[#7F1322] border border-white/90 shadow-[0_14px_34px_-12px_rgba(185,28,28,0.22),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl",
      iconWrap: "bg-[#E11D48]/15 text-[#BE123C]",
      subtext: "text-[#881337]/85",
      badge: "bg-[#BE123C]/12 text-[#9F1239]",
      infoBar: "bg-white/65 border border-white/85 text-[#881337]",
    };
  }
  if (level === "SIAGA_2") {
    return {
      bg: "bg-gradient-to-br from-[#FDE4CF]/95 via-[#FFF4EA]/92 to-white/92 text-[#7C2D12] border border-white/90 shadow-[0_14px_34px_-12px_rgba(217,119,6,0.2),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl",
      iconWrap: "bg-[#EA580C]/15 text-[#C2410C]",
      subtext: "text-[#9A3412]/85",
      badge: "bg-[#EA580C]/12 text-[#9A3412]",
      infoBar: "bg-white/65 border border-white/85 text-[#9A3412]",
    };
  }
  if (level === "SIAGA_3" || level === "OVER_NORMAL") {
    return {
      bg: "bg-gradient-to-br from-[#FEF1C7]/95 via-[#FFFBEB]/92 to-white/92 text-[#713F12] border border-white/90 shadow-[0_14px_34px_-12px_rgba(202,138,4,0.18),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl",
      iconWrap: "bg-[#D97706]/15 text-[#B45309]",
      subtext: "text-[#854D0E]/85",
      badge: "bg-[#D97706]/12 text-[#92400E]",
      infoBar: "bg-white/65 border border-white/85 text-[#854D0E]",
    };
  }
  if (level === "SIAGA_4") {
    return {
      bg: "bg-gradient-to-br from-[#DBEAFE]/92 via-[#EFF6FF]/92 to-white/92 text-[#1E3A8A] border border-white/90 shadow-[0_14px_34px_-12px_rgba(37,99,235,0.18),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl",
      iconWrap: "bg-[#2563EB]/14 text-[#1D4ED8]",
      subtext: "text-[#1E40AF]/85",
      badge: "bg-[#2563EB]/12 text-[#1D4ED8]",
      infoBar: "bg-white/65 border border-white/85 text-[#1E40AF]",
    };
  }
  return {
    bg: "bg-gradient-to-br from-[#DDF5EC]/92 via-[#F2FBF8]/92 to-white/92 text-[#113D2E] border border-white/90 shadow-[0_14px_34px_-12px_rgba(56,112,102,0.16),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl",
    iconWrap: "bg-[#10B981]/16 text-[#0F7657]",
    subtext: "text-[#295B4A]/85",
    badge: "bg-[#0F7657]/12 text-[#0F7657]",
    infoBar: "bg-white/65 border border-white/85 text-[#295B4A]",
  };
}

function stationCardStyle(sev: StationBarSeverity, isFeaturedP2c = false) {
  switch (sev) {
    case "SIAGA_1":
      return {
        card: "bg-gradient-to-br from-[#FDE2E4]/90 via-[#FFF2F3]/88 to-white/90 backdrop-blur-lg border-white/90 shadow-[0_10px_24px_-10px_rgba(190,18,60,0.22)] hover:shadow-[0_14px_28px_-10px_rgba(190,18,60,0.3)]",
        status: "bg-[#FDE2E4] text-[#BE123C] font-bold",
        track: "bg-[#F9C6CB]/70",
        fill: "bg-gradient-to-r from-[#E11D48] to-[#FB7185]",
      };
    case "SIAGA_2":
      return {
        card: "bg-gradient-to-br from-[#FDE4CF]/90 via-[#FFF5EC]/88 to-white/90 backdrop-blur-lg border-white/90 shadow-[0_10px_24px_-10px_rgba(234,88,12,0.2)] hover:shadow-[0_14px_28px_-10px_rgba(234,88,12,0.28)]",
        status: "bg-[#FDE4CF] text-[#C2410C] font-bold",
        track: "bg-[#FBD1B0]/70",
        fill: "bg-gradient-to-r from-[#EA580C] to-[#FB923C]",
      };
    case "SIAGA_3":
    case "OVER_NORMAL":
      return {
        card: "bg-gradient-to-br from-[#FEF1C7]/90 via-[#FFFBEB]/88 to-white/90 backdrop-blur-lg border-white/90 shadow-[0_10px_24px_-10px_rgba(202,138,4,0.18)] hover:shadow-[0_14px_28px_-10px_rgba(202,138,4,0.26)]",
        status: "bg-[#FEF1C7] text-[#A16207] font-bold",
        track: "bg-[#FDE68A]/70",
        fill: "bg-gradient-to-r from-[#CA8A04] to-[#FBBF24]",
      };
    case "SIAGA_4":
      return {
        card: "bg-gradient-to-br from-[#DBEAFE]/90 via-[#EFF6FF]/88 to-white/90 backdrop-blur-lg border-white/90 shadow-[0_10px_24px_-10px_rgba(37,99,235,0.18)] hover:shadow-[0_14px_28px_-10px_rgba(37,99,235,0.26)]",
        status: "bg-[#DBEAFE] text-[#1D4ED8] font-bold",
        track: "bg-[#BFDBFE]/70",
        fill: "bg-gradient-to-r from-[#2563EB] to-[#60A5FA]",
      };
    default:
      return {
        card: isFeaturedP2c
          ? "glass-peach-tile hover:shadow-[0_16px_30px_-10px_rgba(214,130,96,0.28)]"
          : "glass-tile hover:shadow-[0_14px_28px_-10px_rgba(71,90,130,0.2)]",
        status: "bg-[#DCFCE7]/85 text-[#0F7657] font-bold",
        track: "bg-[#E2E8F4]/80",
        fill: isFeaturedP2c
          ? "bg-gradient-to-r from-[#F59E7A] to-[#7C8CE8]"
          : "bg-gradient-to-r from-[#34D399] to-[#10B981]",
      };
  }
}

function levelBadgeClass(level: StationBarSeverity) {
  switch (level) {
    case "SIAGA_1":
      return "bg-[#FDE2E4]/90 text-[#BE123C] border-white/80";
    case "SIAGA_2":
      return "bg-[#FDE4CF]/90 text-[#C2410C] border-white/80";
    case "SIAGA_3":
    case "OVER_NORMAL":
      return "bg-[#FEF1C7]/90 text-[#A16207] border-white/80";
    case "SIAGA_4":
      return "bg-[#DBEAFE]/90 text-[#1D4ED8] border-white/80";
    default:
      return "bg-[#DCFCE7]/90 text-[#0F7657] border-white/80";
  }
}

function depthBadgeClass(depth: FloodDepth) {
  switch (depth) {
    case "lebih":
      return "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]";
    case "sepinggang":
      return "bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]";
    case "selutut":
      return "bg-[#FEFCE8] text-[#A16207] border-[#FEF08A]";
    default:
      return "bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]";
  }
}

function formatRelativeMinutes(iso: string | null): string {
  if (!iso) return "belum dicek";
  const diffMin = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (diffMin < 1) return "baru saja";
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 24) return `${diffHours} jam lalu`;
  return new Date(iso).toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function toWibDateKeyFromIso(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(iso));
  const y = parts.find((p) => p.type === "year")?.value ?? "";
  const m = parts.find((p) => p.type === "month")?.value ?? "";
  const d = parts.find((p) => p.type === "day")?.value ?? "";
  return `${y}-${m}-${d}`;
}

function NavIcon({ id, active }: { id: TabId; active: boolean }) {
  const stroke = "currentColor";
  const props = {
    width: 20,
    height: 20,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke,
    strokeWidth: active ? 2.2 : 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  if (id === "home") {
    return (
      <svg {...props}>
        <path d="M3 10.5L12 3l9 7.5" />
        <path d="M5 9.5V20h14V9.5" />
      </svg>
    );
  }
  if (id === "chart") {
    return (
      <svg {...props}>
        <path d="M3 3v18h18" />
        <path d="M7 15l4-4 3 3 5-6" />
      </svg>
    );
  }
  if (id === "map") {
    return (
      <svg {...props}>
        <path d="M12 21s-6-5.33-6-10a6 6 0 1 1 12 0c0 4.67-6 10-6 10z" />
        <circle cx="12" cy="11" r="2.2" />
      </svg>
    );
  }
  if (id === "raw") {
    return (
      <svg {...props}>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <path d="M14 2v6h6" />
        <path d="M8 13h8" />
        <path d="M8 17h5" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

export default function PantauApp() {
  const [tab, setTab] = useState<TabId>("home");
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedBarStation, setSelectedBarStation] = useState<StationId | null>(null);

  // Grafik date strip & simulation state
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [stripStartDateKey, setStripStartDateKey] = useState<string | null>(null);
  const [simOpen, setSimOpen] = useState(false);
  const [simMode, setSimMode] = useState(false);
  const [simCileungsi, setSimCileungsi] = useState(120);
  const [simCikeas, setSimCikeas] = useState(160);

  // Push notification & PWA install state
  const [minLevel, setMinLevel] = useState<AlertLevel>("SIAGA_3");
  const [stations, setStations] = useState<StationId[]>(["cileungsi", "cikeas", "p2c", "bekasi"]);
  const pwaInstall = usePWAInstall();
  const push = usePushNotification({
    isIos: pwaInstall.isIos,
    isStandalone: pwaInstall.isStandalone,
    minLevel,
    stations,
  });
  const [softPromptOpen, setSoftPromptOpen] = useState(false);
  const [iosGuideOpen, setIosGuideOpen] = useState(false);
  const [androidInstallOfferOpen, setAndroidInstallOfferOpen] = useState(false);
  const postNotifTimerRef = useRef<number | null>(null);

  // KP2C copy feedback & Share Status Modal
  const [copiedRaw, setCopiedRaw] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  // Flood area crowd reports
  const [floodReports, setFloodReports] = useState<FloodAreaReport[]>([]);
  const [mapDateFilter, setMapDateFilter] = useState<MapDateFilter>("all");
  const [mapPage, setMapPage] = useState(1);
  const [shelterPage, setShelterPage] = useState(1);
  const [mapFocusReport, setMapFocusReport] = useState<{
    id: string;
    lat: number;
    lng: number;
    seq: number;
  } | null>(null);

  // Modal Lapor Lokasi Terkena Banjir
  const [reportOpen, setReportOpen] = useState(false);
  const [repArea, setRepArea] = useState("");
  const [repLat, setRepLat] = useState<number | null>(null);
  const [repLng, setRepLng] = useState<number | null>(null);
  const [repDepth, setRepDepth] = useState<FloodDepth>("semata_kaki");
  const [repNote, setRepNote] = useState("");
  const [repBusy, setRepBusy] = useState(false);
  const [repMsg, setRepMsg] = useState("");
  const [repHoneypot, setRepHoneypot] = useState("");
  const repOpenedAtRef = useRef<number>(Date.now());
  const [repCooldownUntil, setRepCooldownUntil] = useState<number>(0);
  const [repCooldownSeconds, setRepCooldownSeconds] = useState<number>(0);
  const [locQuery, setLocQuery] = useState("");
  const [locResults, setLocResults] = useState<
    Array<{ displayName: string; shortName?: string; lat: number; lng: number }>
  >([]);
  const [locLoading, setLocLoading] = useState(false);
  const [locSearchError, setLocSearchError] = useState("");
  const locSearchAbortRef = useRef<AbortController | null>(null);
  const [gpsStatus, setGpsStatus] = useState("");

  useEffect(() => {
    if (reportOpen) {
      repOpenedAtRef.current = Date.now();
    } else {
      if (locSearchAbortRef.current) {
        locSearchAbortRef.current.abort();
        locSearchAbortRef.current = null;
      }
      setLocResults([]);
      setLocQuery("");
      setLocLoading(false);
      setLocSearchError("");
      setGpsStatus("");
      setRepMsg("");
      setRepHoneypot("");
    }
  }, [reportOpen]);

  useEffect(() => {
    if (repCooldownUntil <= Date.now()) {
      setRepCooldownSeconds(0);
      return;
    }
    const tick = () => {
      setRepCooldownSeconds(
        Math.max(0, Math.ceil((repCooldownUntil - Date.now()) / 1000))
      );
    };
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [repCooldownUntil]);

  function closeReportModal() {
    if (locSearchAbortRef.current) {
      locSearchAbortRef.current.abort();
      locSearchAbortRef.current = null;
    }
    setReportOpen(false);
    setLocResults([]);
    setLocQuery("");
    setLocLoading(false);
    setLocSearchError("");
    setGpsStatus("");
    setRepMsg("");
    setRepHoneypot("");
  }

  // Posko Evakuasi & Nomor Darurat
  const [shelters, setShelters] = useState<EvacuationShelter[]>([]);
  const [showFloodLayer, setShowFloodLayer] = useState(true);
  const [showShelterLayer, setShowShelterLayer] = useState(true);
  const [mapListTab, setMapListTab] = useState<"reports" | "shelters">("reports");
  const [focusShelter, setFocusShelter] = useState<{
    id: string;
    lat: number;
    lng: number;
    seq: number;
  } | null>(null);
  const [fitSheltersSeq, setFitSheltersSeq] = useState(0);
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [shelterModalOpen, setShelterModalOpen] = useState(false);
  const [shelterToast, setShelterToast] = useState<string | null>(null);
  const [mapSearchQuery, setMapSearchQuery] = useState("");
  const [userMapLoc, setUserMapLoc] = useState<{ lat: number; lng: number } | null>(null);

  async function loadShelters() {
    try {
      const res = await fetch("/api/shelters", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { shelters?: EvacuationShelter[] };
      if (Array.isArray(data.shelters)) setShelters(data.shelters);
    } catch {
      // Keep existing list on transient error
    }
  }

  async function loadFloodReports(ensureReport?: FloodAreaReport) {
    try {
      const res = await fetch(`/api/reports?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { reports?: FloodAreaReport[] };
      if (Array.isArray(data.reports)) {
        const list =
          ensureReport && !data.reports.some((r) => r.id === ensureReport.id)
            ? [ensureReport, ...data.reports]
            : data.reports;
        setFloodReports(list);
      }
    } catch {
      // Keep existing list on transient error
    }
  }

  async function loadStatus() {
    try {
      setLoading(true);
      const res = await fetch("/api/status", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as StatusResponse;
      setStatus(data);
      setError(null);
      if (data.latestReport || (data.history && data.history.length > 0)) {
        const hist = data.history ?? [];
        setSimCileungsi(getLatestStationTmaAcrossHistory(data.latestReport, hist, "cileungsi") ?? 50);
        setSimCikeas(getLatestStationTmaAcrossHistory(data.latestReport, hist, "cikeas") ?? 140);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal memuat data");
    } finally {
      setLoading(false);
    }
  }

  const hydratedRef = useRef(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const qTab = params.get("tab") ?? window.localStorage.getItem("siaga_p2c_active_tab");
      if (qTab === "kp2c" || qTab === "raw") setTab("raw");
      else if (qTab === "chart" || qTab === "grafik") setTab("chart");
      else if (qTab === "map" || qTab === "peta") setTab("map");
      else if (qTab === "notify" || qTab === "notif") setTab("notify");
      else if (qTab === "home" || qTab === "beranda") setTab("home");

      try {
        const savedPrefs = window.localStorage.getItem("siaga_p2c_notif_prefs");
        if (savedPrefs) {
          const parsed = JSON.parse(savedPrefs) as {
            minLevel?: AlertLevel;
            stations?: StationId[];
          };
          if (
            parsed.minLevel === "SIAGA_3" ||
            parsed.minLevel === "SIAGA_2" ||
            parsed.minLevel === "SIAGA_1"
          ) {
            setMinLevel(parsed.minLevel);
          }
          if (Array.isArray(parsed.stations) && parsed.stations.length > 0) {
            const valid = parsed.stations.filter((s): s is StationId =>
              ["cileungsi", "cikeas", "p2c", "bekasi"].includes(s)
            );
            if (valid.length > 0) setStations(valid);
          }
        }
      } catch {
        // Ignore malformed localStorage
      }
      hydratedRef.current = true;
    }

    loadStatus();
    loadFloodReports();
    loadShelters();
  }, []);

  useEffect(() => {
    if (!hydratedRef.current || typeof window === "undefined") return;
    try {
      window.localStorage.setItem("siaga_p2c_active_tab", tab);
      const url = new URL(window.location.href);
      if (tab === "home") url.searchParams.delete("tab");
      else url.searchParams.set("tab", tab === "raw" ? "kp2c" : tab);
      window.history.replaceState(null, "", url.toString());
    } catch {
      // Ignore storage/history error
    }
  }, [tab]);

  useEffect(() => {
    if (!hydratedRef.current || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        "siaga_p2c_notif_prefs",
        JSON.stringify({ minLevel, stations })
      );
    } catch {
      // Ignore storage error
    }
  }, [minLevel, stations]);

  useEffect(() => {
    if (
      !reportOpen &&
      !simOpen &&
      !shareOpen &&
      !emergencyOpen &&
      !shelterModalOpen &&
      !softPromptOpen &&
      !iosGuideOpen &&
      !androidInstallOfferOpen
    ) {
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [
    reportOpen,
    simOpen,
    shareOpen,
    emergencyOpen,
    shelterModalOpen,
    softPromptOpen,
    iosGuideOpen,
    androidInstallOfferOpen,
  ]);

  const latest = status?.latestReport ?? null;
  const historyList = useMemo(() => status?.history ?? [], [status?.history]);
  const effectiveReadings = useMemo(
    () => getLatestDayMergedReadings(latest, historyList),
    [latest, historyList]
  );

  const stationLevels = useMemo(
    () =>
      latest
        ? parseStationLevelsFromRawText(latest.rawText)
        : {
            cileungsi: "NORMAL" as AlertLevel,
            cikeas: "NORMAL" as AlertLevel,
            p2c: "NORMAL" as AlertLevel,
            bekasi: "NORMAL" as AlertLevel,
          },
    [latest]
  );

  const explicitSiagaLabels = useMemo(
    () => parseExplicitSiagaLabels(latest?.rawText),
    [latest?.rawText]
  );

  const highestStatus = useMemo(
    () => getHighestStationStatus(latest, explicitSiagaLabels),
    [latest, explicitSiagaLabels]
  );

  const primary = useMemo(
    () =>
      latest
        ? getPrimaryStation(latest, stationLevels)
        : { stationId: "p2c" as StationId, level: "NORMAL" as AlertLevel },
    [latest, stationLevels]
  );

  const arrivalInfo = useMemo(
    () =>
      latest
        ? getArrivalWindowText(latest, primary.stationId, stationLevels)
        : null,
    [latest, primary.stationId, stationLevels]
  );

  const prdStale = useMemo(
    () =>
      isReportDataStale(
        status?.lastCheckedAt ?? null,
        status?.latestLogStatus ?? null,
        primary.level,
        Date.now(),
        latest?.postedAt ?? null
      ),
    [status?.lastCheckedAt, status?.latestLogStatus, primary.level, latest?.postedAt]
  );

  const latestReadingByStation = (id: StationId) =>
    getLatestStationReadingAcrossHistory(latest, historyList, id);

  const actualCil = getLatestStationTmaAcrossHistory(latest, historyList, "cileungsi") ?? 50;
  const actualCik = getLatestStationTmaAcrossHistory(latest, historyList, "cikeas") ?? 140;
  const actualP2c = getLatestStationTmaAcrossHistory(latest, historyList, "p2c") ?? 170;

  const displayCil = simMode ? simCileungsi : actualCil;
  const displayCik = simMode ? simCikeas : actualCik;
  const projectedPeak = simMode
    ? projectP2CPeak(displayCil, displayCik)
    : projectP2CPeak(displayCil, displayCik, actualP2c);
  const simPreviewPeak = projectP2CPeak(simCileungsi, simCikeas);
  const displayP2c = simMode ? Math.round(projectedPeak * 0.82) : actualP2c;
  const isSyncError = status?.latestLogStatus === "error";
  const showWarningBanner = !loading && (isSyncError || prdStale || !latest);
  const bannerStyles = prdBannerStyle(highestStatus.info.severity);
  const activeBarStation: StationId = selectedBarStation ?? primary.stationId;
  const headerTime = latest ? formatReportHeaderTime(latest) : "";

  const dailyChartGroups = useMemo(() => {
    const allReports = status?.history ?? [];
    if (allReports.length === 0 && status?.latestReport) {
      return buildDailyChartGroups([status.latestReport]);
    }
    return buildDailyChartGroups(allReports);
  }, [status?.history, status?.latestReport]);

  const calendarSummaries = useMemo(() => {
    const allReports = status?.history ?? [];
    if (allReports.length === 0 && status?.latestReport) {
      return buildCalendarSummaryMap([status.latestReport]);
    }
    return buildCalendarSummaryMap(allReports);
  }, [status?.history, status?.latestReport]);

  const maxDateKey = useMemo(() => {
    const newestReportDate = dailyChartGroups.find((g) => /^\d{4}-\d{2}-\d{2}$/.test(g.dateKey))?.dateKey;
    const todayWib = getTodayWibDateKey();
    if (!newestReportDate) return todayWib;
    return newestReportDate > todayWib ? todayWib : newestReportDate;
  }, [dailyChartGroups]);

  const [fetchedDayGroups, setFetchedDayGroups] = useState<
    Record<string, DailyChartGroup | null>
  >({});
  const fetchedDayKeysRef = useRef<Set<string>>(new Set());

  const allDailyChartGroups = useMemo(() => {
    const existingKeys = new Set(dailyChartGroups.map((g) => g.dateKey));
    const extras = Object.values(fetchedDayGroups).filter(
      (g): g is DailyChartGroup => g !== null && !existingKeys.has(g.dateKey)
    );
    return [...dailyChartGroups, ...extras];
  }, [dailyChartGroups, fetchedDayGroups]);

  const effectiveStripStart = useMemo(
    () => stripStartDateKey ?? getDefaultStripStart(dailyChartGroups, 5),
    [stripStartDateKey, dailyChartGroups]
  );

  const dateStripSlots = useMemo(
    () => buildDateStripSlots(allDailyChartGroups, 5, effectiveStripStart),
    [allDailyChartGroups, effectiveStripStart]
  );

  const canShiftNext = addDaysToDateKey(effectiveStripStart, 4) < maxDateKey;
  const effectiveDateKey = selectedDateKey ?? dailyChartGroups[0]?.dateKey ?? null;

  useEffect(() => {
    if (tab !== "chart" || !effectiveDateKey) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDateKey)) return;
    if (dailyChartGroups.some((g) => g.dateKey === effectiveDateKey)) return;
    if (fetchedDayKeysRef.current.has(effectiveDateKey)) return;

    fetchedDayKeysRef.current.add(effectiveDateKey);
    let cancelled = false;
    fetch(`/api/tma/day?date=${encodeURIComponent(effectiveDateKey)}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { group?: DailyChartGroup | null } | null) => {
        if (cancelled || !data) return;
        setFetchedDayGroups((prev) => ({
          ...prev,
          [effectiveDateKey]: data.group ?? null,
        }));
      })
      .catch(() => {
        // Allow retry if network failed
        fetchedDayKeysRef.current.delete(effectiveDateKey);
      });

    return () => {
      cancelled = true;
    };
  }, [tab, effectiveDateKey, dailyChartGroups]);

  const activeMonthLabel = useMemo(() => {
    const key = dateStripSlots[dateStripSlots.length - 1]?.dateKey ?? effectiveDateKey ?? "";
    return key ? formatMonthYearLabel(key) : "";
  }, [effectiveDateKey, dateStripSlots]);

  const activeDayGroup = useMemo(() => {
    if (!effectiveDateKey) return null;
    return allDailyChartGroups.find((g) => g.dateKey === effectiveDateKey) ?? null;
  }, [allDailyChartGroups, effectiveDateKey]);

  const todayWibKey = getTodayWibDateKey();
  const yesterdayWibKey = addDaysToDateKey(todayWibKey, -1);

  const isViewingLatestDay =
    Boolean(activeDayGroup) &&
    activeDayGroup?.dateKey === todayWibKey &&
    activeDayGroup?.dateKey === dailyChartGroups[0]?.dateKey;

  const displayHeaderTime = useMemo(() => {
    if (tab === "chart" && effectiveDateKey) {
      const latestTimeOnDay = activeDayGroup?.points[activeDayGroup.points.length - 1]?.label;
      return formatSelectedDateHeader(effectiveDateKey, latestTimeOnDay);
    }
    return headerTime;
  }, [tab, effectiveDateKey, activeDayGroup, headerTime]);

  const chartPoints: ChartPoint[] = useMemo(() => {
    const base = activeDayGroup?.points ?? [];
    if (base.length === 0) return [];
    if (simMode && isViewingLatestDay) {
      const next = [...base];
      next[next.length - 1] = {
        ...next[next.length - 1],
        cileungsi: simCileungsi,
        cikeas: simCikeas,
        p2c: displayP2c,
      };
      return next;
    }
    return base;
  }, [activeDayGroup, simMode, isViewingLatestDay, simCileungsi, simCikeas, displayP2c]);

  const projectedSeries = useMemo(() => {
    if (simMode || !isViewingLatestDay || chartPoints.length === 0) return [];
    return projectP2CSeries(chartPoints);
  }, [chartPoints, simMode, isViewingLatestDay]);

  const effectiveProjectedPeak =
    !simMode && projectedSeries.length > 0
      ? Math.max(...projectedSeries.map((p) => p.p2c))
      : projectedPeak;

  // Map filtering & pagination

  const filteredMapReports = useMemo(() => {
    const q = mapSearchQuery.trim().toLowerCase();
    return floodReports.filter((r) => {
      if (mapDateFilter !== "all") {
        const key = toWibDateKeyFromIso(r.reportedAt);
        const matchesDate = mapDateFilter === "today" ? key === todayWibKey : key === yesterdayWibKey;
        if (!matchesDate) return false;
      }
      if (q) {
        const hay = `${r.areaName} ${r.note || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [floodReports, mapDateFilter, mapSearchQuery, todayWibKey, yesterdayWibKey]);

  const nearestFromUser = useMemo(() => {
    if (!userMapLoc) return null;
    let nearestFloodKm: number | null = null;
    for (const r of floodReports) {
      const d = calcDistanceKm(userMapLoc.lat, userMapLoc.lng, r.lat, r.lng);
      if (nearestFloodKm === null || d < nearestFloodKm) nearestFloodKm = d;
    }
    let nearestShelter: EvacuationShelter | null = null;
    let nearestShelterKm: number | null = null;
    for (const s of shelters) {
      if (s.pending || s.status === "Nonaktif") continue;
      const d = calcDistanceKm(userMapLoc.lat, userMapLoc.lng, s.lat, s.lng);
      if (nearestShelterKm === null || d < nearestShelterKm) {
        nearestShelterKm = d;
        nearestShelter = s;
      }
    }
    return { nearestFloodKm, nearestShelter, nearestShelterKm };
  }, [userMapLoc, floodReports, shelters]);

  const totalMapPages = Math.max(1, Math.ceil(filteredMapReports.length / MAP_REPORTS_PER_PAGE));
  const safeMapPage = Math.min(mapPage, totalMapPages);
  const paginatedMapReports = useMemo(() => {
    const start = (safeMapPage - 1) * MAP_REPORTS_PER_PAGE;
    return filteredMapReports.slice(start, start + MAP_REPORTS_PER_PAGE);
  }, [filteredMapReports, safeMapPage]);

  const totalShelterPages = Math.max(1, Math.ceil(shelters.length / SHELTERS_PER_PAGE));
  const safeShelterPage = Math.min(shelterPage, totalShelterPages);
  const paginatedShelters = useMemo(() => {
    const start = (safeShelterPage - 1) * SHELTERS_PER_PAGE;
    return shelters.slice(start, start + SHELTERS_PER_PAGE);
  }, [shelters, safeShelterPage]);

  function openStationInGrafik(id: StationId) {
    setSelectedBarStation(id);
    setSelectedDateKey(null);
    setStripStartDateKey(null);
    setTab("chart");
  }

  function handleSelectDateFromStrip(dateKey: string) {
    setSelectedDateKey(dateKey);
    setSimMode(false);
  }

  function handleSelectDateFromCalendar(dateKey: string) {
    if (!dateKey) return;
    const clamped = dateKey > maxDateKey ? maxDateKey : dateKey;
    setSelectedDateKey(clamped);
    setSimMode(false);
    if (!isDateInStrip(clamped, effectiveStripStart, 5)) {
      setStripStartDateKey(addDaysToDateKey(clamped, -4));
    }
  }

  function handleShiftStrip(deltaDays: number) {
    const nextStart = shiftStripStart(effectiveStripStart, deltaDays, maxDateKey, 5);
    setStripStartDateKey(nextStart);
  }

  const cleanRawText = useMemo(
    () => sanitizeKp2cRawText(latest?.rawText ?? ""),
    [latest?.rawText]
  );

  async function handleCopyRaw() {
    const text = cleanRawText.trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedRaw(true);
      window.setTimeout(() => setCopiedRaw(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  }

  function handleToggleStation(id: StationId) {
    setStations((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((s) => s !== id)
          : prev
        : [...prev, id]
    );
  }

  async function handleEnablePush() {
    const result = await push.subscribe();
    setSoftPromptOpen(false);
    if (result.ok && pwaInstall.mode === "prompt-ready") {
      if (postNotifTimerRef.current !== null) {
        window.clearTimeout(postNotifTimerRef.current);
      }
      postNotifTimerRef.current = window.setTimeout(() => {
        setAndroidInstallOfferOpen(true);
      }, 1300);
    }
  }

  async function handleTestPush() {
    await push.sendTestPush();
  }

  async function reverseGeocode(lat: number, lng: number) {
    try {
      const res = await fetch(
        `/api/geocode/reverse?lat=${lat}&lng=${lng}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        areaName?: string;
        objectName?: string;
      };
      const resolved = data.areaName?.trim() || data.objectName?.trim() || "";
      if (resolved) {
        setRepArea(resolved);
      }
    } catch {
      // keep existing repArea
    }
  }

  async function handleSearchLocation(e: React.FormEvent) {
    e.preventDefault();
    const q = locQuery.trim();
    if (!q) {
      setLocResults([]);
      setGpsStatus("");
      setLocSearchError(
        "Isi nama lokasi pada kolom pencarian terlebih dahulu, atau gunakan GPS."
      );
      return;
    }

    if (locSearchAbortRef.current) {
      locSearchAbortRef.current.abort();
    }

    const controller = new AbortController();
    locSearchAbortRef.current = controller;
    const timer = window.setTimeout(() => controller.abort(), 6000);

    setLocLoading(true);
    setLocSearchError("");
    setGpsStatus("");

    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`, {
        signal: controller.signal,
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Gagal mencari lokasi");
      const data = (await res.json()) as {
        results?: Array<{
          displayName: string;
          shortName?: string;
          lat: number;
          lng: number;
        }>;
      };
      const rows = Array.isArray(data.results) ? data.results : [];
      const mapped = rows.map((r) => ({
        displayName: r.displayName,
        shortName: r.shortName?.trim() || r.displayName.split(",")[0]?.trim() || r.displayName,
        lat: r.lat,
        lng: r.lng,
      }));
      setLocResults(mapped);
      if (mapped.length === 0) {
        setLocSearchError(
          "Lokasi tidak ditemukan. Coba kata kunci lain, gunakan GPS, atau ketuk langsung pada peta."
        );
      } else {
        setGpsStatus(
          `${mapped.length} lokasi ditemukan. Pilih salah satu untuk melihat preview di peta.`
        );
      }
    } catch (err: unknown) {
      if (
        err instanceof DOMException &&
        err.name === "AbortError" &&
        locSearchAbortRef.current !== controller
      ) {
        return;
      }
      setLocResults([]);
      setLocSearchError(
        "Pencarian melebihi batas waktu atau gagal. Silakan coba lagi, gunakan GPS, atau ketuk peta."
      );
    } finally {
      window.clearTimeout(timer);
      if (locSearchAbortRef.current === controller) {
        locSearchAbortRef.current = null;
        setLocLoading(false);
      }
    }
  }

  function handlePickSearchResult(item: {
    displayName: string;
    shortName?: string;
    lat: number;
    lng: number;
  }) {
    setRepLat(item.lat);
    setRepLng(item.lng);
    const areaLabel =
      item.shortName && item.shortName.length > 2
        ? `${item.shortName}, ${item.displayName.split(",").slice(1, 3).join(", ").trim()}`.replace(
            /,\s*$/,
            ""
          )
        : item.displayName.split(",").slice(0, 3).join(", ").trim();
    setRepArea(areaLabel.slice(0, 80));
    setLocResults([]);
    setLocSearchError("");
    setGpsStatus("Lokasi dipilih. Cek atau geser pin pada preview peta di bawah.");
  }

  function handleUseGps() {
    setLocSearchError("");
    if (!("geolocation" in navigator)) {
      setGpsStatus("GPS tidak tersedia di browser ini.");
      return;
    }
    setGpsStatus("Mengambil lokasi GPS...");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setRepLat(lat);
        setRepLng(lng);
        setGpsStatus("GPS berhasil diambil. Mengecek nama daerah...");
        await reverseGeocode(lat, lng);
        setGpsStatus("Lokasi GPS akurat siap dilaporkan.");
      },
      () => {
        setGpsStatus("Izin GPS ditolak. Cari nama daerah di kotak atas.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleMapClick(lat: number, lng: number) {
    setRepLat(lat);
    setRepLng(lng);
    setRepArea(`Lokasi (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
    setGpsStatus("Titik dipilih dari peta. Mengecek nama daerah...");
    setReportOpen(true);
    await reverseGeocode(lat, lng);
    setGpsStatus("Titik peta siap dilaporkan.");
  }

  async function handleSubmitFloodReport(e: React.FormEvent) {
    e.preventDefault();
    if (repCooldownSeconds > 0) {
      setRepMsg(`Tunggu ${repCooldownSeconds} detik sebelum mengirim laporan lagi.`);
      return;
    }
    if (repLat === null || repLng === null) {
      setRepMsg("Pilih lokasi lewat pencarian, GPS, atau ketuk peta terlebih dahulu.");
      return;
    }
    if (!repArea.trim()) {
      setRepMsg("Nama daerah wajib diisi.");
      return;
    }
    setRepBusy(true);
    setRepMsg("");
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          areaName: repArea.trim(),
          lat: repLat,
          lng: repLng,
          depth: repDepth,
          note: repNote.slice(0, 80),
          website: repHoneypot,
          openedAt: repOpenedAtRef.current,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        report?: FloodAreaReport;
        error?: string;
        retryAfterSeconds?: number;
      };
      if (!res.ok) {
        if (res.status === 429 && typeof data.retryAfterSeconds === "number") {
          setRepCooldownUntil(Date.now() + data.retryAfterSeconds * 1000);
        }
        throw new Error(data.error || "Gagal mengirim laporan");
      }
      const created = data.report;
      setRepNote("");
      setRepBusy(false);
      setRepCooldownUntil(Date.now() + 15_000);
      closeReportModal();
      setMapListTab("reports");
      setMapSearchQuery("");
      setMapDateFilter("all");
      setMapPage(1);
      if (created) {
        setFloodReports((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);
      }
      setTab("map");
      if (created) {
        setMapFocusReport({
          id: created.id,
          lat: created.lat,
          lng: created.lng,
          seq: Date.now(),
        });
      }
      await loadFloodReports(created);
    } catch (err: unknown) {
      setRepBusy(false);
      setRepMsg(err instanceof Error ? err.message : "Gagal mengirim laporan");
    }
  }

  const p2cSimLevel = classifyP2CLevel(simPreviewPeak);

  const desktopPageMeta: Record<TabId, { title: string; subtitle: string }> = {
    home: {
      title: "Beranda Pantauan TMA",
      subtitle: "Ringkasan status 4 pos pantau koridor Sungai Cileungsi–Cikeas–Bekasi",
    },
    chart: {
      title: "Grafik & Simulasi TMA",
      subtitle: "Riwayat tinggi muka air per jam dan simulasi dampak pertemuan P2C",
    },
    map: {
      title: "Peta Banjir & Posko Evakuasi",
      subtitle: `${filteredMapReports.length} titik banjir · ${shelters.length} posko evakuasi aktif`,
    },
    raw: {
      title: "Data",
      subtitle: "Teks laporan resmi @kp2c_info tanpa pengeditan dan ringkasan TMA",
    },
    notify: {
      title: "Pengaturan Notifikasi",
      subtitle: "Peringatan dini otomatis Web Push saat status siaga naik",
    },
  };

  const activeDesktopMeta = desktopPageMeta[tab];
  const mapBadgeText =
    floodReports.length > 99 ? "99+" : String(floodReports.length);

  return (
    <div className="min-h-screen bg-transparent relative">
      {/* DESKTOP FLOATING FROSTED LEFT SIDEBAR */}
      <aside className="hidden lg:flex lg:flex-col lg:justify-between fixed top-4 bottom-4 left-4 z-30 w-64 glass-card rounded-[28px] overflow-hidden">
        <div>
          {/* Brand Header */}
          <div className="h-[72px] px-5 flex items-center gap-3 border-b border-white/70">
            <div className="w-10 h-10 rounded-2xl bg-brand-dark flex items-center justify-center shadow-[0_6px_16px_rgba(29,78,216,0.28)] shrink-0 text-white">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="white"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M2 7c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
                <path d="M2 12c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
                <path d="M2 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
              </svg>
            </div>
            <div className="min-w-0">
              <p className="text-[16px] font-extrabold tracking-tight text-brand-dark leading-tight">
                Siaga P2C
              </p>
              <p className="text-[11px] font-medium text-[#636E82] truncate">
                Sungai Cileungsi–Cikeas
              </p>
            </div>
          </div>

          {/* 5 Main Nav Items */}
          <nav className="p-3.5 space-y-1.5">
            {(
              [
                { id: "home", label: "Beranda" },
                { id: "chart", label: "Grafik & Simulasi" },
                { id: "map", label: "Peta & Posko" },
                { id: "raw", label: "Data" },
                { id: "notify", label: "Notifikasi" },
              ] as const
            ).map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-full text-[13.5px] text-left transition-all cursor-pointer ${
                    active
                      ? "bg-brand-primary text-white font-bold shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)]"
                      : "text-[#535E72] font-semibold hover:bg-white/75 hover:text-[#171A21]"
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <NavIcon id={item.id} active={active} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === "map" && (
                    <span
                      className={`shrink-0 text-[10.5px] font-bold px-2 py-0.5 rounded-full ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-[#FDE2E4] text-[#BE123C]"
                      }`}
                    >
                      {mapBadgeText}
                    </span>
                  )}
                  {item.id === "notify" && push.state !== "active" && (
                    <span className="shrink-0 w-2 h-2 rounded-full bg-[#EA580C]" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer */}
        <div className="p-4 border-t border-white/70 space-y-3 bg-white/35">
          <div className="rounded-[20px] bg-gradient-to-br from-[#DDF5EC]/85 to-white/85 border border-white/90 p-3.5 space-y-1 shadow-sm">
            <div className="flex items-center gap-1.5">
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#10B981]" />
              </span>
              <span className="text-[10.5px] font-extrabold text-[#0F7657] uppercase tracking-wider">
                Live Data KP2C
              </span>
            </div>
            <p className="text-[11.5px] font-semibold text-[#171A21] leading-snug">
              {loading && !latest
                ? "Memuat data..."
                : displayHeaderTime || "Belum ada data"}
            </p>
          </div>

          <a
            href="/admin"
            className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-full glass-pill hover:bg-white/95 text-[13px] font-bold text-[#465166] text-left transition-all"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <svg
                className="w-4 h-4 shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </svg>
              <span className="truncate">Portal Admin</span>
            </span>
          </a>
        </div>
      </aside>

      {/* MAIN CONTENT SHELL */}
      <div className="max-w-md mx-auto lg:max-w-none lg:pl-[288px] min-h-screen bg-transparent relative pb-safe-dock lg:pb-10 flex flex-col">
        {/* DESKTOP STICKY FROSTED TOP BAR */}
        <header className="hidden lg:flex sticky top-0 z-20 h-[72px] bg-white/55 backdrop-blur-2xl border-b border-white/75 px-7 items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-[19px] font-extrabold tracking-tight text-[#171A21] leading-tight">
              {activeDesktopMeta.title}
            </h1>
            <p className="text-[12px] font-medium text-[#636E82]">
              {activeDesktopMeta.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full glass-pill hover:bg-white/95 active:scale-95 transition px-4 py-2 text-[12.5px] font-bold text-[#171A21] whitespace-nowrap cursor-pointer"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="18" cy="5" r="3" />
                <circle cx="6" cy="12" r="3" />
                <circle cx="18" cy="19" r="3" />
                <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
              </svg>
              <span>Bagikan Status</span>
            </button>

            <button
              type="button"
              onClick={() => setReportOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-emergency hover:bg-emergency-dark active:scale-95 transition px-4 py-2 text-[12.5px] font-bold text-white shadow-[0_8px_18px_-6px_rgba(220,38,38,0.4)] whitespace-nowrap cursor-pointer"
            >
              <span>+ Lapor Banjir</span>
            </button>

            <button
              type="button"
              onClick={() => setEmergencyOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#FDE2E4]/90 hover:bg-[#FBD0D5] active:scale-95 transition border border-white/90 px-4 py-2 text-[12.5px] font-bold text-[#BE123C] shadow-sm whitespace-nowrap cursor-pointer"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
              </svg>
              <span>Darurat 112</span>
            </button>
          </div>
        </header>

        {/* MOBILE HEADER (< 1024px) — iOS & Android Safe-Area Ready */}
        <header className="lg:hidden px-4 pt-safe space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-full bg-brand-dark flex items-center justify-center shadow-[0_6px_16px_rgba(29,78,216,0.28)] shrink-0 text-white">
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="white"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M2 7c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
                  <path d="M2 12c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
                  <path d="M2 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
                </svg>
              </div>
              <div className="min-w-0">
                <h1 className="text-[19px] font-extrabold tracking-tight text-brand-dark leading-tight truncate">
                  Siaga P2C
                </h1>
                <p className="text-[11.5px] font-medium text-[#636E82] truncate">
                  Pertemuan Sungai Cileungsi–Cikeas
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setEmergencyOpen(true)}
              aria-label="Buka Nomor Darurat Evakuasi"
              className="shrink-0 min-h-[40px] px-3.5 py-1.5 rounded-full bg-[#FDE2E4]/90 hover:bg-[#FBD0D5] border border-white/90 text-[#BE123C] text-[12px] font-extrabold flex items-center gap-1.5 shadow-[0_6px_16px_-4px_rgba(190,18,60,0.2)] active:scale-95 transition"
            >
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#E11D48] opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#E11D48]" />
              </span>
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
              </svg>
              <span>Darurat</span>
            </button>
          </div>

          <div className="inline-flex items-center gap-2 rounded-full glass-pill px-3.5 py-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] shrink-0" />
            <p className="text-[11.5px] font-semibold text-[#4B5568] leading-snug">
              {loading && !latest
                ? "Memuat data KP2C..."
                : `Data KP2C · ${displayHeaderTime || "Belum ada data"}`}
            </p>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 px-4 pt-4 lg:p-7 max-w-[1440px] w-full mx-auto space-y-4 lg:space-y-6">
        {error && (
          <div className="rounded-[22px] bg-[#FDE2E4]/90 backdrop-blur-md border border-white/90 p-3.5 text-xs text-[#BE123C] shadow-sm">
            Gagal memuat data terbaru ({error}).{" "}
            <button
              type="button"
              onClick={loadStatus}
              className="font-semibold underline ml-1"
            >
              Coba lagi
            </button>
          </div>
        )}

        {/* TAB 1: BERANDA */}
        {tab === "home" && (
          <div className="space-y-3.5">
            {loading && !latest ? (
              /* Neutral Loading Skeleton (mencegah flash hijau -> oren saat buka/refresh) */
              <div className="space-y-3.5 animate-pulse">
                <div className="rounded-2xl bg-[#E5E9E7] h-24 w-full" />
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="glass-card rounded-[26px] p-4 space-y-2.5"
                    >
                      <div className="flex justify-between">
                        <div className="h-4 w-32 rounded bg-[#E5E9E7]" />
                        <div className="h-4 w-14 rounded bg-[#E5E9E7]" />
                      </div>
                      <div className="h-7 w-24 rounded bg-[#E5E9E7]" />
                      <div className="h-2 w-full rounded-full bg-[#E9EEEC]" />
                      <div className="h-3 w-28 rounded bg-[#E5E9E7]" />
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {/* Banner Peringatan Utama — Soft Pastel Glassmorphism */}
                <section className={`rounded-[28px] p-4 sm:p-5 space-y-3.5 ${bannerStyles.bg}`}>
                  <div className="flex items-start gap-3">
                    <div
                      className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 mt-0.5 ${bannerStyles.iconWrap}`}
                    >
                      {highestStatus.info.severity === "NORMAL" ? (
                        <svg
                          width="20"
                          height="20"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M20 6 9 17l-5-5" />
                        </svg>
                      ) : (
                        <svg
                          width="20"
                          height="20"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.3"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                          <line x1="12" y1="9" x2="12" y2="13" />
                          <line x1="12" y1="17" x2="12.01" y2="17" />
                        </svg>
                      )}
                    </div>
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-[17px] lg:text-[19px] font-extrabold tracking-tight leading-snug">
                          {highestStatus.info.severity === "NORMAL"
                            ? "Semua pos Normal"
                            : `${highestStatus.info.label} di ${STATION_META[highestStatus.stationId].name}`}
                        </h2>
                        {showWarningBanner && (
                          <span
                            className={`shrink-0 text-[10.5px] font-bold px-2.5 py-0.5 rounded-full ${bannerStyles.badge}`}
                          >
                            {isSyncError ? "Cek Gagal" : "Belum Update"}
                          </span>
                        )}
                      </div>
                      <p className={`text-[12.5px] leading-relaxed font-medium ${bannerStyles.subtext}`}>
                        {arrivalInfo?.body ??
                          "Aliran Sungai Cileungsi, Cikeas, P2C, dan Bendung Bekasi masih dalam batas normal."}
                      </p>
                      {showWarningBanner && (
                        <p
                          className={`mt-2 rounded-2xl px-3 py-2 text-[11.5px] leading-snug font-medium ${bannerStyles.infoBar}`}
                        >
                          {isSyncError
                            ? `Info: Cek otomatis terakhir gagal (${status?.latestLogMessage || "gangguan sumber"}). Pantau langsung @kp2c_info.`
                            : `Info: Belum ada laporan baru dari KP2C sejak ${formatRelativeMinutes(latest?.postedAt ?? status?.lastCheckedAt ?? null)}. Tetap pantau @kp2c_info.`}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Signature Obsidian Pill CTA with White Circular Arrow */}
                  <div className="pt-0.5 flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => setShareOpen(true)}
                      className="w-full sm:w-auto inline-flex items-center justify-between sm:justify-center gap-3 rounded-full bg-brand-primary hover:bg-brand-dark active:scale-[0.98] transition pl-4 pr-1.5 py-1.5 text-[13px] font-bold text-white shadow-[0_10px_24px_-8px_rgba(37,99,235,0.38)] min-h-[44px] cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <circle cx="18" cy="5" r="3" />
                          <circle cx="6" cy="12" r="3" />
                          <circle cx="18" cy="19" r="3" />
                          <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                          <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                        </svg>
                        <span>Bagikan Kartu Status</span>
                      </span>
                      <span className="w-8 h-8 rounded-full bg-white text-brand-primary flex items-center justify-center shrink-0">
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M5 12h14" />
                          <path d="m12 5 7 7-7 7" />
                        </svg>
                      </span>
                    </button>
                  </div>
                </section>

                {/* Kartu Ajakan Install PWA & Alarm Banjir (otomatis hilang setelah terpasang & aktif) */}
                {(() => {
                  const showHomeInstallCard =
                    pwaInstall.mode === "in-app-browser" ||
                    pwaInstall.mode === "ios-safari" ||
                    (pwaInstall.mode === "prompt-ready" && !pwaInstall.cardDismissed);
                  const showHomeAlarmCard =
                    pwaInstall.mode !== "in-app-browser" &&
                    pwaInstall.mode !== "ios-safari" &&
                    push.state !== "active" &&
                    push.state !== "loading" &&
                    push.state !== "unsupported" &&
                    push.state !== "ios-needs-install";
                  if (!showHomeInstallCard && !showHomeAlarmCard) return null;
                  return (
                    <div
                      className={`grid grid-cols-1 ${
                        showHomeInstallCard && showHomeAlarmCard ? "lg:grid-cols-2" : ""
                      } gap-3.5`}
                    >
                      <PwaInstallCard
                        mode={pwaInstall.mode}
                        cardDismissed={pwaInstall.cardDismissed}
                        installing={pwaInstall.installing}
                        hideInstalledBadge={true}
                        onInstallClick={() => void pwaInstall.promptInstall()}
                        onDismiss={pwaInstall.dismissCard}
                        onShowIosGuide={() => setIosGuideOpen(true)}
                      />
                      <PushAlarmCard
                        installMode={pwaInstall.mode}
                        pushState={push.state}
                        minLevel={minLevel}
                        stations={stations}
                        isElevated={highestStatus.info.severity !== "NORMAL"}
                        busy={push.busy}
                        testBusy={push.testBusy}
                        statusMessage={push.statusMessage}
                        hideWhenActive={true}
                        onOpenSoftPrompt={() => setSoftPromptOpen(true)}
                        onQuickResubscribe={() => void push.quickResubscribe()}
                        onUnsubscribe={() => void push.unsubscribe()}
                        onSendTestPush={() => void handleTestPush()}
                        onShowIosGuide={() => setIosGuideOpen(true)}
                      />
                    </div>
                  );
                })()}

                {/* 4 Kartu Status Pos Pantau — 2x2 Bento Glass Tiles on Mobile, 4-col on Desktop */}
                <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
                  {STATION_ORDER.map((id) => {
                    const meta = STATION_META[id];
                    const reading = latestReadingByStation(id);
                    const tmaVal = reading?.tmaCm ?? null;
                    const sevInfo =
                      tmaVal !== null
                        ? getStationBarSeverity(id, tmaVal, explicitSiagaLabels[id], true)
                        : null;
                    const sev: StationBarSeverity = sevInfo?.severity ?? "NORMAL";
                    const cardStyle = stationCardStyle(sev, id === "p2c");
                    const pct =
                      tmaVal !== null
                        ? Math.max(6, Math.min(100, Math.round((tmaVal / meta.normalLimitCm) * 100)))
                        : 0;
                    const footerText =
                      id === "cileungsi"
                        ? "Ke P2C: 3–4 jam"
                        : id === "cikeas"
                          ? "Ke P2C: 2–3 jam"
                          : id === "p2c"
                            ? highestStatus.info.severity !== "NORMAL" && sev === "NORMAL"
                              ? "Belum terdampak"
                              : "Pertemuan hulu"
                            : "Dari P2C: 1,5–2 jam";

                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => openStationInGrafik(id)}
                        className={`w-full text-left rounded-[22px] border p-3.5 sm:p-4 lg:p-5 active:scale-[0.98] transition-all space-y-2.5 cursor-pointer ${cardStyle.card}`}
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <h3 className="text-[12.5px] sm:text-[13.5px] font-bold text-[#4B5568] leading-snug">
                            {meta.shortName}
                          </h3>
                          <span
                            className={`shrink-0 text-[10px] px-2 py-0.5 rounded-full leading-tight ${cardStyle.status}`}
                          >
                            {tmaVal !== null ? SEVERITY_LABEL[sev] : "–"}
                          </span>
                        </div>

                        <div className="flex items-baseline gap-1 flex-wrap">
                          <span className="text-[26px] sm:text-[28px] lg:text-[32px] font-extrabold tracking-tight text-[#171A21] leading-none tabular-nums">
                            {tmaVal !== null ? formatTma(tmaVal, reading?.isPlus) : "–"}
                          </span>
                          <span className="text-[11px] sm:text-[12px] font-medium text-[#636E82]">
                            cm / {meta.normalLimitCm}
                          </span>
                        </div>

                        <div className={`w-full h-1.5 rounded-full overflow-hidden ${cardStyle.track}`}>
                          <div
                            className={`h-full rounded-full ${cardStyle.fill}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>

                        <p className="text-[11px] font-medium text-[#636E82] truncate">
                          {footerText}
                          {reading?.weather ? ` · ${reading.weather}` : ""}
                        </p>
                      </button>
                    );
                  })}
                </section>

                {/* 12-Col Split: Bar Chart (7 cols) + Recent Feed & CTA (5 cols) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
                  <div className="lg:col-span-7">
                    <StationBarChart
                      stationId={activeBarStation}
                      readings={effectiveReadings}
                      rawText={latest?.rawText}
                      onChangeStation={(id) => setSelectedBarStation(id)}
                    />
                  </div>

                  <div className="lg:col-span-5 space-y-4">
                    {/* Desktop-Only Recent Flood Reports Feed */}
                    <section className="hidden lg:flex lg:flex-col glass-card rounded-[26px] p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-[15.5px] font-extrabold text-[#181D1B]">
                          Laporan Banjir Warga Terbaru
                        </h3>
                        <button
                          type="button"
                          onClick={() => {
                            setMapListTab("reports");
                            setTab("map");
                          }}
                          className="text-[12px] font-bold text-[#171A21] hover:underline whitespace-nowrap"
                        >
                          Buka Peta Lengkap →
                        </button>
                      </div>

                      {floodReports.length === 0 ? (
                        <p className="text-xs text-[#6B7772] py-6 text-center">
                          Belum ada laporan banjir warga saat ini.
                        </p>
                      ) : (
                        <div className="divide-y divide-[#E5E9E7]">
                          {floodReports.slice(0, 4).map((r) => {
                            const depthMeta = FLOOD_DEPTH_META[r.depth];
                            return (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => {
                                  setShowFloodLayer(true);
                                  setMapListTab("reports");
                                  setTab("map");
                                  setMapFocusReport({
                                    id: r.id,
                                    lat: r.lat,
                                    lng: r.lng,
                                    seq: Date.now(),
                                  });
                                }}
                                className="w-full text-left py-2.5 first:pt-1 last:pb-1 hover:bg-[#F4F6F5]/60 rounded-lg px-1.5 -mx-1.5 transition-colors"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-bold text-[#181D1B] truncate">
                                    {r.areaName}
                                  </span>
                                  <span
                                    className={`shrink-0 whitespace-nowrap text-[10px] font-bold px-2 py-0.5 rounded-full border ${depthBadgeClass(
                                      r.depth
                                    )}`}
                                  >
                                    {depthMeta.shortLabel}
                                  </span>
                                </div>
                                {r.note && (
                                  <p className="text-[11px] text-[#5F6B66] truncate mt-0.5">
                                    {r.note}
                                  </p>
                                )}
                                <p className="text-[10px] text-[#7D8E89] mt-0.5">
                                  {formatRelativeMinutes(r.reportedAt)} · Klik untuk lihat di peta
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </section>

                    {/* CTA Lapor Banjir & Nomor Darurat */}
                    <section className="glass-card rounded-[26px] p-4 space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-[14px] font-bold text-[#181D1B] leading-snug">
                          Daerah kamu sudah kena banjir?
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setTab("map");
                            setReportOpen(true);
                          }}
                          className="shrink-0 min-h-[44px] rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] active:scale-95 transition text-white text-[13px] font-bold px-4 py-2.5 shadow-sm"
                        >
                          Lapor Banjir
                        </button>
                      </div>
                      <div className="border-t border-[#E5E9E7] pt-2.5">
                        <button
                          type="button"
                          onClick={() => setEmergencyOpen(true)}
                          className="w-full min-h-[38px] text-left text-[12.5px] font-bold text-[#B91C1C] hover:text-[#991B1B] flex items-center justify-between gap-2 transition-colors"
                        >
                          <span>Butuh evakuasi darurat? Hubungi Nomor Darurat</span>
                          <span aria-hidden="true">→</span>
                        </button>
                      </div>
                    </section>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 2: GRAFIK */}
        {tab === "chart" && (
          <div className="space-y-4">
            {/* Selector Tanggal (sesuai desain HTML) */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[16px] font-bold text-[#181D1B]">
                  {activeMonthLabel || "Riwayat Harian"}
                </h2>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="5 hari sebelumnya"
                    onClick={() => handleShiftStrip(-5)}
                    className="w-8 h-8 rounded-full glass-pill flex items-center justify-center text-[#171A21] hover:bg-white/95 cursor-pointer active:scale-95 transition"
                  >
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="m15 18-6-6 6-6" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    aria-label="5 hari berikutnya"
                    disabled={!canShiftNext}
                    onClick={() => handleShiftStrip(5)}
                    className="w-8 h-8 rounded-full glass-pill flex items-center justify-center text-[#171A21] disabled:text-[#9AA5B8] hover:bg-white/95 active:scale-95 transition disabled:pointer-events-none cursor-pointer"
                  >
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                  </button>
                  <GrafikDatePicker
                    value={effectiveDateKey ?? ""}
                    maxDateKey={maxDateKey}
                    summaries={calendarSummaries}
                    onSelect={handleSelectDateFromCalendar}
                  />
                </div>
              </div>

              {/* 5-day Date Strip — Soft Glass Tiles + Obsidian Active Pill */}
              <div className="grid grid-cols-5 gap-2">
                {dateStripSlots.map((slot) => {
                  const isSelected = slot.dateKey === effectiveDateKey;
                  const statusColorClass = isSelected
                    ? slot.level === "SIAGA_1"
                      ? "text-rose-300"
                      : slot.level === "SIAGA_2" || slot.level === "SIAGA_3"
                        ? "text-amber-300"
                        : slot.level === "NORMAL"
                          ? "text-emerald-300"
                          : "text-white/75"
                    : slot.level === "SIAGA_1"
                      ? "text-[#BE123C]"
                      : slot.level === "SIAGA_2"
                        ? "text-[#C2410C]"
                        : slot.level === "SIAGA_3"
                          ? "text-[#A16207]"
                          : slot.level === "NORMAL"
                            ? "text-[#0F7657]"
                            : "text-[#9AA5B8]";

                  return (
                    <button
                      key={slot.dateKey}
                      type="button"
                      onClick={() => handleSelectDateFromStrip(slot.dateKey)}
                      className={`rounded-[20px] py-2.5 px-1 flex flex-col items-center justify-center transition-all active:scale-95 min-w-0 cursor-pointer ${
                        isSelected
                          ? "bg-brand-dark border border-brand-dark shadow-[0_10px_22px_-8px_rgba(29,78,216,0.45)]"
                          : "glass-tile hover:bg-white/95"
                      }`}
                    >
                      <span
                        className={`text-[10.5px] font-semibold leading-none ${
                          isSelected ? "text-white/75" : "text-[#636E82]"
                        }`}
                      >
                        {slot.weekday}
                      </span>
                      <span
                        className={`text-[17px] tabular-nums leading-snug mt-0.5 ${
                          isSelected ? "font-extrabold text-white" : "font-bold text-[#171A21]"
                        }`}
                      >
                        {slot.dayNum}
                      </span>
                      <span
                        className={`text-[10px] font-bold truncate max-w-full leading-none mt-0.5 ${statusColorClass}`}
                      >
                        {slot.level ? ALERT_LABEL[slot.level] : "–"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {simMode && isViewingLatestDay && (
              <div className="rounded-full glass-peach-tile px-4 py-2.5 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#7C2D12]">
                  Mode Simulasi Aktif (Hulu {simCileungsi}/{simCikeas} cm)
                </span>
                <button
                  type="button"
                  onClick={() => setSimMode(false)}
                  className="text-xs font-extrabold text-[#BE123C] underline shrink-0 cursor-pointer"
                >
                  Reset
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
              {/* Left 8 cols: ImpactChart */}
              <div className="lg:col-span-8">
                <ImpactChart
                  points={chartPoints}
                  projectedP2CPeakCm={effectiveProjectedPeak}
                  projectedPoints={simMode ? undefined : projectedSeries}
                  showProjection={isViewingLatestDay}
                  headerAction={
                    isViewingLatestDay ? (
                      <button
                        type="button"
                        onClick={() => setSimOpen(true)}
                        className="lg:hidden min-h-[36px] px-3.5 py-1.5 rounded-full bg-brand-primary text-white text-[11.5px] font-bold hover:bg-brand-dark active:scale-95 transition shrink-0 shadow-[0_6px_14px_-4px_rgba(37,99,235,0.35)]"
                      >
                        Coba Simulasi
                      </button>
                    ) : undefined
                  }
                />
              </div>

              {/* Right 4 cols: Inline Simulasi TMA P2C (Desktop, hanya hari ini) + 2x2 Batas Status */}
              <div className="lg:col-span-4 space-y-4 lg:space-y-5">
                {isViewingLatestDay && (
                <section className="hidden lg:block glass-card rounded-[26px] p-5 space-y-5">
                  <div>
                    <h3 className="text-[16px] font-extrabold text-[#171A21]">
                      Simulasi TMA P2C
                    </h3>
                    <p className="text-[12px] text-[#636E82] mt-0.5">
                      Geser slider hulu untuk estimasi proyeksi di P2C
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="desktop-sim-cileungsi"
                          className="text-[13px] font-bold text-[#171A21] flex items-center gap-2"
                        >
                          <span className="w-2.5 h-2.5 rounded-full bg-[#B0367A]" />
                          Hulu Cileungsi
                        </label>
                        <span className="text-[14px] font-extrabold font-mono text-[#B0367A] tabular-nums">
                          {simCileungsi} cm
                        </span>
                      </div>
                      <input
                        id="desktop-sim-cileungsi"
                        type="range"
                        min={20}
                        max={350}
                        step={5}
                        value={simCileungsi}
                        onChange={(e) => {
                          setSimCileungsi(Number(e.target.value));
                          if (isViewingLatestDay) setSimMode(true);
                        }}
                        className="w-full siaga-slider"
                      />
                      <div className="flex justify-between text-[10.5px] text-[#636E82]">
                        <span>20 cm</span>
                        <span>Normal ≤ 100</span>
                        <span>350 cm</span>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="desktop-sim-cikeas"
                          className="text-[13px] font-bold text-[#171A21] flex items-center gap-2"
                        >
                          <span className="w-2.5 h-2.5 rounded-full bg-[#475569]" />
                          Hulu Cikeas
                        </label>
                        <span className="text-[14px] font-extrabold font-mono text-[#475569] tabular-nums">
                          {simCikeas} cm
                        </span>
                      </div>
                      <input
                        id="desktop-sim-cikeas"
                        type="range"
                        min={50}
                        max={450}
                        step={5}
                        value={simCikeas}
                        onChange={(e) => {
                          setSimCikeas(Number(e.target.value));
                          if (isViewingLatestDay) setSimMode(true);
                        }}
                        className="w-full siaga-slider"
                      />
                      <div className="flex justify-between text-[10.5px] text-[#636E82]">
                        <span>50 cm</span>
                        <span>Normal ≤ 200</span>
                        <span>450 cm</span>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-[22px] glass-peach-tile p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[11.5px] font-semibold text-[#636E82]">
                          Estimasi Puncak P2C
                        </p>
                        <p className="text-[30px] font-extrabold font-mono text-[#171A21] leading-tight tabular-nums">
                          {simPreviewPeak}{" "}
                          <span className="text-[14px] font-sans font-semibold">cm</span>
                        </p>
                      </div>
                      <span
                        className={`text-xs font-bold px-3 py-1 rounded-full border ${levelBadgeClass(
                          p2cSimLevel
                        )}`}
                      >
                        {ALERT_LABEL[p2cSimLevel]}
                      </span>
                    </div>
                    <div className="border-t border-white/75 pt-2.5 grid grid-cols-2 gap-2 text-[11.5px]">
                      <div>
                        <p className="text-[#636E82]">Tiba di P2C</p>
                        <p className="font-bold text-[#171A21]">2–4 jam</p>
                      </div>
                      <div>
                        <p className="text-[#636E82]">Bendung Bekasi</p>
                        <p className="font-bold text-[#171A21]">3,5–5 jam</p>
                      </div>
                    </div>
                  </div>

                  {simMode && (
                    <button
                      type="button"
                      onClick={() => {
                        setSimMode(false);
                        setSimCileungsi(actualCil);
                        setSimCikeas(actualCik);
                      }}
                      className="w-full min-h-[40px] rounded-xl border border-[#E5EAE8] bg-[#F4F6F5] hover:bg-[#EAEFED] text-xs font-bold text-[#181D1B] transition-colors"
                    >
                      Reset ke Data Asli
                    </button>
                  )}
                </section>
                )}

                {/* 2x2 Batas Status Siaga P2C Grid */}
                <section className="glass-card rounded-[26px] p-4 lg:p-5 shadow-sm">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#6B7772] mb-3">
                    Batas Status Siaga P2C
                  </h3>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl bg-[#ECFDF3] border border-[#BBF7D0] p-3">
                      <p className="text-xs font-bold text-[#168055]">Normal</p>
                      <p className="text-sm font-extrabold tabular-nums text-[#181D1B] mt-0.5">
                        &lt; 350 cm
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#FEFCE8] border border-[#FEF08A] p-3">
                      <p className="text-xs font-bold text-[#A16207]">Siaga 3</p>
                      <p className="text-sm font-extrabold tabular-nums text-[#181D1B] mt-0.5">
                        350–449 cm
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#FFF7ED] border border-[#FED7AA] p-3">
                      <p className="text-xs font-bold text-[#C2410C]">Siaga 2</p>
                      <p className="text-sm font-extrabold tabular-nums text-[#181D1B] mt-0.5">
                        450–549 cm
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3">
                      <p className="text-xs font-bold text-[#C81E1E]">Siaga 1</p>
                      <p className="text-sm font-extrabold tabular-nums text-[#181D1B] mt-0.5">
                        ≥ 550 cm
                      </p>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: PETA */}
        {tab === "map" && (
          <div className="space-y-4">
            <section className="glass-card rounded-[26px] p-4 lg:p-3.5 shadow-sm space-y-3 lg:space-y-0 lg:flex lg:flex-wrap lg:items-center lg:justify-between lg:gap-3">
              <div className="flex items-center justify-between gap-3 lg:hidden">
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-[#181D1B]">
                    Peta Banjir &amp; Posko Evakuasi
                  </h2>
                  <p className="text-xs text-[#6B7772] mt-0.5">
                    {filteredMapReports.length} titik banjir · {shelters.length} posko · Ketuk peta
                    untuk lapor
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  className="shrink-0 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-bold shadow-sm transition-colors"
                >
                  + Lapor Banjir
                </button>
              </div>

              {/* 2 Independent Layer Toggles + Desktop Date Filter */}
              <div className="flex flex-wrap items-center gap-2 pt-1 lg:pt-0 border-t lg:border-t-0 border-[#E5EAE8]">
                <button
                  type="button"
                  onClick={() => setShowFloodLayer((v) => !v)}
                  className={`flex-1 lg:flex-none min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold border flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                    showFloodLayer
                      ? "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]"
                      : "bg-[#F4F6F5] text-[#6B7772] border-[#E5EAE8]"
                  }`}
                >
                  <span
                    className={`w-2.5 h-2.5 shrink-0 rounded-full ${
                      showFloodLayer ? "bg-[#DC2626]" : "bg-[#9CA3AF]"
                    }`}
                  />
                  <span>Titik Banjir ({formatCap999(filteredMapReports.length)})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowShelterLayer((v) => !v)}
                  className={`flex-1 lg:flex-none min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold border flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                    showShelterLayer
                      ? "glass-pill text-[#171A21]"
                      : "bg-[#F4F6F5] text-[#6B7772] border-[#E5EAE8]"
                  }`}
                >
                  <span
                    className={`w-2.5 h-2.5 shrink-0 rounded-sm ${
                      showShelterLayer ? "bg-brand-primary" : "bg-[#9AA5B8]"
                    }`}
                  />
                  <span>Posko Evakuasi ({formatCap999(shelters.length)})</span>
                </button>

                <span className="hidden lg:inline-block h-5 w-px bg-[#E5EAE8] mx-1" />

                {/* Desktop 1-line date filter in top toolbar */}
                <div className="hidden lg:flex items-center gap-1.5">
                  {(
                    [
                      { id: "all", label: "Semua Tanggal" },
                      { id: "today", label: "Hari Ini" },
                      { id: "yesterday", label: "Kemarin" },
                    ] as const
                  ).map((item) => {
                    const active = mapDateFilter === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setMapDateFilter(item.id);
                          setMapPage(1);
                        }}
                        className={`whitespace-nowrap px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                          active
                            ? "bg-brand-primary text-white border-brand-primary shadow-[0_6px_14px_-4px_rgba(37,99,235,0.35)]"
                            : "glass-pill text-[#535E72] hover:bg-white/95"
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShelterModalOpen(true)}
                className="hidden lg:inline-flex items-center rounded-full bg-brand-primary hover:bg-brand-dark px-4 py-2 text-xs font-bold text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] cursor-pointer whitespace-nowrap transition-colors"
              >
                + Usulkan Posko
              </button>
            </section>

            {shelterToast && (
              <div className="rounded-xl bg-[#ECFDF3] border border-[#BBF7D0] px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#166534]">{shelterToast}</span>
                <button
                  type="button"
                  onClick={() => setShelterToast(null)}
                  className="text-xs font-bold text-[#166534] underline shrink-0"
                >
                  Tutup
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-stretch">
              <div className="lg:col-span-8 lg:rounded-2xl lg:bg-white lg:border lg:border-[#E5EAE8] lg:p-3 lg:shadow-sm">
                <FloodMap
                  reports={filteredMapReports}
                  shelters={shelters}
                  showFloodLayer={showFloodLayer}
                  showShelterLayer={showShelterLayer}
                  focusReport={mapFocusReport}
                  focusShelter={focusShelter}
                  fitSheltersSeq={fitSheltersSeq}
                  mapHeightClass="h-[320px] lg:h-[560px]"
                  onMapClick={handleMapClick}
                  onUserLocationChange={setUserMapLoc}
                />
              </div>

              {/* 2-Subtab List: Laporan Warga | Posko Evakuasi */}
              <section className="lg:col-span-4 glass-card rounded-[26px] p-4 shadow-sm flex flex-col gap-3 lg:max-h-[635px]">
                {nearestFromUser && (
                  <div className="rounded-xl bg-[#EEF6F4] border border-[#BFDCD6] p-3 space-y-2 shrink-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11.5px] font-extrabold text-[#171A21] flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#2563EB]" />
                        Lokasi Anda Terdeteksi
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div className="rounded-lg bg-white p-2 border border-[#E5EAE8]">
                        <p className="text-[#5F6B66]">Banjir Terdekat</p>
                        <p className="font-extrabold font-mono text-[#C81E1E] text-[12.5px]">
                          {nearestFromUser.nearestFloodKm !== null
                            ? `${nearestFromUser.nearestFloodKm.toFixed(1)} km`
                            : "–"}
                        </p>
                      </div>
                      <div className="rounded-lg bg-white p-2 border border-[#E5EAE8]">
                        <p className="text-[#5F6B66]">Posko Terdekat</p>
                        <p className="font-extrabold font-mono text-[#2563EB] text-[12.5px]">
                          {nearestFromUser.nearestShelterKm !== null
                            ? `${nearestFromUser.nearestShelterKm.toFixed(1)} km`
                            : "–"}
                        </p>
                      </div>
                    </div>
                    {nearestFromUser.nearestShelter && (
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${nearestFromUser.nearestShelter.lat},${nearestFromUser.nearestShelter.lng}`}
                        target="_blank"
                        rel="noreferrer"
                        className="block w-full text-center rounded-full bg-brand-primary hover:bg-brand-dark py-2 shadow-sm cursor-pointer text-[11.5px] font-bold text-white transition-colors"
                      >
                        Rute Posko Terdekat →
                      </a>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5 bg-[#F4F6F5] p-1 rounded-xl border border-[#E5EAE8] shrink-0">
                  <button
                    type="button"
                    onClick={() => setMapListTab("reports")}
                    className={`min-h-[38px] px-2 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors ${
                      mapListTab === "reports"
                        ? "bg-white text-[#181D1B] shadow-sm"
                        : "text-[#6B7772] hover:text-[#181D1B]"
                    }`}
                  >
                    Laporan Warga ({formatCap999(filteredMapReports.length)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setMapListTab("shelters")}
                    className={`min-h-[38px] px-2 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors ${
                      mapListTab === "shelters"
                        ? "bg-brand-primary text-white shadow-sm"
                        : "text-[#6B7772] hover:text-[#181D1B]"
                    }`}
                  >
                    Posko Evakuasi ({formatCap999(shelters.length)})
                  </button>
                </div>

                {mapListTab === "reports" ? (
                  <>
                    {/* Search Input */}
                    <input
                      type="text"
                      value={mapSearchQuery}
                      onChange={(e) => {
                        setMapSearchQuery(e.target.value);
                        setMapPage(1);
                      }}
                      placeholder="Cari lokasi laporan..."
                      className="w-full min-h-[38px] rounded-xl border border-[#E5EAE8] bg-[#F4F6F5] px-3 text-xs text-[#181D1B] focus:outline-none focus:border-brand-primary/40 focus:bg-white shrink-0"
                    />

                    {/* Mobile 1-line date filter */}
                    <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 shrink-0">
                      {(
                        [
                          { id: "all", label: "Semua" },
                          { id: "today", label: "Hari Ini" },
                          { id: "yesterday", label: "Kemarin" },
                        ] as const
                      ).map((item) => {
                        const active = mapDateFilter === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setMapDateFilter(item.id);
                              setMapPage(1);
                            }}
                            className={`whitespace-nowrap shrink-0 min-h-[36px] px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                              active
                                ? "bg-brand-primary text-white border-brand-primary shadow-[0_6px_14px_-4px_rgba(37,99,235,0.35)]"
                                : "glass-pill text-[#535E72] hover:bg-white/95"
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>

                    {paginatedMapReports.length === 0 ? (
                      <p className="text-xs text-[#6B7772] py-4 text-center">
                        Belum ada laporan banjir warga pada filter ini.
                      </p>
                    ) : (
                      <div className="space-y-2 lg:flex-1 lg:overflow-y-auto lg:pr-0.5">
                      {paginatedMapReports.map((r) => {
                        const depthMeta = FLOOD_DEPTH_META[r.depth];
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() =>
                              setMapFocusReport({
                                id: r.id,
                                lat: r.lat,
                                lng: r.lng,
                                seq: Date.now(),
                              })
                            }
                            className="w-full text-left rounded-xl border border-[#E5EAE8] bg-[#F4F6F5]/60 hover:border-brand-primary/40 p-3 transition-colors"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-bold text-[#181D1B] break-words min-w-0">
                                {r.areaName}
                              </span>
                              <span
                                className={`shrink-0 whitespace-nowrap text-[10px] font-bold px-2 py-0.5 rounded-full border ${depthBadgeClass(
                                  r.depth
                                )}`}
                              >
                                {depthMeta.shortLabel}
                              </span>
                            </div>
                            {r.note && (
                              <p className="text-[11px] text-[#4B5853] mt-1 break-words">
                                {r.note}
                              </p>
                            )}
                            <p className="text-[10px] text-[#6B7772] mt-1">
                              {formatRelativeMinutes(r.reportedAt)} · Ketuk untuk lihat di peta
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* 1-line Pagination without arrows */}
                  {totalMapPages > 1 && (
                    <div className="flex items-center justify-between gap-2 pt-1 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={safeMapPage <= 1}
                        onClick={() => setMapPage((p) => Math.max(1, p - 1))}
                        className="min-h-[36px] px-3 py-1 rounded-xl border border-[#E5EAE8] bg-[#F4F6F5] text-xs font-semibold text-[#181D1B] disabled:opacity-40"
                      >
                        Sebelumnya
                      </button>
                      <span className="text-xs font-semibold text-[#6B7772]">
                        Hal. {safeMapPage} / {totalMapPages}
                      </span>
                      <button
                        type="button"
                        disabled={safeMapPage >= totalMapPages}
                        onClick={() => setMapPage((p) => Math.min(totalMapPages, p + 1))}
                        className="min-h-[36px] px-3 py-1 rounded-xl border border-[#E5EAE8] bg-[#F4F6F5] text-xs font-semibold text-[#181D1B] disabled:opacity-40"
                      >
                        Selanjutnya
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => setShelterModalOpen(true)}
                    className="w-full min-h-[42px] rounded-full glass-pill hover:bg-white/95 text-[#171A21] cursor-pointer text-xs font-bold transition-colors"
                  >
                    + Usulkan Posko Evakuasi
                  </button>

                  {shelters.length === 0 ? (
                    <p className="text-xs text-[#6B7772] py-4 text-center">
                      Belum ada posko evakuasi aktif yang terdaftar.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {paginatedShelters.map((s) => {
                        const statusPill =
                          s.status === "Aktif"
                            ? "bg-[#ECFDF3] text-[#168055] border-[#BBF7D0]"
                            : s.status === "Siaga"
                              ? "bg-[#FEFCE8] text-[#A16207] border-[#FEF08A]"
                              : s.status === "Penuh"
                                ? "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]"
                                : "bg-[#F4F6F5] text-[#6B7772] border-[#E5EAE8]";

                        return (
                          <div
                            key={s.id}
                            className="rounded-xl border border-[#E5EAE8] bg-[#F4F6F5]/60 p-3 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <h4 className="text-xs font-bold text-[#181D1B] break-words">
                                  {s.name}
                                </h4>
                                <p className="text-[11px] text-[#5F6B66] mt-0.5 break-words">
                                  {s.category}
                                </p>
                              </div>
                              <span
                                className={`shrink-0 whitespace-nowrap text-[10px] font-bold px-2 py-0.5 rounded-full border ${statusPill}`}
                              >
                                {s.status}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#4B5853]">
                              <span className="font-semibold text-[#171A21]">
                                {formatDistanceFromP2c(s.lat, s.lng)}
                              </span>
                              {s.pic && <span>· PIC: {s.pic}</span>}
                            </div>

                            {s.facilities.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {s.facilities.map((fac) => (
                                  <span
                                    key={fac}
                                    className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-white border border-[#E5EAE8] text-[#4B5853]"
                                  >
                                    {fac}
                                  </span>
                                ))}
                              </div>
                            )}

                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setShowShelterLayer(true);
                                  setFocusShelter({
                                    id: s.id,
                                    lat: s.lat,
                                    lng: s.lng,
                                    seq: Date.now(),
                                  });
                                }}
                                className="flex-1 min-h-[36px] rounded-lg bg-white border border-[#E5EAE8] hover:border-brand-primary/40 text-[#181D1B] text-[11px] font-bold transition-colors"
                              >
                                Lihat di Peta
                              </button>
                              <a
                                href={`https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`}
                                target="_blank"
                                rel="noreferrer"
                                className="flex-1 min-h-[36px] rounded-full bg-brand-primary hover:bg-brand-dark text-white shadow-sm cursor-pointer text-[11px] font-bold flex items-center justify-center transition-colors"
                              >
                                Rute
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* 1-line Pagination matching Laporan Warga */}
                  {totalShelterPages > 1 && (
                    <div className="flex items-center justify-between gap-2 pt-1 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={safeShelterPage <= 1}
                        onClick={() => setShelterPage((p) => Math.max(1, p - 1))}
                        className="min-h-[36px] px-3 py-1 rounded-xl border border-[#E5EAE8] bg-[#F4F6F5] text-xs font-semibold text-[#181D1B] disabled:opacity-40"
                      >
                        Sebelumnya
                      </button>
                      <span className="text-xs font-semibold text-[#6B7772]">
                        Hal. {safeShelterPage} / {totalShelterPages}
                      </span>
                      <button
                        type="button"
                        disabled={safeShelterPage >= totalShelterPages}
                        onClick={() => setShelterPage((p) => Math.min(totalShelterPages, p + 1))}
                        className="min-h-[36px] px-3 py-1 rounded-xl border border-[#E5EAE8] bg-[#F4F6F5] text-xs font-semibold text-[#181D1B] disabled:opacity-40"
                      >
                        Selanjutnya
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
            </div>
          </div>
        )}

        {/* TAB 4: KP2C */}
        {tab === "raw" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
            <section className="lg:col-span-7 glass-card rounded-[26px] p-4 lg:p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm lg:text-[16px] font-bold text-[#181D1B]">
                    Laporan Asli KP2C
                  </h2>
                  <a
                    href="https://x.com/kp2c_info"
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-semibold text-[#171A21] hover:underline"
                  >
                    @kp2c_info
                  </a>
                </div>
                <button
                  type="button"
                  onClick={handleCopyRaw}
                  disabled={!cleanRawText}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#E5EAE8] bg-[#F4F6F5] text-xs font-bold text-[#181D1B] hover:border-brand-primary/40 disabled:opacity-40"
                >
                  {copiedRaw ? "Tersalin ✓" : "Salin Teks"}
                </button>
              </div>

              <pre className="font-mono text-xs bg-[#F4F6F5] border border-[#E5EAE8] rounded-xl p-3.5 lg:p-4 lg:max-h-[540px] lg:overflow-y-auto whitespace-pre-wrap break-words text-[#181D1B] leading-relaxed">
                {cleanRawText || "Belum ada teks laporan KP2C."}
              </pre>

              <p className="text-[11px] text-[#6B7772]">
                Terakhir dicek otomatis: {formatRelativeMinutes(status?.lastCheckedAt ?? null)}
              </p>
            </section>

            <div className="lg:col-span-5 space-y-4 lg:space-y-5">
              {/* Desktop Parsed TMA Summary Table */}
              <section className="hidden lg:block glass-card rounded-[26px] p-5 shadow-sm space-y-3.5">
                <div>
                  <h3 className="text-[15.5px] font-extrabold text-[#181D1B]">
                    Ringkasan Hasil Parsing TMA
                  </h3>
                  <p className="text-xs text-[#5F6B66] mt-0.5">
                    {displayHeaderTime || "Data terbaru per pos"}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E5E7EB] overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-[#F4F6F5] text-[#5F6B66] border-b border-[#E5E7EB]">
                      <tr>
                        <th className="py-2.5 px-3 font-bold">Pos Pantau</th>
                        <th className="py-2.5 px-2.5 font-bold">Jam</th>
                        <th className="py-2.5 px-2.5 font-bold">TMA</th>
                        <th className="py-2.5 px-3 font-bold">Cuaca</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E7EB]">
                      {STATION_ORDER.map((id) => {
                        const r = latestReadingByStation(id);
                        return (
                          <tr key={id}>
                            <td className="py-2.5 px-3 font-semibold text-[#181D1B]">
                              {STATION_META[id].shortName}
                            </td>
                            <td className="py-2.5 px-2.5 font-mono text-[#5F6B66]">
                              {r?.observedTime ?? "–"}
                            </td>
                            <td className="py-2.5 px-2.5 font-mono font-bold text-[#181D1B]">
                              {r ? `${formatTma(r.tmaCm, r.isPlus)} cm` : "–"}
                            </td>
                            <td className="py-2.5 px-3 text-[#5F6B66]">
                              {r?.weather || "–"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Bottom Admin Access Card */}
              <section className="glass-card rounded-[26px] p-4 lg:p-5 shadow-sm space-y-2.5">
                <h3 className="text-sm font-bold text-[#181D1B]">
                  Akses Admin
                </h3>
                <p className="text-xs text-[#6B7772] leading-relaxed">
                  Akses Admin untuk input manual laporan dari KP2C
                </p>
                <a
                  href="/admin"
                  className="inline-flex items-center justify-center w-full min-h-[44px] rounded-full bg-brand-primary hover:bg-brand-dark text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] cursor-pointer text-xs font-bold transition-colors"
                >
                  Buka Portal Admin
                </a>
              </section>
            </div>
          </div>
        )}

        {/* TAB 5: NOTIF */}
        {tab === "notify" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
            <section className="lg:col-span-6 glass-card rounded-[26px] p-4 lg:p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#181D1B]">
                    Notifikasi Peringatan Dini
                  </h2>
                  <p className="text-xs text-[#6B7772] mt-0.5">
                    Kirim push alert langsung ke perangkat ini saat TMA naik.
                  </p>
                </div>
                <span
                  className={`shrink-0 text-[11px] font-bold px-2.5 py-1 rounded-full border ${
                    push.state === "active"
                      ? "bg-[#ECFDF3] text-[#168055] border-[#BBF7D0]"
                      : push.state === "denied"
                        ? "bg-[#FEF2F2] text-[#C81E1E] border-[#FECACA]"
                        : "bg-[#F4F6F5] text-[#6B7772] border-[#E5EAE8]"
                  }`}
                >
                  {push.state === "active"
                    ? "Aktif"
                    : push.state === "denied"
                      ? "Diblokir"
                      : push.state === "needs-resubscribe"
                        ? "Nonaktif"
                        : "Belum Aktif"}
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#181D1B] mb-1.5">
                  Level Siaga Minimum
                </label>
                <div className="relative">
                  <select
                    value={minLevel}
                    onChange={(e) => setMinLevel(e.target.value as AlertLevel)}
                    className="w-full min-h-[44px] appearance-none rounded-xl border border-[#E5EAE8] bg-[#F4F6F5] pl-3.5 pr-10 text-xs font-semibold text-[#181D1B]"
                  >
                    <option value="SIAGA_3">Siaga 3 ke atas (Waspada)</option>
                    <option value="SIAGA_2">Siaga 2 ke atas (Siaga Tinggi)</option>
                    <option value="SIAGA_1">Siaga 1 saja (Bahaya Kritis)</option>
                  </select>
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[#5F6B66]"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </div>
              </div>

              <div>
                <span className="block text-xs font-bold text-[#181D1B] mb-1.5">
                  Pos yang Dipantau
                </span>
                <div className="flex flex-wrap gap-2">
                  {STATION_ORDER.map((id) => {
                    const active = stations.includes(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => handleToggleStation(id)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                          active
                            ? "bg-brand-primary text-white border-brand-primary shadow-[0_6px_14px_-4px_rgba(37,99,235,0.35)]"
                            : "glass-pill text-[#535E72] hover:bg-white/95"
                        }`}
                      >
                        {STATION_META[id].name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 pt-1">
                {push.state === "active" ? (
                  <>
                    <button
                      type="button"
                      disabled={push.busy}
                      onClick={handleEnablePush}
                      className="w-full min-h-[44px] rounded-full bg-brand-primary hover:bg-brand-dark text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] cursor-pointer text-xs font-bold transition-colors disabled:opacity-40"
                    >
                      {push.busy ? "Menyimpan..." : "Simpan Preferensi Notifikasi"}
                    </button>
                    <button
                      type="button"
                      disabled={push.testBusy || push.busy}
                      onClick={handleTestPush}
                      className="w-full min-h-[44px] rounded-xl border border-[#E5EAE8] bg-[#F4F6F5] hover:border-brand-primary/40 text-xs font-bold text-[#181D1B] transition-colors disabled:opacity-40"
                    >
                      {push.testBusy ? "Mengirim..." : "Kirim Notif Tes"}
                    </button>
                    <button
                      type="button"
                      disabled={push.busy}
                      onClick={() => void push.unsubscribe()}
                      className="w-full min-h-[44px] rounded-xl border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-xs font-bold text-[#C81E1E] transition-colors disabled:opacity-40"
                    >
                      Matikan Notifikasi
                    </button>
                  </>
                ) : push.state === "needs-resubscribe" ? (
                  <button
                    type="button"
                    disabled={push.busy}
                    onClick={() => void push.quickResubscribe()}
                    className="w-full min-h-[44px] rounded-full bg-brand-primary hover:bg-brand-dark text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] cursor-pointer text-xs font-bold transition-colors disabled:opacity-40"
                  >
                    {push.busy ? "Mengaktifkan..." : "Aktifkan Ulang (1-Tap)"}
                  </button>
                ) : push.state === "ios-needs-install" ? (
                  <button
                    type="button"
                    onClick={() => setIosGuideOpen(true)}
                    className="w-full min-h-[44px] rounded-full bg-brand-primary hover:bg-brand-dark text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] cursor-pointer text-xs font-bold transition-colors"
                  >
                    Lihat Cara Pasang di iPhone (3 Langkah)
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={push.busy || push.state === "unsupported"}
                    onClick={() => setSoftPromptOpen(true)}
                    className="w-full min-h-[44px] rounded-full bg-brand-primary hover:bg-brand-dark text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] cursor-pointer text-xs font-bold transition-colors disabled:opacity-40"
                  >
                    Aktifkan Notifikasi
                  </button>
                )}
              </div>

              {push.state === "denied" && (
                <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 space-y-1">
                  <p className="text-xs font-extrabold text-[#991B1B]">
                    Notifikasi Diblokir di Browser
                  </p>
                  <p className="text-[11px] text-[#7F1D1D] leading-relaxed">
                    Ketuk ikon <strong>setelan / gembok</strong> di sebelah kiri URL Chrome
                    → pilih <strong>Izin</strong> → <strong>Aktifkan Notifikasi</strong>.
                  </p>
                </div>
              )}

              {push.state === "active" && (
                <p className="text-[11px] text-[#5F6B66] leading-snug bg-[#F8FAF9] rounded-xl p-2.5 border border-gray-100">
                  Notif tes tidak muncul? Pastikan notifikasi Chrome tidak dimatikan di{" "}
                  <strong>Pengaturan HP Android</strong>.
                </p>
              )}

              {push.statusMessage && (
                <p className="text-xs font-medium text-[#171A21] bg-[#EEF6F4] border border-[#CDE3DE] rounded-xl p-3">
                  {push.statusMessage}
                </p>
              )}
            </section>

            {/* Right 6 cols: Status PWA, Desktop Browser & iOS 16.4+ Guide */}
            <div className="lg:col-span-6 space-y-4">
              <PwaInstallCard
                mode={pwaInstall.mode}
                cardDismissed={false}
                installing={pwaInstall.installing}
                hideInstalledBadge={false}
                showDismiss={false}
                onInstallClick={() => void pwaInstall.promptInstall()}
                onDismiss={pwaInstall.dismissCard}
                onShowIosGuide={() => setIosGuideOpen(true)}
              />

              <section className="hidden lg:block glass-card rounded-[26px] p-5 space-y-2">
                <h3 className="text-[14.5px] font-extrabold text-[#181D1B]">
                  Notifikasi Browser Desktop (Chrome / Edge / Firefox)
                </h3>
                <p className="text-xs text-[#3A4641] leading-relaxed">
                  Klik <strong>Aktifkan Notifikasi</strong> lalu pilih{" "}
                  <strong>Allow (Izinkan)</strong> pada pop-up izin browser di pojok kiri atas
                  address bar. Notifikasi tetap masuk selama browser berjalan di latar belakang.
                </p>
              </section>

              {/* iOS 16.4+ PWA Hint Card */}
              <section className="glass-card rounded-[26px] p-4 lg:p-5 space-y-1.5">
                <h3 className="text-xs lg:text-[14.5px] font-bold lg:font-extrabold text-[#171A21] lg:text-[#181D1B]">
                  Pengguna iPhone / iPad (iOS 16.4+)
                </h3>
                <p className="text-xs text-[#2F4F4A] lg:text-[#3A4641] leading-relaxed">
                  Agar notifikasi berjalan di iOS, buka halaman ini di Safari, ketuk ikon{" "}
                  <strong>Bagikan (Share)</strong>, pilih{" "}
                  <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>, lalu buka
                  aplikasi dari ikon tersebut sebelum menekan <strong>Aktifkan Notifikasi</strong>.
                </p>
              </section>
            </div>
          </div>
        )}
      </main>

      {/* Floating Frosted Glass Bottom Dock (Mobile only — iOS & Android Safe-Area) */}
      <nav
        aria-label="Navigasi Utama"
        className="lg:hidden fixed bottom-safe-dock left-1/2 -translate-x-1/2 z-30 glass-dock rounded-full px-2.5 py-2 flex items-center gap-1.5 max-w-[calc(100vw-24px)]"
      >
        {(
          [
            { id: "home", label: "Beranda" },
            { id: "chart", label: "Grafik" },
            { id: "map", label: "Peta" },
            { id: "raw", label: "Data" },
            { id: "notify", label: "Notif" },
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              aria-label={item.label}
              aria-current={active ? "page" : undefined}
              className={`relative flex flex-col items-center justify-center w-[54px] h-[52px] rounded-full transition-all active:scale-95 ${
                active
                  ? "glass-orb-active text-brand-primary"
                  : "text-[#636E82] hover:bg-white/60"
              }`}
            >
              <div className="relative">
                <NavIcon id={item.id} active={active} />
                {item.id === "notify" && push.state !== "active" && (
                  <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-[#EA580C] ring-2 ring-white" />
                )}
              </div>
              <span
                className={`text-[9.5px] leading-none mt-0.5 ${
                  active ? "font-extrabold text-brand-primary" : "font-semibold text-[#636E82]"
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Bottom-Sheet / Centered Modal: Simulasi TMA P2C (Glass Sheet) */}
      {simOpen && (
        <div
          className="fixed inset-0 z-[1100] bg-[#15171C]/35 backdrop-blur-sm flex items-end lg:items-center justify-center lg:p-4"
          onClick={() => setSimOpen(false)}
        >
          <div
            className="w-full max-w-md glass-sheet rounded-t-[32px] lg:rounded-[28px] p-5 pb-safe-sheet space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-[#CBD5E1] mx-auto lg:hidden -mt-1 mb-1" />
            <div className="flex items-center justify-between">
              <h3 className="text-[17px] font-extrabold tracking-tight text-[#171A21]">
                Simulasi TMA P2C
              </h3>
              <button
                type="button"
                onClick={() => setSimOpen(false)}
                className="w-9 h-9 rounded-full glass-pill flex items-center justify-center text-sm font-bold text-[#636E82] active:scale-95 transition"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3.5">
              <div>
                <div className="flex justify-between text-xs font-bold mb-1.5">
                  <span className="text-[#171A21]">Hulu Cileungsi</span>
                  <span className="tabular-nums text-[#B0367A]">{simCileungsi} cm</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={400}
                  step={5}
                  value={simCileungsi}
                  onChange={(e) => setSimCileungsi(Number(e.target.value))}
                  className="w-full siaga-slider"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-bold mb-1.5">
                  <span className="text-[#171A21]">Hulu Cikeas</span>
                  <span className="tabular-nums text-[#475569]">{simCikeas} cm</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={400}
                  step={5}
                  value={simCikeas}
                  onChange={(e) => setSimCikeas(Number(e.target.value))}
                  className="w-full siaga-slider"
                />
              </div>
            </div>

            <div className="rounded-[22px] glass-peach-tile p-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] text-[#636E82] font-semibold">
                  Estimasi Puncak P2C
                </p>
                <p className="text-2xl font-extrabold tabular-nums text-[#171A21]">
                  {simPreviewPeak} cm
                </p>
              </div>
              <span
                className={`text-xs font-bold px-3 py-1 rounded-full border ${levelBadgeClass(
                  p2cSimLevel
                )}`}
              >
                {ALERT_LABEL[p2cSimLevel]}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setSimMode(false);
                  setSimCileungsi(actualCil);
                  setSimCikeas(actualCik);
                  setSimOpen(false);
                }}
                className="min-h-[46px] rounded-full glass-pill text-xs font-bold text-[#171A21] active:scale-95 transition"
              >
                Reset ke Data Asli
              </button>
              <button
                type="button"
                onClick={() => {
                  setSimMode(true);
                  setSimOpen(false);
                }}
                className="min-h-[46px] rounded-full bg-brand-primary hover:bg-brand-dark text-xs font-bold text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] active:scale-95 transition"
              >
                Terapkan ke Grafik
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Lapor Lokasi Terkena Banjir */}
      {reportOpen && (
        <div className="fixed inset-0 z-[1100] bg-black/45 flex items-end lg:items-center justify-center p-0 lg:p-4">
          <div className="w-full max-w-md lg:max-w-lg bg-white rounded-t-3xl lg:rounded-2xl max-h-[90dvh] lg:max-h-[88vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 pt-4 pb-3 border-b border-[#E5EAE8] shrink-0 flex items-center justify-between gap-3">
              <h3 className="text-base font-bold text-[#181D1B]">
                Lapor Lokasi Terkena Banjir
              </h3>
              <button
                type="button"
                onClick={closeReportModal}
                aria-label="Tutup modal"
                className="w-8 h-8 rounded-full bg-[#F4F6F5] hover:bg-[#E5EAE8] flex items-center justify-center text-sm font-bold text-[#6B7772] shrink-0"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">

            <div className="space-y-2">
              <form onSubmit={handleSearchLocation} className="flex gap-2">
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    autoComplete="off"
                    maxLength={100}
                    value={locQuery}
                    onChange={(e) => {
                      setLocQuery(e.target.value.slice(0, 100));
                      if (locSearchError) setLocSearchError("");
                    }}
                    placeholder="Cari lokasi (mis. Vila Nusa Indah)"
                    className="w-full min-h-[44px] rounded-xl border border-[#E5EAE8] bg-[#F4F6F5] pl-3 pr-10 text-xs text-[#181D1B] focus:outline-none focus:border-brand-primary/40 focus:bg-white"
                  />
                  {locQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setLocQuery("");
                        setLocResults([]);
                        setLocSearchError("");
                        setGpsStatus("");
                      }}
                      aria-label="Hapus pencarian"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-gray-200 hover:bg-gray-300 text-gray-600 text-xs font-bold flex items-center justify-center"
                    >
                      ×
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={locLoading}
                  className="min-h-[44px] px-4 rounded-full bg-brand-primary hover:bg-brand-dark text-white shadow-[0_6px_14px_-4px_rgba(37,99,235,0.35)] cursor-pointer text-xs font-bold shrink-0 disabled:opacity-50 transition-colors"
                >
                  {locLoading ? "..." : "Cari"}
                </button>
              </form>

              {locSearchError && (
                <p className="text-[11.5px] font-semibold text-[#C81E1E] bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-3 py-2">
                  {locSearchError}
                </p>
              )}
            </div>

            {locResults.length > 0 && (
              <div className="rounded-xl border border-[#CDE3DE] bg-[#F8FAF9] divide-y divide-[#E5EAE8] max-h-52 overflow-y-auto shadow-sm">
                {locResults.map((item, idx) => {
                  const isPicked =
                    repLat !== null &&
                    repLng !== null &&
                    Math.abs(repLat - item.lat) < 0.0001 &&
                    Math.abs(repLng - item.lng) < 0.0001;
                  return (
                    <button
                      key={`${item.lat}-${item.lng}-${idx}`}
                      type="button"
                      onClick={() => handlePickSearchResult(item)}
                      className={`w-full text-left px-3 py-2.5 transition-colors space-y-1 ${
                        isPicked ? "bg-[#EEF6F4]" : "hover:bg-white"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-bold text-[#181D1B] break-words">
                          {item.shortName || item.displayName.split(",")[0]}
                        </span>
                        <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-[#CDE3DE] text-[#171A21]">
                          {formatDistanceFromP2c(item.lat, item.lng)}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#5F6B66] line-clamp-2 break-words">
                        {item.displayName}
                      </p>
                      <p className="text-[10px] font-mono text-[#6B7772] tabular-nums">
                        {item.lat.toFixed(5)}, {item.lng.toFixed(5)}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={handleUseGps}
              className="w-full min-h-[44px] rounded-full bg-white hover:bg-brand-soft border border-blue-100 text-xs font-bold text-brand-primary shadow-sm cursor-pointer transition-colors"
            >
              Gunakan GPS Saya
            </button>

            {gpsStatus && <p className="text-[11px] text-[#171A21] font-medium">{gpsStatus}</p>}

            <LocationPreviewMap
              lat={repLat}
              lng={repLng}
              onChange={(nextLat, nextLng) => {
                setRepLat(nextLat);
                setRepLng(nextLng);
                setLocSearchError("");
                void reverseGeocode(nextLat, nextLng);
              }}
            />

            <form onSubmit={handleSubmitFloodReport} className="space-y-3">
              {/* Honeypot field (anti-bot) */}
              <input
                type="text"
                name="website"
                value={repHoneypot}
                onChange={(e) => setRepHoneypot(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="hidden"
              />
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-xs font-bold text-[#181D1B]">
                    Nama Daerah / Komplek
                  </label>
                  <span className="text-[11px] text-[#6B7772] tabular-nums shrink-0">
                    {repArea.length}/80
                  </span>
                </div>
                <input
                  type="text"
                  maxLength={80}
                  value={repArea}
                  onChange={(e) => setRepArea(e.target.value.slice(0, 80))}
                  placeholder="Contoh: PGP Blok C, Jatiasih"
                  required
                  className="w-full min-h-[44px] rounded-xl border border-[#E5EAE8] bg-[#F4F6F5] px-3 text-xs text-[#181D1B]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#181D1B] mb-1">
                  Perkiraan Ketinggian Air
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(FLOOD_DEPTH_META) as FloodDepth[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setRepDepth(d)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-left transition-colors ${
                        repDepth === d
                          ? "bg-brand-primary text-white border-brand-primary shadow-[0_6px_14px_-4px_rgba(37,99,235,0.4)]"
                          : "bg-brand-soft text-brand-dark border-blue-100 hover:bg-blue-100/70"
                      }`}
                    >
                      <p className="text-xs font-bold">{FLOOD_DEPTH_META[d].label}</p>
                      <p
                        className={`text-[10px] ${
                          repDepth === d ? "text-white/85" : "text-brand-primary/80"
                        }`}
                      >
                        {FLOOD_DEPTH_META[d].shortLabel}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-[#181D1B]">
                    Catatan Singkat (Opsional)
                  </label>
                  <span className="text-[11px] text-[#6B7772] tabular-nums">
                    {repNote.length}/80
                  </span>
                </div>
                <input
                  type="text"
                  maxLength={80}
                  value={repNote}
                  onChange={(e) => setRepNote(e.target.value.slice(0, 80))}
                  placeholder="Mis. Air mulai masuk jalan utama"
                  className="w-full min-h-[44px] rounded-xl border border-[#E5EAE8] bg-[#F4F6F5] px-3 text-xs text-[#181D1B]"
                />
              </div>

              {repMsg && (
                <p className="text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-2.5">
                  {repMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={repBusy || repCooldownSeconds > 0}
                className="w-full min-h-[44px] rounded-xl bg-emergency hover:bg-emergency-dark text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
              >
                {repBusy
                  ? "Mengirim Laporan..."
                  : repCooldownSeconds > 0
                    ? `Tunggu ${repCooldownSeconds} dtk...`
                    : "Kirim Laporan"}
              </button>
            </form>
            </div>
          </div>
        </div>
      )}

      <ShareStatusModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        report={latest}
        effectiveReadings={effectiveReadings}
        headerTime={headerTime}
        highestStationId={highestStatus.stationId}
        highestSeverity={highestStatus.info.severity}
        highestLabel={highestStatus.info.label}
        summaryText={
          arrivalInfo?.body ??
          "Aliran Sungai Cileungsi, Cikeas, P2C, dan Bendung Bekasi masih dalam batas normal."
        }
        explicitSiagaLabels={explicitSiagaLabels}
      />

      <EmergencySheet
        open={emergencyOpen}
        onClose={() => setEmergencyOpen(false)}
        onGoToShelters={() => {
          setEmergencyOpen(false);
          setTab("map");
          setShowShelterLayer(true);
          setMapListTab("shelters");
          setFitSheltersSeq((s) => s + 1);
        }}
      />

      <ShelterModal
        open={shelterModalOpen}
        mode="suggest"
        onClose={() => setShelterModalOpen(false)}
        onSuccess={() => {
          setShelterModalOpen(false);
          setShelterToast(
            "Usulan posko diterima! Menunggu verifikasi admin sebelum tampil di peta."
          );
          loadShelters();
        }}
      />

      <SoftPromptSheet
        open={softPromptOpen}
        minLevel={minLevel}
        stations={stations}
        busy={push.busy}
        onChangeMinLevel={setMinLevel}
        onToggleStation={handleToggleStation}
        onConfirm={() => void handleEnablePush()}
        onClose={() => setSoftPromptOpen(false)}
      />

      <IosInstallGuideSheet
        open={iosGuideOpen}
        onClose={() => setIosGuideOpen(false)}
      />

      <AndroidPostNotifInstallSheet
        open={androidInstallOfferOpen}
        installing={pwaInstall.installing}
        onInstall={() => {
          setAndroidInstallOfferOpen(false);
          void pwaInstall.promptInstall();
        }}
        onClose={() => setAndroidInstallOfferOpen(false)}
      />
      </div>
    </div>
  );
}
