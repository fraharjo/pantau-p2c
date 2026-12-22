"use client";

import { useEffect, useMemo, useState } from "react";
import ImpactChart, { type ChartPoint } from "@/components/ImpactChart";
import FloodMap from "@/components/FloodMap";
import {
  ALERT_LABEL,
  FLOOD_DEPTH_META,
  STATION_META,
  classifyP2CLevel,
  getLatestStationTma,
  projectP2CPeak,
} from "@/lib/flood";
import type {
  AlertLevel,
  FloodAreaReport,
  FloodDepth,
  StationId,
  StatusResponse,
} from "@/lib/types";

type TabId = "home" | "chart" | "map" | "raw" | "notify";

function levelStyles(level: AlertLevel) {
  if (level === "SIAGA_1") {
    return {
      pill: "bg-[#fef2f2] text-[#991b1b] border-[#fecaca]",
      accentBorder: "border-l-[#b91c1c]",
      bar: "bg-[#b91c1c]",
      text: "text-[#991b1b]",
    };
  }
  if (level === "SIAGA_2" || level === "SIAGA_3") {
    return {
      pill: "bg-[#fffbeb] text-[#92400e] border-[#fde68a]",
      accentBorder: "border-l-[#d97706]",
      bar: "bg-[#d97706]",
      text: "text-[#92400e]",
    };
  }
  return {
    pill: "bg-[#ecfdf5] text-[#166534] border-[#bbf7d0]",
    accentBorder: "border-l-[#15803d]",
    bar: "bg-[#0d6e6e]",
    text: "text-[#166534]",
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
  const stroke = active ? "#0d6e6e" : "#64746f";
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

  const [minLevel, setMinLevel] = useState<AlertLevel>("SIAGA_3");
  const [stations, setStations] = useState<StationId[]>(["p2c", "cileungsi", "cikeas"]);
  const [pushState, setPushState] = useState<"idle" | "subscribed" | "unsupported" | "error">("idle");
  const [pushMsg, setPushMsg] = useState("");

  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string>("");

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
  const actualCil = latest ? (getLatestStationTma(latest, "cileungsi") ?? 50) : 50;
  const actualCik = latest ? (getLatestStationTma(latest, "cikeas") ?? 140) : 140;
  const actualP2c = latest ? (getLatestStationTma(latest, "p2c") ?? 170) : 170;
  const actualBekasi = latest ? (getLatestStationTma(latest, "bekasi") ?? 210) : 210;

  const displayCil = simMode ? simCileungsi : actualCil;
  const displayCik = simMode ? simCikeas : actualCik;
  const projectedPeak = projectP2CPeak(displayCil, displayCik);
  const displayP2c = simMode ? Math.round(projectedPeak * 0.82) : actualP2c;
  const effectiveLevel = classifyP2CLevel(Math.max(displayP2c, projectedPeak));
  const styles = levelStyles(effectiveLevel);

  const chartPoints: ChartPoint[] = useMemo(() => {
    const hist = status?.history ?? [];
    if (hist.length === 0) {
      return [{ label: "21.00", cileungsi: displayCil, cikeas: displayCik, p2c: displayP2c }];
    }
    const base = hist.map((r) => ({
      label: r.readings.find((x) => x.stationId === "p2c")?.observedTime ?? "—",
      cileungsi: getLatestStationTma(r, "cileungsi") ?? 0,
      cikeas: getLatestStationTma(r, "cikeas") ?? 0,
      p2c: getLatestStationTma(r, "p2c") ?? 0,
    }));
    if (simMode && base.length > 0) {
      base[base.length - 1] = {
        ...base[base.length - 1],
        cileungsi: simCileungsi,
        cikeas: simCikeas,
        p2c: displayP2c,
      };
    }
    return base;
  }, [status?.history, simMode, simCileungsi, simCikeas, displayCil, displayCik, displayP2c]);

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

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadFile) return;
    setUploadStatus("Membaca screenshot dengan Gemini Flash OCR...");
    const formData = new FormData();
    formData.append("image", uploadFile);
    try {
      const res = await fetch("/api/ingest/upload", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload gagal");
      setUploadStatus("Laporan berhasil diproses dan disimpan.");
      await loadStatus();
    } catch (err: unknown) {
      setUploadStatus(err instanceof Error ? err.message : "Gagal upload");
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
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=id&limit=5&accept-language=id&q=${encodeURIComponent(q)}`
      );
      if (!res.ok) throw new Error("Gagal mencari lokasi");
      const data = (await res.json()) as Array<{
        display_name: string;
        lat: string;
        lon: string;
      }>;
      const mapped = data.map((item) => ({
        displayName: item.display_name,
        lat: Number(Number(item.lat).toFixed(6)),
        lng: Number(Number(item.lon).toFixed(6)),
      }));
      setLocResults(mapped);
      if (mapped.length === 0) {
        setGpsStatus("Lokasi tidak ditemukan. Coba ketik nama kelurahan/kota.");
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
    <div className="min-h-screen bg-[#f4f6f4] text-[#16201d] pb-24">
      <div className="max-w-2xl mx-auto px-4 pt-6 space-y-5">
        {/* Crisp Editorial Header */}
        <header className="flex items-start justify-between gap-3 pb-4 border-b border-[#dde3de]">
          <div className="space-y-0.5">
            <h1 className="text-xl font-bold tracking-tight text-[#0f1f1c]">
              Pantau P2C
            </h1>
            <p className="text-xs text-[#556560]">
              Laporan KP2C (@kp2c_info) · Diperbarui {formatRelativeMinutes(status?.lastCheckedAt ?? null)}
            </p>
          </div>
          <span
            className={`text-xs font-semibold px-2.5 py-1 rounded-md border ${styles.pill}`}
          >
            {ALERT_LABEL[effectiveLevel]}
          </span>
        </header>

        {/* Stale / Health Notice */}
        {status?.isStale && (
          <div className="rounded-lg border border-[#fde68a] border-l-4 border-l-[#d97706] bg-[#fffbeb] px-3.5 py-2.5 text-xs text-[#78350f]">
            <span className="font-semibold">Info sumber data:</span> {status.latestLogMessage}
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-[#fecaca] border-l-4 border-l-[#b91c1c] bg-[#fef2f2] px-3.5 py-2.5 text-xs text-[#7f1d1d]">
            Gagal memuat status: {error}
          </div>
        )}

        {loading && !status ? (
          <div className="rounded-xl border border-[#dde3de] bg-white p-8 text-center text-sm text-[#556560]">
            Memuat data tinggi muka air...
          </div>
        ) : (
          <>
            {/* TAB 1: BERANDA */}
            {tab === "home" && (
              <div className="space-y-4">
                <section
                  className={`rounded-xl border border-[#dde3de] border-l-4 ${styles.accentBorder} bg-white p-5 space-y-4 shadow-[0_1px_2px_rgba(15,31,28,0.04)]`}
                >
                  <div className="flex items-end justify-between gap-2">
                    <div>
                      <div className="text-xs font-medium text-[#556560]">
                        TMA Pertemuan Cileungsi–Cikeas (P2C)
                      </div>
                      <div className="text-3xl font-bold font-mono tabular-nums text-[#0f1f1c] mt-0.5">
                        {actualP2c}
                        <span className="text-base font-normal text-[#556560] ml-1">cm</span>
                      </div>
                    </div>
                    <div className="text-right text-xs text-[#556560]">
                      <div>Batas normal</div>
                      <div className="font-mono font-semibold text-[#16201d]">350 cm</div>
                    </div>
                  </div>

                  {/* Clean Gauge Bar */}
                  <div className="space-y-1.5">
                    <div className="w-full h-2.5 rounded-full bg-[#e6ebe7] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${styles.bar}`}
                        style={{
                          width: `${Math.min(100, Math.round((Math.max(actualP2c, projectedPeak) / 650) * 100))}%`,
                        }}
                      />
                    </div>
                    <div className="flex justify-between text-xs text-[#556560] font-mono">
                      <span>0</span>
                      <span>350 Normal</span>
                      <span>450 S2</span>
                      <span className="text-[#991b1b] font-semibold">550 Siaga 1</span>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#eef2ee] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs">
                    <span className="text-[#556560]">
                      Perkiraan puncak P2C 2–4 jam ke depan
                    </span>
                    <span className={`font-mono font-bold text-sm ${styles.text}`}>
                      ± {projectedPeak} cm
                    </span>
                  </div>
                </section>

                {/* 4 Station Cards */}
                <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    { id: "cileungsi" as const, val: actualCil },
                    { id: "cikeas" as const, val: actualCik },
                    { id: "p2c" as const, val: actualP2c },
                    { id: "bekasi" as const, val: actualBekasi },
                  ].map(({ id, val }) => {
                    const meta = STATION_META[id];
                    const over = val > meta.normalLimitCm;
                    const ratio = Math.min(100, Math.round((val / (meta.normalLimitCm * 1.6)) * 100));
                    return (
                      <div
                        key={id}
                        className={`rounded-xl border bg-white p-4 space-y-2.5 shadow-[0_1px_2px_rgba(15,31,28,0.03)] ${
                          over ? "border-[#f59e0b]" : "border-[#dde3de]"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-[#16201d]">
                            {meta.name}
                          </span>
                          <span
                            className={`text-xs font-medium ${
                              over ? "text-[#92400e]" : "text-[#556560]"
                            }`}
                          >
                            {over ? "Di atas normal" : "Normal"}
                          </span>
                        </div>
                        <div className="flex items-baseline justify-between">
                          <span className="text-2xl font-bold font-mono tabular-nums text-[#0f1f1c]">
                            {val}
                            <span className="text-xs font-normal text-[#556560] ml-1">cm</span>
                          </span>
                          <span className="text-xs font-mono text-[#556560]">
                            maks. {meta.normalLimitCm} cm
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[#e6ebe7] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              over ? "bg-[#d97706]" : "bg-[#0d6e6e]"
                            }`}
                            style={{ width: `${ratio}%` }}
                          />
                        </div>
                        <div className="text-xs text-[#64746f]">{meta.etaLabel}</div>
                      </div>
                    );
                  })}
                </section>

                {/* Quick Travel Time Reference */}
                <section className="rounded-xl border border-[#dde3de] bg-white px-4 py-3 text-xs text-[#556560] flex flex-wrap items-center justify-between gap-2">
                  <span>Waktu tempuh air:</span>
                  <span className="font-medium text-[#16201d]">
                    Cileungsi → P2C: 3–4 jam · Cikeas → P2C: 2–3 jam
                  </span>
                </section>

                {/* 1-Click Flood Report CTA */}
                <section className="rounded-xl border border-[#fecaca] bg-[#fef2f2] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="text-sm font-bold text-[#7f1d1d]">
                      Daerah kamu sudah kena banjir?
                    </div>
                    <div className="text-xs text-[#991b1b]">
                      {floodReports.length > 0
                        ? `${floodReports.length} titik laporan warga aktif di peta.`
                        : "Kirim laporan cepat supaya warga sekitar tahu titik terdampak."}
                    </div>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setTab("map")}
                      className="px-3 py-2 rounded-lg border border-[#f5c2c2] bg-white text-xs font-semibold text-[#7f1d1d] hover:bg-[#fff5f5] cursor-pointer"
                    >
                      Lihat Peta
                    </button>
                    <button
                      type="button"
                      onClick={() => setReportOpen(true)}
                      className="px-3.5 py-2 rounded-lg bg-[#b91c1c] hover:bg-[#991b1b] text-xs font-semibold text-white cursor-pointer"
                    >
                      Lapor Banjir
                    </button>
                  </div>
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
              <div className="space-y-4">
                <section className="rounded-xl border border-[#dde3de] bg-white p-4 space-y-3 shadow-[0_1px_2px_rgba(15,31,28,0.04)]">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-[#0f1f1c]">
                        Perbandingan Cileungsi + Cikeas → P2C
                      </h2>
                      <p className="text-xs text-[#556560] mt-0.5">
                        Garis putus-putus menunjukkan proyeksi P2C 2–4 jam ke depan.
                      </p>
                    </div>
                    <button
                      onClick={() => setSimMode((v) => !v)}
                      className={`text-xs px-3 py-1.5 rounded-lg border font-medium cursor-pointer transition ${
                        simMode
                          ? "border-[#0d6e6e] bg-[#0d6e6e] text-white"
                          : "border-[#cbd5cf] bg-[#f8faf8] text-[#16201d] hover:border-[#0d6e6e]"
                      }`}
                    >
                      {simMode ? "Simulasi Aktif" : "Coba Simulasi"}
                    </button>
                  </div>

                  <ImpactChart points={chartPoints} projectedP2CPeakCm={projectedPeak} />

                  <div className="flex flex-wrap gap-4 text-xs text-[#556560] pt-2.5 border-t border-[#eef2ee]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-0.5 bg-[#0d6e6e] inline-block" /> Cileungsi
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-0.5 bg-[#3b5b92] inline-block" /> Cikeas
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-0.5 bg-[#c2410c] inline-block" /> P2C
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-0.5 bg-[#b91c1c] inline-block" /> Siaga 1 (550)
                    </span>
                  </div>
                </section>

                {simMode && (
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
                  <div className="rounded-lg border border-[#dde3de] bg-white p-3">
                    <div className="font-semibold text-[#166534]">Normal</div>
                    <div className="font-mono text-[#556560] mt-0.5">&le; 350 cm</div>
                  </div>
                  <div className="rounded-lg border border-[#dde3de] bg-white p-3">
                    <div className="font-semibold text-[#92400e]">Siaga 3</div>
                    <div className="font-mono text-[#556560] mt-0.5">351–450 cm</div>
                  </div>
                  <div className="rounded-lg border border-[#dde3de] bg-white p-3">
                    <div className="font-semibold text-[#b45309]">Siaga 2</div>
                    <div className="font-mono text-[#556560] mt-0.5">451–550 cm</div>
                  </div>
                  <div className="rounded-lg border border-[#fecaca] bg-[#fef2f2] p-3">
                    <div className="font-semibold text-[#991b1b]">Siaga 1</div>
                    <div className="font-mono text-[#991b1b] mt-0.5">&gt; 550 cm</div>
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

                <details className="rounded-xl border border-[#dde3de] bg-white p-4 text-xs">
                  <summary className="cursor-pointer font-semibold text-[#16201d]">
                    Tes upload screenshot KP2C (admin / dev)
                  </summary>
                  <form onSubmit={handleUpload} className="mt-3 space-y-3">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                      className="block w-full text-xs text-[#556560] file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-[#cbd5cf] file:bg-[#f8faf8] file:text-[#16201d] file:font-medium"
                    />
                    <button
                      type="submit"
                      disabled={!uploadFile}
                      className="px-3.5 py-2 rounded-lg bg-[#0d6e6e] text-white font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      Ekstrak &amp; Simpan
                    </button>
                    {uploadStatus && <p className="text-[#556560]">{uploadStatus}</p>}
                  </form>
                </details>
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
                    className="w-full py-2.5 rounded-lg bg-[#0d6e6e] hover:bg-[#095757] text-white font-semibold disabled:opacity-40 cursor-pointer transition"
                  >
                    {pushState === "subscribed" ? "Notifikasi Aktif" : "Aktifkan Notifikasi"}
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
      <nav className="fixed bottom-0 inset-x-0 border-t border-[#dde3de] bg-white">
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
                className={`flex flex-col items-center gap-1 py-1 cursor-pointer transition ${
                  active ? "text-[#0d6e6e] font-semibold" : "text-[#64746f]"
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
            className="w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-white border border-[#dde3de] p-5 space-y-4 text-xs shadow-xl"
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
