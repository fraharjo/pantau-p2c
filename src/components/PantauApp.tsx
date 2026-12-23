"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import ImpactChart, { type ChartPoint } from "@/components/ImpactChart";
import FloodMap from "@/components/FloodMap";
import StationBarChart from "@/components/StationBarChart";
import {
  ALERT_LABEL,
  FLOOD_DEPTH_META,
  STATION_META,
  addDaysToDateKey,
  buildDailyChartGroups,
  buildDateStripSlots,
  classifyP2CLevel,
  formatDateKeyLabel,
  formatMonthYearLabel,
  formatReportHeaderTime,
  formatSelectedDateHeader,
  formatTma,
  getArrivalWindowText,
  getDefaultStripStart,
  getEffectiveReadings,
  getHighestStationStatus,
  getLatestStationTma,
  getPrimaryStation,
  getStationBarSeverity,
  getTodayWibDateKey,
  isDateInStrip,
  isReportDataStale,
  parseExplicitSiagaLabels,
  parseReadingsFromRawText,
  parseStationLevelsFromRawText,
  projectP2CPeak,
  shiftStripStart,
} from "@/lib/flood";
import type {
  AlertLevel,
  FloodAreaReport,
  FloodDepth,
  StationId,
  StatusResponse,
} from "@/lib/types";

type TabId = "home" | "chart" | "map" | "raw" | "notify";

function prdBannerStyle(level: AlertLevel) {
  if (level === "SIAGA_1") {
    return {
      bg: "bg-[#B3201B] text-white",
      cardBorder: "border-[#B3201B]",
      statusText: "text-[#B3201B]",
      bar: "bg-[#B3201B]",
    };
  }
  if (level === "SIAGA_2") {
    return {
      bg: "bg-[#E8710A] text-[#14201C]",
      cardBorder: "border-[#E8710A]",
      statusText: "text-[#C25B00]",
      bar: "bg-[#E8710A]",
    };
  }
  if (level === "SIAGA_3") {
    return {
      bg: "bg-[#F2C200] text-[#14201C]",
      cardBorder: "border-[#F2C200]",
      statusText: "text-[#9A7B00]",
      bar: "bg-[#F2C200]",
    };
  }
  return {
    bg: "bg-[#1B7F4B] text-white",
    cardBorder: "border-[#DDE3E0]",
    statusText: "text-[#1B7F4B]",
    bar: "bg-[#1B7F4B]",
  };
}

function formatRelativeMinutes(iso: string | null): string {
  if (!iso) return "belum dicek";
  const diffMin = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (diffMin < 1) return "baru saja";
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 24) return `${diffHours} jam lalu`;
  return new Date(iso).toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function NavIcon({ id, active }: { id: TabId; active: boolean }) {
  const stroke = active ? "#2F6B66" : "#55645E";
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

  const [simMode, setSimMode] = useState(false);
  const [simCileungsi, setSimCileungsi] = useState(50);
  const [simCikeas, setSimCikeas] = useState(140);
  const [selectedBarStation, setSelectedBarStation] = useState<StationId | null>(null);
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [stripStartDateKey, setStripStartDateKey] = useState<string | null>(null);
  const datePickerRef = useRef<HTMLInputElement | null>(null);

  const [minLevel, setMinLevel] = useState<AlertLevel>("SIAGA_3");
  const [stations, setStations] = useState<StationId[]>(["p2c", "cileungsi", "cikeas"]);
  const [pushState, setPushState] = useState<"idle" | "subscribed" | "unsupported" | "error">("idle");
  const [pushMsg, setPushMsg] = useState("");
  const [testPushBusy, setTestPushBusy] = useState(false);

  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string>("");
  const [pasteText, setPasteText] = useState<string>("");

  // Flood area crowd reports (geocoded via OpenStreetMap Nominatim + GPS)
  const [floodReports, setFloodReports] = useState<FloodAreaReport[]>([]);
  const [reportOpen, setReportOpen] = useState(false);
  const [repArea, setRepArea] = useState("");
  const [repLat, setRepLat] = useState<number | null>(null);
  const [repLng, setRepLng] = useState<number | null>(null);
  const [repDepth, setRepDepth] = useState<FloodDepth>("semata_kaki");
  const [repNote, setRepNote] = useState("");
  const [repBusy, setRepBusy] = useState(false);
  const [repMsg, setRepMsg] = useState("");
  const [locQuery, setLocQuery] = useState("");
  const [locResults, setLocResults] = useState<
    Array<{ displayName: string; lat: number; lng: number }>
  >([]);
  const [locLoading, setLocLoading] = useState(false);
  const [gpsStatus, setGpsStatus] = useState("");
  const [mapFocus, setMapFocus] = useState<{ lat: number; lng: number } | null>(null);

  async function loadFloodReports() {
    try {
      const res = await fetch("/api/reports", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { reports?: FloodAreaReport[] };
      if (Array.isArray(data.reports)) setFloodReports(data.reports);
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
      if (data.latestReport) {
        setSimCileungsi(getLatestStationTma(data.latestReport, "cileungsi") ?? 50);
        setSimCikeas(getLatestStationTma(data.latestReport, "cikeas") ?? 140);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal memuat data");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!reportOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [reportOpen]);

  useEffect(() => {
    loadStatus();
    loadFloodReports();
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    if (
      typeof window !== "undefined" &&
      (!("Notification" in window) || !("serviceWorker" in navigator))
    ) {
      setPushState("unsupported");
    }
  }, []);

  const latest = status?.latestReport ?? null;
  const effectiveReadings = useMemo(
    () => (latest ? getEffectiveReadings(latest) : []),
    [latest]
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
        primary.level
      ),
    [status?.lastCheckedAt, status?.latestLogStatus, primary.level]
  );

  const latestReadingByStation = (id: StationId) => {
    const matches = effectiveReadings.filter((r) => r.stationId === id);
    return matches.length > 0 ? matches[matches.length - 1] : null;
  };

  const actualCil = latest ? (getLatestStationTma(latest, "cileungsi") ?? 50) : 50;
  const actualCik = latest ? (getLatestStationTma(latest, "cikeas") ?? 140) : 140;
  const actualP2c = latest ? (getLatestStationTma(latest, "p2c") ?? 170) : 170;

  const displayCil = simMode ? simCileungsi : actualCil;
  const displayCik = simMode ? simCikeas : actualCik;
  const projectedPeak = projectP2CPeak(displayCil, displayCik);
  const displayP2c = simMode ? Math.round(projectedPeak * 0.82) : actualP2c;
  const bannerStyles = prdBannerStyle(primary.level);
  const activeBarStation: StationId = selectedBarStation ?? primary.stationId;
  const headerTime = latest ? formatReportHeaderTime(latest) : "";

  const dailyChartGroups = useMemo(() => {
    const allReports = status?.history ?? [];
    if (allReports.length === 0 && status?.latestReport) {
      return buildDailyChartGroups([status.latestReport]);
    }
    return buildDailyChartGroups(allReports);
  }, [status?.history, status?.latestReport]);

  const maxDateKey = useMemo(() => {
    const newestReportDate = dailyChartGroups.find((g) => /^\d{4}-\d{2}-\d{2}$/.test(g.dateKey))?.dateKey;
    const todayWib = getTodayWibDateKey();
    if (!newestReportDate) return todayWib;
    return newestReportDate > todayWib ? todayWib : newestReportDate;
  }, [dailyChartGroups]);

  const effectiveStripStart = useMemo(
    () => stripStartDateKey ?? getDefaultStripStart(dailyChartGroups, 5),
    [stripStartDateKey, dailyChartGroups]
  );

  const dateStripSlots = useMemo(
    () => buildDateStripSlots(dailyChartGroups, 5, effectiveStripStart),
    [dailyChartGroups, effectiveStripStart]
  );

  const canShiftNext = addDaysToDateKey(effectiveStripStart, 4) < maxDateKey;

  const effectiveDateKey = selectedDateKey ?? dailyChartGroups[0]?.dateKey ?? null;

  const activeMonthLabel = useMemo(() => {
    const key = dateStripSlots[dateStripSlots.length - 1]?.dateKey ?? effectiveDateKey ?? "";
    return key ? formatMonthYearLabel(key) : "";
  }, [effectiveDateKey, dateStripSlots]);

  const activeDayGroup = useMemo(() => {
    if (!effectiveDateKey) return null;
    return dailyChartGroups.find((g) => g.dateKey === effectiveDateKey) ?? null;
  }, [dailyChartGroups, effectiveDateKey]);

  const isViewingLatestDay =
    Boolean(activeDayGroup) && activeDayGroup?.dateKey === dailyChartGroups[0]?.dateKey;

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

  async function handleEnablePush() {
    try {
      const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!vapidKey) {
        setPushState("error");
        setPushMsg("VAPID public key belum diset di environment server.");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPushState("error");
        setPushMsg("Izin notifikasi ditolak di browser.");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });
      const json = sub.toJSON();
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: json.keys,
          minLevel,
          stations,
        }),
      });
      if (!res.ok) throw new Error("Gagal menyimpan langganan notifikasi");
      setPushState("subscribed");
      setPushMsg("Notifikasi aktif untuk perangkat ini.");
    } catch (err: unknown) {
      setPushState("error");
      setPushMsg(err instanceof Error ? err.message : "Gagal mengaktifkan notifikasi");
    }
  }

  async function handleTestPush() {
    setTestPushBusy(true);
    setPushMsg("Mengirim notifikasi tes ke perangkat ini...");
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        throw new Error("Browser ini belum mendukung Web Push Notification.");
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (!sub?.endpoint) {
        throw new Error(
          "Perangkat ini belum mengaktifkan notifikasi. Klik 'Aktifkan Notifikasi' dulu."
        );
      }

      const res = await fetch("/api/push/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal mengirim notif tes");
      }
      if (data.sent > 0) {
        setPushMsg("Notif tes terkirim ke perangkat ini. Cek panel notifikasi kamu!");
      } else {
        setPushMsg(
          `Gagal mengirim ke perangkat ini. ${
            data.errors?.[0] ?? "Coba klik Aktifkan Notifikasi ulang."
          }`
        );
      }
    } catch (err: unknown) {
      setPushMsg(err instanceof Error ? err.message : "Gagal mengirim notif tes");
    } finally {
      setTestPushBusy(false);
    }
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadFile) return;
    setUploadStatus("Menyiapkan OCR lokal (Tesseract.js)...");
    try {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("ind+eng", 1, {
        logger: (m: { status: string; progress: number }) => {
          if (m.status === "recognizing text") {
            setUploadStatus(
              `Membaca teks gambar... ${Math.round((m.progress ?? 0) * 100)}%`
            );
          }
        },
      });
      const result = await worker.recognize(uploadFile);
      await worker.terminate();

      const extracted = (result.data.text ?? "").trim();
      if (!extracted) {
        throw new Error("Teks tidak terbaca dari gambar. Pastikan screenshot jelas.");
      }

      setPasteText(extracted);
      const readings = parseReadingsFromRawText(extracted);
      if (readings.length === 0) {
        setUploadStatus(
          "Teks terbaca tapi format 'Jam HH.MM tma XXX' belum cocok. Periksa/rapikan teks di atas lalu klik Simpan."
        );
        return;
      }

      setUploadStatus("Menyimpan ke database & mengecek alert...");
      const res = await fetch("/api/ingest/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawText: extracted,
          readings,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan hasil OCR");
      const alertInfo = data.alert?.shouldNotify
        ? ` · Alert terkirim ke ${data.push?.sent ?? 0} perangkat`
        : " · Tidak ada eskalasi alert baru";
      setUploadStatus(
        `Berhasil via Tesseract.js! (${readings.length} titik jam)${alertInfo}`
      );
      await loadStatus();
    } catch (err: unknown) {
      setUploadStatus(err instanceof Error ? err.message : "Gagal membaca gambar");
    }
  }

  async function handlePasteSubmit(e: React.FormEvent) {
    e.preventDefault();
    const raw = pasteText.trim();
    if (!raw) return;
    setUploadStatus("Memproses teks laporan KP2C...");
    try {
      const readings = parseReadingsFromRawText(raw);
      if (readings.length === 0) {
        throw new Error("Tidak ditemukan baris 'Jam HH.MM tma XXX' pada teks.");
      }
      const res = await fetch("/api/ingest/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawText: raw,
          readings,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan laporan teks");
      const alertInfo = data.alert?.shouldNotify
        ? ` · Alert terkirim ke ${data.push?.sent ?? 0} perangkat`
        : " · Tidak ada eskalasi alert baru";
      setUploadStatus(`Berhasil disimpan! (${readings.length} titik jam)${alertInfo}`);
      setPasteText("");
      await loadStatus();
    } catch (err: unknown) {
      setUploadStatus(err instanceof Error ? err.message : "Gagal memproses teks");
    }
  }

  const toggleStation = (id: StationId) => {
    setStations((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((x) => x !== id)
          : prev
        : [...prev, id]
    );
  };

  async function reverseGeocode(lat: number, lng: number) {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=id`
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        name?: string;
        display_name?: string;
        address?: {
          neighbourhood?: string;
          suburb?: string;
          village?: string;
          city_district?: string;
          city?: string;
          county?: string;
        };
      };
      const addr = data.address;
      const shortParts = [
        data.name || addr?.neighbourhood || addr?.village,
        addr?.suburb || addr?.city_district,
        addr?.city || addr?.county,
      ].filter(Boolean);
      const label =
        shortParts.slice(0, 3).join(", ") ||
        data.display_name?.split(",").slice(0, 3).join(",") ||
        `Lokasi (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
      setRepArea(label);
    } catch {
      if (!repArea) {
        setRepArea(`Lokasi (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
      }
    }
  }

  async function handleSearchLocation() {
    const q = locQuery.trim();
    if (q.length < 2) return;
    setLocLoading(true);
    setLocResults([]);
    setGpsStatus("");
    try {
      // Bias tightly to Bekasi–Bogor–Cileungsi–Cikeas corridor so names like
      // "Villa Nusa Indah" resolve to Bojongkulur/Bekasi instead of Bandung Barat.
      const viewbox = "106.85,-6.15,107.12,-6.45";
      const base = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=id&limit=8&accept-language=id&viewbox=${viewbox}`;

      const boundedRes = await fetch(
        `${base}&bounded=1&q=${encodeURIComponent(q)}`
      );
      if (!boundedRes.ok) throw new Error("Gagal mencari lokasi");
      let data = (await boundedRes.json()) as Array<{
        display_name: string;
        lat: string;
        lon: string;
      }>;

      if (data.length === 0) {
        const broadRes = await fetch(`${base}&q=${encodeURIComponent(q)}`);
        if (!broadRes.ok) throw new Error("Gagal mencari lokasi");
        data = (await broadRes.json()) as Array<{
          display_name: string;
          lat: string;
          lon: string;
        }>;
      }

      const mapped = data.map((item) => ({
        displayName: item.display_name,
        lat: Number(Number(item.lat).toFixed(6)),
        lng: Number(Number(item.lon).toFixed(6)),
      }));
      setLocResults(mapped);
      if (mapped.length === 0) {
        setGpsStatus("Lokasi tidak ditemukan. Coba tambahkan nama kecamatan/kota (mis. Bojongkulur).");
      }
    } catch {
      setGpsStatus("Gagal mencari lokasi. Coba pakai tombol GPS.");
    } finally {
      setLocLoading(false);
    }
  }

  function handlePickSearchResult(item: {
    displayName: string;
    lat: number;
    lng: number;
  }) {
    setRepLat(item.lat);
    setRepLng(item.lng);
    setRepArea(item.displayName.split(",").slice(0, 3).join(", ").trim());
    setLocResults([]);
    setGpsStatus("Lokasi dipilih dari pencarian.");
    setMapFocus({ lat: item.lat, lng: item.lng });
  }

  function handleUseGps() {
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
        setMapFocus({ lat, lng });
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
          note: repNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mengirim laporan");
      setRepNote("");
      setRepBusy(false);
      setReportOpen(false);
      setMapFocus({ lat: repLat, lng: repLng });
      await loadFloodReports();
      setTab("map");
    } catch (err: unknown) {
      setRepBusy(false);
      setRepMsg(err instanceof Error ? err.message : "Gagal mengirim laporan");
    }
  }

  return (
    <div className="min-h-screen bg-[#F3F6F4] text-[#14201C] pb-24">
      <div className="max-w-2xl mx-auto px-4 pt-6 space-y-4">
        {/* Clean Siaga P2C Header */}
        <header className="space-y-3">
          <div className="flex items-center gap-3.5">
            <div
              className="w-12 h-12 rounded-2xl bg-[#2F6B66] flex items-center justify-center shrink-0 shadow-sm"
              aria-hidden="true"
            >
              <svg
                width="28"
                height="28"
                viewBox="0 0 28 28"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M4 10C6.5 8 9.5 8 12 10C14.5 12 17.5 12 20 10C21.5 8.8 23 8.4 24 8.5"
                  stroke="#FFFFFF"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <path
                  d="M4 15C6.5 13 9.5 13 12 15C14.5 17 17.5 17 20 15C21.5 13.8 23 13.4 24 13.5"
                  stroke="#FFFFFF"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <path
                  d="M4 20C6.5 18 9.5 18 12 20C14.5 22 17.5 22 20 20C21.5 18.8 23 18.4 24 18.5"
                  stroke="#FFFFFF"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <div className="min-w-0">
              <h1 className="text-2xl font-bold tracking-tight text-[#14201C] leading-tight">
                Siaga P2C
              </h1>
              <p className="text-xs sm:text-sm text-[#4A5A54] leading-snug">
                Pertemuan Sungai Cileungsi–Cikeas
              </p>
            </div>
          </div>

          <div className="border-t border-[#DDE3E0] pt-2.5">
            <p className="text-xs text-[#55645E]">
              Data KP2C
              {displayHeaderTime ? ` · ${displayHeaderTime}` : ""}
            </p>
          </div>
        </header>

        {error && (
          <div className="rounded-xl border border-[#B3201B]/40 bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B3201B] flex items-center justify-between gap-2">
            <span>Gagal mengambil data terbaru ({error}). Menampilkan data terakhir.</span>
            <a
              href="https://x.com/kp2c_info"
              target="_blank"
              rel="noreferrer"
              className="underline font-semibold whitespace-nowrap"
            >
              @kp2c_info
            </a>
          </div>
        )}

        {loading && !status ? (
          <div className="rounded-xl border border-[#DDE3E0] bg-white p-8 text-center text-sm text-[#55645E]">
            Memuat data tinggi muka air...
          </div>
        ) : (
          <>
            {/* TAB 1: BERANDA */}
            {tab === "home" && (
              <div className="space-y-4">
                {!latest ? (
                  <section className="rounded-xl border border-[#DDE3E0] bg-white p-8 text-center space-y-1.5">
                    <div className="text-base font-bold text-[#14201C]">
                      Data belum tersedia
                    </div>
                    <p className="text-xs text-[#55645E]">
                      Belum ada laporan KP2C yang tersimpan. Cek langsung di{" "}
                      <a
                        href="https://x.com/kp2c_info"
                        target="_blank"
                        rel="noreferrer"
                        className="text-[#2F6B66] font-semibold underline"
                      >
                        @kp2c_info
                      </a>
                      .
                    </p>
                  </section>
                ) : (
                  <>
                    {/* Stale data warning (PRD: >90m normal, >45m siaga) */}
                    {prdStale && (
                      <div className="rounded-xl border border-[#F2C200] bg-[#FEFCE8] px-4 py-3 text-xs text-[#14201C] flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-bold">Data sudah lama</span> · Terakhir
                          dicek {formatRelativeMinutes(status?.lastCheckedAt ?? null)}. Status
                          di bawah mungkin sudah berubah.
                        </div>
                        <a
                          href="https://x.com/kp2c_info"
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-[#1B7F4B] underline whitespace-nowrap"
                        >
                          Cek @kp2c_info
                        </a>
                      </div>
                    )}

                    {/* Solid Status Banner driven by highest severity across ALL 4 stations (incl. Siaga 4) */}
                    {!prdStale && (() => {
                      const sev = highestStatus.info.severity;
                      const stMeta = STATION_META[highestStatus.stationId];
                      const isSubAlert = sev === "SIAGA_4" || sev === "OVER_NORMAL";
                      const bannerBg =
                        sev === "SIAGA_1"
                          ? "bg-[#B3201B] text-white"
                          : sev === "SIAGA_2"
                          ? "bg-[#E8710A] text-[#14201C]"
                          : sev === "SIAGA_3" || sev === "OVER_NORMAL"
                          ? "bg-[#F2C200] text-[#14201C]"
                          : sev === "SIAGA_4"
                          ? "bg-[#1D6FB8] text-white"
                          : "bg-[#1B7F4B] text-white";

                      const headline = isSubAlert
                        ? sev === "SIAGA_4"
                          ? `Siaga 4 di ${stMeta.name}`
                          : `Di atas batas normal di ${stMeta.name}`
                        : arrivalInfo?.headline ?? "Semua pos dalam kondisi Normal";

                      const body = isSubAlert
                        ? highestStatus.tmaCm !== null
                          ? `${formatTma(highestStatus.tmaCm)} cm, batas normal ${stMeta.normalLimitCm} cm`
                          : `Batas normal ${stMeta.normalLimitCm} cm`
                        : arrivalInfo?.body ?? "Pantau terus pembaruan terbaru dari KP2C.";

                      return (
                        <section className={`rounded-2xl px-5 py-4 space-y-1 ${bannerBg}`}>
                          <h2 className="text-xl font-bold tracking-tight leading-snug">
                            {headline}
                          </h2>
                          <p className="text-sm leading-snug opacity-95">
                            {body}
                          </p>
                        </section>
                      );
                    })()}

                    {/* 2x2 Station Cards */}
                    <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(["cileungsi", "cikeas", "p2c", "bekasi"] as StationId[]).map(
                        (id) => {
                          const meta = STATION_META[id];
                          const r = latestReadingByStation(id);
                          const val = r?.tmaCm ?? null;
                          const isPlus = Boolean(r?.isPlus);
                          const stLevel = stationLevels[id];
                          const barInfo =
                            val !== null
                              ? getStationBarSeverity(id, val, explicitSiagaLabels[id], true)
                              : null;
                          const isAlert =
                            barInfo ? barInfo.severity !== "NORMAL" : stLevel !== "NORMAL";

                          // Bar length scales strictly against that station's own normal limit / 500+ range
                          const barPct =
                            val === null
                              ? 0
                              : stLevel === "SIAGA_1"
                              ? 100
                              : Math.min(
                                  100,
                                  Math.max(4, Math.round((val / meta.normalLimitCm) * 100))
                                );

                          const footerCaption =
                            id === "cileungsi"
                              ? "Ke P2C: 3–4 jam"
                              : id === "cikeas"
                              ? "Ke P2C: 2–3 jam"
                              : id === "p2c"
                              ? arrivalInfo?.upstreamPendingAtP2c
                                ? "Belum terdampak air kiriman"
                                : "Ke Bendung Bekasi: 1,5–2 jam"
                              : "Dari P2C: 1,5–2 jam";

                          const statusLabel = barInfo ? barInfo.label : ALERT_LABEL[stLevel];
                          const statusTextClass = barInfo
                            ? barInfo.textClass
                            : prdBannerStyle(stLevel).statusText;
                          const cardBorderClass = barInfo
                            ? barInfo.borderClass
                            : prdBannerStyle(stLevel).cardBorder;
                          const progressBarClass = barInfo
                            ? barInfo.barClass
                            : prdBannerStyle(stLevel).bar;

                          return (
                            <div
                              key={id}
                              className={`rounded-xl border bg-white p-4 space-y-2 ${
                                isAlert ? cardBorderClass : "border-[#DDE3E0]"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-semibold text-[#14201C]">
                                  {id === "p2c" ? "P2C" : meta.name}
                                </span>
                                <span
                                  className={`text-xs font-semibold ${statusTextClass}`}
                                >
                                  {statusLabel}
                                </span>
                              </div>

                              <div className="flex items-baseline gap-1.5">
                                <span className="text-3xl font-bold tabular-nums text-[#14201C]">
                                  {val !== null ? formatTma(val, isPlus) : "—"}
                                </span>
                                <span className="text-xs text-[#55645E]">
                                  cm · batas {meta.normalLimitCm}
                                </span>
                              </div>

                              <div className="w-full h-2 rounded-full bg-[#E5EAE7] overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${progressBarClass}`}
                                  style={{ width: `${barPct}%` }}
                                />
                              </div>

                              <div className="text-xs text-[#55645E]">
                                {footerCaption}
                              </div>
                            </div>
                          );
                        }
                      )}
                    </section>

                    {/* Single-Station Hourly Bar Chart */}
                    <StationBarChart
                      stationId={activeBarStation}
                      readings={effectiveReadings}
                      rawText={latest?.rawText}
                      onChangeStation={(id) => setSelectedBarStation(id)}
                    />
                  </>
                )}

                {/* Lapor Banjir Card */}
                <section className="rounded-xl border border-[#DDE3E0] bg-white px-4 py-3.5 flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-[#14201C]">
                    Daerah kamu sudah kena banjir?
                  </span>
                  <button
                    type="button"
                    onClick={() => setReportOpen(true)}
                    className="shrink-0 px-4 py-2 rounded-lg bg-[#A92E27] hover:bg-[#8E251F] text-sm font-semibold text-white cursor-pointer transition"
                  >
                    Lapor Banjir
                  </button>
                </section>
              </div>
            )}

            {/* TAB 3: PETA DAMPAK & LAPORAN WARGA */}
            {tab === "map" && (
              <div className="space-y-4">
                <section className="rounded-xl border border-[#dde3de] bg-white p-4 space-y-3 shadow-[0_1px_2px_rgba(15,31,28,0.04)]">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-[#0f1f1c]">
                        Peta Titik Terdampak Banjir
                      </h2>
                      <p className="text-xs text-[#556560] mt-0.5">
                        Ketuk area atau pin untuk melihat detail. Laporan aktif: {floodReports.length}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReportOpen(true)}
                      className="text-xs px-3 py-1.5 rounded-lg bg-[#b91c1c] hover:bg-[#991b1b] text-white font-semibold cursor-pointer"
                    >
                      + Lapor Banjir
                    </button>
                  </div>

                  <FloodMap
                    reports={floodReports}
                    focusLocation={mapFocus}
                    onMapClick={handleMapClick}
                  />
                </section>

                {/* Live Report Feed */}
                <section className="rounded-xl border border-[#dde3de] bg-white p-4 space-y-3">
                  <h3 className="text-sm font-bold text-[#0f1f1c]">
                    Daftar Laporan Warga Terbaru
                  </h3>
                  {floodReports.length === 0 ? (
                    <p className="text-xs text-[#556560]">
                      Belum ada lokasi yang dilaporkan banjir. Tekan tombol <strong>Lapor Banjir</strong> jika air mulai masuk di sekitarmu.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#eef2ee]">
                      {floodReports.map((r) => {
                        const meta = FLOOD_DEPTH_META[r.depth];
                        return (
                          <div key={r.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                            <div className="space-y-0.5">
                              <div className="font-semibold text-[#0f1f1c]">{r.areaName}</div>
                              {r.note && <div className="text-[#556560]">{r.note}</div>}
                              <div className="text-[#64746f]">
                                {formatRelativeMinutes(r.reportedAt)}
                              </div>
                            </div>
                            <span
                              className={`shrink-0 px-2 py-0.5 rounded border font-semibold ${meta.bgClass} ${meta.textClass}`}
                            >
                              {meta.shortLabel}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* TAB 2: GRAFIK DAMPAK */}
            {tab === "chart" && (
              <div className="space-y-3.5">
                {/* Month, ‹ › arrows (±5 days, only changes stripStart) & Kalender button */}
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[16px] font-bold text-[#0f1f1c] capitalize truncate">
                    {activeMonthLabel || "Riwayat"}
                  </h2>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      aria-label="5 hari sebelumnya"
                      onClick={() =>
                        setStripStartDateKey(
                          shiftStripStart(effectiveStripStart, -5, maxDateKey, 5)
                        )
                      }
                      className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl border border-[#dde3de] bg-white text-lg font-semibold text-[#2F6B66] hover:border-[#2F6B66] cursor-pointer transition"
                    >
                      ‹
                    </button>
                    <button
                      type="button"
                      aria-label="5 hari berikutnya"
                      disabled={!canShiftNext}
                      onClick={() =>
                        setStripStartDateKey(
                          shiftStripStart(effectiveStripStart, 5, maxDateKey, 5)
                        )
                      }
                      className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl border border-[#dde3de] bg-white text-lg font-semibold text-[#2F6B66] hover:border-[#2F6B66] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition"
                    >
                      ›
                    </button>
                    <div className="relative">
                      <input
                        ref={datePickerRef}
                        type="date"
                        aria-label="Pilih tanggal dari kalender"
                        max={maxDateKey}
                        value={effectiveDateKey ?? ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (!val || val > maxDateKey) return;
                          setSelectedDateKey(val);
                          if (!isDateInStrip(val, effectiveStripStart, 5)) {
                            const maxStart = addDaysToDateKey(maxDateKey, -4);
                            const candidate = addDaysToDateKey(val, -2);
                            setStripStartDateKey(candidate > maxStart ? maxStart : candidate);
                          }
                        }}
                        className="sr-only"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const el = datePickerRef.current;
                          if (!el) return;
                          const maybePicker = el as HTMLInputElement & { showPicker?: () => void };
                          if (typeof maybePicker.showPicker === "function") {
                            maybePicker.showPicker();
                          } else {
                            el.focus();
                            el.click();
                          }
                        }}
                        className="inline-flex items-center justify-center min-h-[44px] px-3.5 rounded-xl border border-[#dde3de] bg-white text-xs font-semibold text-[#2F6B66] hover:border-[#2F6B66] cursor-pointer transition"
                      >
                        Kalender
                      </button>
                    </div>
                  </div>
                </div>

                {/* 5 equal-width date cards (clicking ONLY calls setSelectedDateKey) */}
                <div className="grid grid-cols-5 gap-1.5">
                  {dateStripSlots.map((slot) => {
                    const active = effectiveDateKey === slot.dateKey;
                    const levelLabel = slot.level ? ALERT_LABEL[slot.level] : "–";
                    const levelTextColor = active
                      ? "text-white"
                      : slot.level === "SIAGA_1"
                      ? "text-[#B3201B]"
                      : slot.level === "SIAGA_2"
                      ? "text-[#C25B00]"
                      : slot.level === "SIAGA_3"
                      ? "text-[#9A7B00]"
                      : slot.level === "NORMAL"
                      ? "text-[#1B7F4B]"
                      : "text-[#64746f]";

                    return (
                      <button
                        key={slot.dateKey}
                        type="button"
                        onClick={() => setSelectedDateKey(slot.dateKey)}
                        aria-pressed={active}
                        className={`min-w-0 min-h-[72px] flex flex-col items-center justify-center rounded-xl border px-1 py-2 transition cursor-pointer ${
                          active
                            ? "bg-[#2F6B66] border-[#2F6B66] text-white shadow-sm"
                            : slot.hasData
                            ? "bg-white border-[#dde3de] text-[#16201d] hover:border-[#2F6B66]"
                            : "bg-white border-[#e6ebe7] text-[#64746f] hover:border-[#cbd5cf]"
                        }`}
                      >
                        <span
                          className={`text-[11px] font-medium leading-tight ${
                            active ? "text-white/90" : "text-[#556560]"
                          }`}
                        >
                          {slot.weekday}
                        </span>
                        <span className="text-[19px] font-bold leading-snug tabular-nums">
                          {slot.dayNum}
                        </span>
                        <span
                          className={`text-[10px] font-semibold leading-tight whitespace-nowrap ${levelTextColor}`}
                        >
                          {levelLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {!activeDayGroup && effectiveDateKey ? (
                  <section className="rounded-xl border border-dashed border-[#cbd5cf] bg-white px-4 py-8 text-center space-y-3">
                    <p className="text-sm font-semibold text-[#16201d]">
                      Belum ada data laporan KP2C pada {formatDateKeyLabel(effectiveDateKey)}
                    </p>
                    <p className="text-xs text-[#556560]">
                      Pilih tanggal lain pada date strip atau kembali ke laporan terbaru.
                    </p>
                    {dailyChartGroups[0] && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDateKey(null);
                          setStripStartDateKey(null);
                        }}
                        className="inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl bg-[#2F6B66] hover:bg-[#245652] text-white text-xs font-semibold cursor-pointer transition"
                      >
                        Kembali ke terbaru ({dailyChartGroups[0].label})
                      </button>
                    )}
                  </section>
                ) : (
                  <ImpactChart
                    key={effectiveDateKey ?? "empty"}
                    points={chartPoints}
                    projectedP2CPeakCm={projectedPeak}
                    showProjection={isViewingLatestDay}
                    headerAction={
                      isViewingLatestDay ? (
                        <button
                          type="button"
                          onClick={() => setSimMode((v) => !v)}
                          className={`inline-flex items-center justify-center min-h-[44px] text-xs px-3.5 rounded-xl border font-semibold cursor-pointer transition whitespace-nowrap ${
                            simMode
                              ? "border-[#2F6B66] bg-[#2F6B66] text-white"
                              : "border-[#cbd5cf] bg-white text-[#16201d] hover:border-[#2F6B66]"
                          }`}
                        >
                          {simMode ? "Simulasi Aktif" : "Coba Simulasi"}
                        </button>
                      ) : undefined
                    }
                  />
                )}

                {simMode && isViewingLatestDay && (
                  <section className="rounded-xl border border-[#b8d4d4] bg-[#eef6f6] p-4 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#0d6e6e]">
                        Simulasi kenaikan hulu
                      </span>
                      <span className="text-[#4a6666]">Tidak mengubah data asli</span>
                    </div>
                    <label className="block space-y-1.5">
                      <div className="flex justify-between text-[#16201d]">
                        <span>Hulu Cileungsi (normal 100 cm)</span>
                        <span className="font-mono font-bold">{simCileungsi} cm</span>
                      </div>
                      <input
                        type="range"
                        min={30}
                        max={420}
                        value={simCileungsi}
                        onChange={(e) => setSimCileungsi(Number(e.target.value))}
                        className="w-full accent-[#0d6e6e]"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <div className="flex justify-between text-[#16201d]">
                        <span>Hulu Cikeas (normal 200 cm)</span>
                        <span className="font-mono font-bold">{simCikeas} cm</span>
                      </div>
                      <input
                        type="range"
                        min={80}
                        max={420}
                        value={simCikeas}
                        onChange={(e) => setSimCikeas(Number(e.target.value))}
                        className="w-full accent-[#3b5b92]"
                      />
                    </label>
                  </section>
                )}

                <section className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="rounded-lg border border-[#1B7F4B]/30 bg-white p-3">
                    <div className="font-semibold text-[#1B7F4B]">Normal</div>
                    <div className="font-mono text-[#556560] mt-0.5">&le; 350 cm</div>
                  </div>
                  <div className="rounded-lg border border-[#F2C200]/70 bg-white p-3">
                    <div className="font-semibold text-[#9A7B00]">Siaga 3</div>
                    <div className="font-mono text-[#556560] mt-0.5">351–450 cm</div>
                  </div>
                  <div className="rounded-lg border border-[#E8710A]/50 bg-white p-3">
                    <div className="font-semibold text-[#C25B00]">Siaga 2</div>
                    <div className="font-mono text-[#556560] mt-0.5">451–550 cm</div>
                  </div>
                  <div className="rounded-lg border border-[#B3201B]/40 bg-[#fef2f2] p-3">
                    <div className="font-semibold text-[#B3201B]">Siaga 1</div>
                    <div className="font-mono text-[#B3201B] mt-0.5">&gt; 550 cm</div>
                  </div>
                </section>
              </div>
            )}

            {/* TAB 3: LAPORAN ASLI KP2C */}
            {tab === "raw" && (
              <div className="space-y-4">
                <section className="rounded-xl border border-[#dde3de] bg-white p-4 space-y-3 shadow-[0_1px_2px_rgba(15,31,28,0.04)]">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-[#0f1f1c]">Laporan Asli KP2C</h2>
                      <p className="text-xs text-[#556560]">
                        Ditampilkan utuh tanpa pengeditan sesuai aturan KP2C.
                      </p>
                    </div>
                    {latest && (
                      <a
                        href={latest.tweetUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-medium text-[#0d6e6e] hover:underline whitespace-nowrap"
                      >
                        Buka @kp2c_info
                      </a>
                    )}
                  </div>
                  <pre className="rounded-lg border border-[#e6ebe7] bg-[#f8faf8] p-3.5 text-xs font-mono whitespace-pre-wrap leading-relaxed text-[#16201d]">
                    {latest?.rawText ?? "Belum ada laporan."}
                  </pre>
                </section>
              </div>
            )}

            {/* TAB 4: NOTIFIKASI */}
            {tab === "notify" && (
              <div className="space-y-4">
                <section className="rounded-xl border border-[#dde3de] bg-white p-5 space-y-4 text-xs shadow-[0_1px_2px_rgba(15,31,28,0.04)]">
                  <div>
                    <h2 className="text-sm font-bold text-[#0f1f1c]">
                      Pengaturan Notifikasi
                    </h2>
                    <p className="text-[#556560] mt-0.5">
                      Dapatkan pemberitahuan saat TMA naik atau masuk status Siaga.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-semibold text-[#16201d] block">
                      Level minimum peringatan
                    </label>
                    <select
                      value={minLevel}
                      onChange={(e) => setMinLevel(e.target.value as AlertLevel)}
                      className="w-full rounded-lg border border-[#cbd5cf] bg-white px-3 py-2 text-xs text-[#16201d]"
                    >
                      <option value="NORMAL">Semua update (Normal ke atas)</option>
                      <option value="SIAGA_3">Siaga 3 ke atas (Disarankan)</option>
                      <option value="SIAGA_2">Siaga 2 ke atas</option>
                      <option value="SIAGA_1">Hanya Siaga 1 (Darurat banjir)</option>
                    </select>
                  </div>

                  <div className="space-y-2">
                    <div className="font-semibold text-[#16201d]">Pos yang dipantau</div>
                    <div className="flex flex-wrap gap-2">
                      {(["p2c", "cileungsi", "cikeas", "bekasi"] as StationId[]).map((id) => {
                        const active = stations.includes(id);
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => toggleStation(id)}
                            className={`px-3 py-1.5 rounded-md border cursor-pointer font-medium transition ${
                              active
                                ? "bg-[#0d6e6e] text-white border-[#0d6e6e]"
                                : "bg-[#f8faf8] text-[#556560] border-[#cbd5cf] hover:border-[#0d6e6e]"
                            }`}
                          >
                            {STATION_META[id].shortName}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleEnablePush}
                    disabled={pushState === "unsupported"}
                    className="w-full py-2.5 rounded-lg bg-[#2F6B66] hover:bg-[#245652] text-white font-semibold disabled:opacity-40 cursor-pointer transition"
                  >
                    {pushState === "subscribed" ? "Notifikasi Aktif" : "Aktifkan Notifikasi"}
                  </button>

                  <button
                    type="button"
                    onClick={handleTestPush}
                    disabled={testPushBusy || pushState === "unsupported"}
                    className="w-full py-2 rounded-lg border border-[#CBD5CF] bg-[#F8FAF8] hover:border-[#2F6B66] text-[#14201C] font-semibold disabled:opacity-40 cursor-pointer transition"
                  >
                    {testPushBusy ? "Mengirim..." : "Kirim Notif Tes"}
                  </button>

                  {pushMsg && <p className="text-[#16201d]">{pushMsg}</p>}
                  {pushState === "unsupported" && (
                    <p className="text-[#92400e]">
                      Browser ini belum mendukung Web Push Notification.
                    </p>
                  )}
                </section>

                <section className="rounded-xl border border-[#b8d4d4] bg-[#eef6f6] p-4 space-y-1.5 text-xs text-[#1d3b3b]">
                  <div className="font-semibold">Pengguna iPhone / iOS (16.4+)</div>
                  <p className="leading-relaxed">
                    Di Safari, ketuk <strong>Share (Bagikan)</strong> →{" "}
                    <strong>Add to Home Screen</strong>, lalu buka Pantau P2C dari ikon
                    layar utama supaya notifikasi bisa diaktifkan.
                  </p>
                  <p className="text-[#4a6666]">
                    Notifikasi web bersifat standar dan tidak menembus mode Silent/DND.
                  </p>
                </section>
              </div>
            )}
          </>
        )}
      </div>

      {/* Clean Light Bottom Navigation */}
      <nav className="fixed bottom-0 inset-x-0 border-t border-[#DDE3E0] bg-white">
        <div className="max-w-2xl mx-auto grid grid-cols-5 py-2 text-xs">
          {[
            { id: "home" as const, label: "Beranda" },
            { id: "chart" as const, label: "Grafik" },
            { id: "map" as const, label: "Peta" },
            { id: "raw" as const, label: "KP2C" },
            { id: "notify" as const, label: "Notif" },
          ].map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex flex-col items-center justify-center min-h-[44px] gap-1 py-1 cursor-pointer transition ${
                  active ? "text-[#2F6B66] font-semibold" : "text-[#55645E]"
                }`}
              >
                <NavIcon id={item.id} active={active} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Quick Flood Report Modal */}
      {reportOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/35 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setReportOpen(false)}
        >
          <form
            onSubmit={handleSubmitFloodReport}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto overscroll-contain rounded-t-2xl sm:rounded-2xl bg-white border border-[#DDE3E0] p-5 space-y-4 text-xs shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#0f1f1c]">
                  Lapor Lokasi Terkena Banjir
                </h2>
                <p className="text-xs text-[#556560] mt-0.5">
                  Tandai lokasi yang sudah tergenang agar muncul di peta warga.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="text-xs text-[#556560] hover:text-[#0f1f1c] underline cursor-pointer"
              >
                Batal
              </button>
            </div>

            <div className="space-y-2">
              <label className="font-semibold text-[#16201d] block">
                Cari lokasi / nama perumahan
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={locQuery}
                  onChange={(e) => setLocQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleSearchLocation();
                    }
                  }}
                  placeholder="Contoh: Jatiasih, Vila Nusa Indah, Bekasi"
                  className="flex-1 rounded-lg border border-[#cbd5cf] bg-white px-3 py-2 text-xs text-[#16201d]"
                />
                <button
                  type="button"
                  onClick={handleSearchLocation}
                  disabled={locLoading}
                  className="px-3 py-2 rounded-lg bg-[#0d6e6e] text-white font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {locLoading ? "..." : "Cari"}
                </button>
              </div>

              {locResults.length > 0 && (
                <div className="rounded-lg border border-[#dde3de] divide-y divide-[#eef2ee] max-h-40 overflow-y-auto bg-[#f8faf8]">
                  {locResults.map((item, idx) => (
                    <button
                      key={`${item.lat}-${item.lng}-${idx}`}
                      type="button"
                      onClick={() => handlePickSearchResult(item)}
                      className="w-full text-left px-3 py-2 hover:bg-[#eef6f6] text-xs text-[#16201d] cursor-pointer"
                    >
                      {item.displayName}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={handleUseGps}
                  className="text-xs font-semibold text-[#0d6e6e] hover:underline cursor-pointer"
                >
                  Pakai lokasi GPS saya (otomatis)
                </button>
                {repLat !== null && repLng !== null && (
                  <span className="font-mono text-[#64746f]">
                    {repLat.toFixed(4)}, {repLng.toFixed(4)}
                  </span>
                )}
              </div>
              {gpsStatus && <p className="text-[#556560]">{gpsStatus}</p>}
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-[#16201d] block">
                Nama daerah (bisa diedit)
              </label>
              <input
                type="text"
                maxLength={80}
                value={repArea}
                onChange={(e) => setRepArea(e.target.value)}
                placeholder="Terisi otomatis dari GPS / pencarian lokasi"
                className="w-full rounded-lg border border-[#cbd5cf] bg-white px-3 py-2 text-xs text-[#16201d]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="font-semibold text-[#16201d]">Perkiraan ketinggian air</div>
              <div className="grid grid-cols-2 gap-2">
                {(["semata_kaki", "selutut", "sepinggang", "lebih"] as FloodDepth[]).map(
                  (d) => {
                    const active = repDepth === d;
                    const meta = FLOOD_DEPTH_META[d];
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setRepDepth(d)}
                        className={`px-3 py-2 rounded-lg border text-left font-medium cursor-pointer transition ${
                          active
                            ? `${meta.bgClass} ${meta.textClass} border-current`
                            : "bg-[#f8faf8] text-[#556560] border-[#dde3de]"
                        }`}
                      >
                        {meta.shortLabel}
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-[#16201d] block">
                Catatan singkat (opsional)
              </label>
              <input
                type="text"
                maxLength={240}
                value={repNote}
                onChange={(e) => setRepNote(e.target.value)}
                placeholder="Contoh: Air masuk jalan blok C, mobil belum lewat"
                className="w-full rounded-lg border border-[#cbd5cf] bg-white px-3 py-2 text-xs text-[#16201d]"
              />
            </div>

            {repMsg && <p className="text-[#b91c1c] font-medium">{repMsg}</p>}

            <button
              type="submit"
              disabled={repBusy}
              className="w-full py-2.5 rounded-lg bg-[#b91c1c] hover:bg-[#991b1b] text-white font-semibold disabled:opacity-50 cursor-pointer"
            >
              {repBusy ? "Mengirim..." : "Kirim Laporan Banjir"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
