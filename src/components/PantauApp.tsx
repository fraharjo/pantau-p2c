"use client";

import { useEffect, useMemo, useState } from "react";
import ImpactChart, { type ChartPoint } from "@/components/ImpactChart";
import {
  ALERT_LABEL,
  STATION_META,
  classifyP2CLevel,
  getLatestStationTma,
  projectP2CPeak,
} from "@/lib/flood";
import type { AlertLevel, StationId, StatusResponse } from "@/lib/types";

type TabId = "home" | "chart" | "raw" | "notify";

function levelColors(level: AlertLevel) {
  if (level === "SIAGA_1") {
    return {
      badge: "bg-red-500 text-white",
      bar: "bg-red-500",
      text: "text-red-400",
    };
  }
  if (level === "SIAGA_2" || level === "SIAGA_3") {
    return {
      badge: "bg-amber-500 text-slate-950",
      bar: "bg-amber-400",
      text: "text-amber-300",
    };
  }
  return {
    badge: "bg-emerald-500 text-slate-950",
    bar: "bg-emerald-400",
    text: "text-emerald-300",
  };
}

function formatRelativeMinutes(iso: string | null): string {
  if (!iso) return "belum pernah dicek";
  const diffMin = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (diffMin < 1) return "baru saja";
  if (diffMin < 60) return `${diffMin} menit lalu`;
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

export default function PantauApp() {
  const [tab, setTab] = useState<TabId>("home");
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Interactive simulation controls on Grafik tab
  const [simMode, setSimMode] = useState(false);
  const [simCileungsi, setSimCileungsi] = useState(50);
  const [simCikeas, setSimCikeas] = useState(140);

  // Notification preferences
  const [minLevel, setMinLevel] = useState<AlertLevel>("SIAGA_3");
  const [stations, setStations] = useState<StationId[]>(["p2c", "cileungsi", "cikeas"]);
  const [pushState, setPushState] = useState<"idle" | "subscribed" | "unsupported" | "error">("idle");
  const [pushMsg, setPushMsg] = useState("");

  // Dev/admin manual upload state
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string>("");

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
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    if (typeof window !== "undefined" && (!("Notification" in window) || !("serviceWorker" in navigator))) {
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
  const colors = levelColors(effectiveLevel);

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
      setPushMsg("Notifikasi Web Push aktif untuk perangkat ini!");
    } catch (err: unknown) {
      setPushState("error");
      setPushMsg(err instanceof Error ? err.message : "Gagal mengaktifkan notifikasi");
    }
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadFile) return;
    setUploadStatus("Mengirim screenshot ke Gemini Flash OCR...");
    const formData = new FormData();
    formData.append("image", uploadFile);
    try {
      const res = await fetch("/api/ingest/upload", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload gagal");
      setUploadStatus("Berhasil diproses & disimpan!");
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

  return (
    <div className="min-h-screen bg-[#0b1220] text-slate-100 pb-24">
      <div className="max-w-2xl mx-auto px-4 pt-5 space-y-4">
        {/* Header */}
        <header className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold tracking-tight">Pantau P2C</h1>
            <p className="text-xs text-slate-400">
              Sumber: KP2C (@kp2c_info) • Dicek {formatRelativeMinutes(status?.lastCheckedAt ?? null)}
            </p>
          </div>
          <span className={`text-xs font-bold px-3 py-1 rounded-full ${colors.badge}`}>
            {ALERT_LABEL[effectiveLevel].toUpperCase()}
          </span>
        </header>

        {/* Stale / Health Banner */}
        {status?.isStale && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
            <span className="font-semibold">Perhatian Data:</span> {status.latestLogMessage}
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
            Gagal memuat status: {error}
          </div>
        )}

        {loading && !status ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 text-center text-sm text-slate-400">
            Memuat data TMA KP2C...
          </div>
        ) : (
          <>
            {/* TAB 1: BERANDA */}
            {tab === "home" && (
              <div className="space-y-4">
                <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-400">
                      Pertemuan Cileungsi–Cikeas (P2C)
                    </span>
                    <span className="text-2xl font-bold font-mono tabular-nums">
                      {actualP2c} cm
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <div className="w-full h-3 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${colors.bar}`}
                        style={{
                          width: `${Math.min(100, Math.round((Math.max(actualP2c, projectedPeak) / 650) * 100))}%`,
                        }}
                      />
                    </div>
                    <div className="flex justify-between text-xs text-slate-400 font-mono">
                      <span>0</span>
                      <span>350 (N)</span>
                      <span>450 (S2)</span>
                      <span className="text-red-400 font-semibold">550+ (S1)</span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs space-y-1">
                    <div className="font-semibold text-slate-100">
                      Proyeksi Puncak P2C (2–4 jam):{" "}
                      <span className={`font-mono ${colors.text}`}>~{projectedPeak} cm</span>
                    </div>
                    <div className="text-slate-400">
                      Estimasi indikatif berdasarkan gabungan Hulu Cileungsi (3–4 jam) &amp; Hulu Cikeas (2–3 jam).
                    </div>
                  </div>
                </section>

                <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    { id: "cileungsi" as const, val: actualCil },
                    { id: "cikeas" as const, val: actualCik },
                    { id: "p2c" as const, val: actualP2c },
                    { id: "bekasi" as const, val: actualBekasi },
                  ].map(({ id, val }) => {
                    const meta = STATION_META[id];
                    const over = val > meta.normalLimitCm;
                    return (
                      <div
                        key={id}
                        className={`rounded-2xl border p-3.5 bg-slate-900/80 ${
                          over ? "border-amber-500/50" : "border-slate-800"
                        }`}
                      >
                        <div className="text-xs text-slate-400">{meta.name}</div>
                        <div className="flex items-baseline justify-between mt-1.5">
                          <span className="text-xl font-bold font-mono tabular-nums">
                            {val} cm
                          </span>
                          <span
                            className={`text-xs font-mono ${
                              over ? "text-amber-300" : "text-slate-400"
                            }`}
                          >
                            Batas {meta.normalLimitCm} cm
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-1">{meta.etaLabel}</div>
                      </div>
                    );
                  })}
                </section>
              </div>
            )}

            {/* TAB 2: GRAFIK DAMPAK */}
            {tab === "chart" && (
              <div className="space-y-4">
                <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold">
                        Perbandingan Cileungsi + Cikeas → P2C
                      </h2>
                      <p className="text-xs text-slate-400">
                        Garis putus-putus = proyeksi P2C +2–4 jam terhadap batas Siaga 1 (550 cm)
                      </p>
                    </div>
                    <button
                      onClick={() => setSimMode((v) => !v)}
                      className={`text-xs px-3 py-1.5 rounded-lg border font-medium cursor-pointer ${
                        simMode
                          ? "border-sky-400 bg-sky-500/20 text-sky-200"
                          : "border-slate-700 bg-slate-800 text-slate-300"
                      }`}
                    >
                      {simMode ? "Mode Simulasi: ON" : "Coba Simulasi"}
                    </button>
                  </div>

                  <ImpactChart points={chartPoints} projectedP2CPeakCm={projectedPeak} />

                  <div className="flex flex-wrap gap-3 text-xs text-slate-400 pt-2 border-t border-slate-800">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-1 rounded bg-sky-400 inline-block" /> Cileungsi
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-1 rounded bg-violet-400 inline-block" /> Cikeas
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-1 rounded bg-amber-400 inline-block" /> P2C
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-0.5 bg-red-500 inline-block" /> Max Banjir (550)
                    </span>
                  </div>
                </section>

                {simMode && (
                  <section className="rounded-2xl border border-sky-500/30 bg-slate-900/80 p-4 space-y-3 text-xs">
                    <div className="font-semibold text-sky-300">
                      Simulasi Kenaikan Hulu (tidak mengubah data asli)
                    </div>
                    <label className="block space-y-1">
                      <div className="flex justify-between">
                        <span>Hulu Cileungsi (normal 100 cm)</span>
                        <span className="font-mono font-bold">{simCileungsi} cm</span>
                      </div>
                      <input
                        type="range"
                        min={30}
                        max={420}
                        value={simCileungsi}
                        onChange={(e) => setSimCileungsi(Number(e.target.value))}
                        className="w-full accent-sky-400"
                      />
                    </label>
                    <label className="block space-y-1">
                      <div className="flex justify-between">
                        <span>Hulu Cikeas (normal 200 cm)</span>
                        <span className="font-mono font-bold">{simCikeas} cm</span>
                      </div>
                      <input
                        type="range"
                        min={80}
                        max={420}
                        value={simCikeas}
                        onChange={(e) => setSimCikeas(Number(e.target.value))}
                        className="w-full accent-violet-400"
                      />
                    </label>
                  </section>
                )}

                <section className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-2.5">
                    <div className="font-semibold text-emerald-400">Normal</div>
                    <div className="font-mono text-slate-400">&lt; 350 cm</div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-2.5">
                    <div className="font-semibold text-amber-300">Siaga 3</div>
                    <div className="font-mono text-slate-400">351–450 cm</div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-2.5">
                    <div className="font-semibold text-amber-400">Siaga 2</div>
                    <div className="font-mono text-slate-400">451–550 cm</div>
                  </div>
                  <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-2.5">
                    <div className="font-semibold text-red-400">Siaga 1</div>
                    <div className="font-mono text-red-300">&gt; 550 cm</div>
                  </div>
                </section>
              </div>
            )}

            {/* TAB 3: LAPORAN ASLI KP2C */}
            {tab === "raw" && (
              <div className="space-y-4">
                <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold">Laporan Asli KP2C</h2>
                      <p className="text-xs text-slate-400">
                        Ditampilkan utuh tanpa pengeditan sesuai poin #3 KP2C
                      </p>
                    </div>
                    {latest && (
                      <a
                        href={latest.tweetUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-sky-400 hover:underline whitespace-nowrap"
                      >
                        Buka @kp2c_info ↗
                      </a>
                    )}
                  </div>
                  <pre className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 text-xs font-mono whitespace-pre-wrap leading-relaxed text-slate-200">
                    {latest?.rawText ?? "Belum ada laporan."}
                  </pre>
                </section>

                <details className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 text-xs">
                  <summary className="cursor-pointer font-semibold text-slate-300">
                    Admin / Dev: Tes Upload Screenshot KP2C (Gemini Flash OCR)
                  </summary>
                  <form onSubmit={handleUpload} className="mt-3 space-y-3">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                      className="block w-full text-xs text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-slate-700 file:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={!uploadFile}
                      className="px-3 py-1.5 rounded-lg bg-sky-500 text-slate-950 font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      Ekstrak &amp; Simpan
                    </button>
                    {uploadStatus && <p className="text-slate-300">{uploadStatus}</p>}
                  </form>
                </details>
              </div>
            )}

            {/* TAB 4: NOTIFIKASI */}
            {tab === "notify" && (
              <div className="space-y-4">
                <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-4 text-xs">
                  <div>
                    <h2 className="text-sm font-bold text-slate-100">
                      Langganan Web Push Notification
                    </h2>
                    <p className="text-slate-400 mt-0.5">
                      Terima peringatan otomatis di Android &amp; iOS saat status sungai naik.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="font-semibold text-slate-200">Level Minimum Alert</div>
                    <select
                      value={minLevel}
                      onChange={(e) => setMinLevel(e.target.value as AlertLevel)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
                    >
                      <option value="NORMAL">Semua Update (Normal ke atas)</option>
                      <option value="SIAGA_3">Siaga 3 ke atas (Disarankan)</option>
                      <option value="SIAGA_2">Siaga 2 ke atas</option>
                      <option value="SIAGA_1">Hanya Siaga 1 (Darurat Banjir)</option>
                    </select>
                  </div>

                  <div className="space-y-2">
                    <div className="font-semibold text-slate-200">Pos Dipantau</div>
                    <div className="flex flex-wrap gap-2">
                      {(["p2c", "cileungsi", "cikeas", "bekasi"] as StationId[]).map((id) => {
                        const active = stations.includes(id);
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => toggleStation(id)}
                            className={`px-3 py-1.5 rounded-full border cursor-pointer font-medium ${
                              active
                                ? "bg-sky-500 text-slate-950 border-sky-400"
                                : "bg-slate-950 text-slate-400 border-slate-700"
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
                    className="w-full py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold disabled:opacity-40 cursor-pointer"
                  >
                    {pushState === "subscribed"
                      ? "Notifikasi Aktif ✓"
                      : "Aktifkan Notifikasi"}
                  </button>

                  {pushMsg && <p className="text-slate-300">{pushMsg}</p>}
                  {pushState === "unsupported" && (
                    <p className="text-amber-300">
                      Browser ini belum mendukung Web Push Notification.
                    </p>
                  )}
                </section>

                <section className="rounded-2xl border border-sky-500/30 bg-sky-500/10 p-4 space-y-1.5 text-xs text-sky-100">
                  <div className="font-bold">Panduan khusus pengguna iPhone / iOS (16.4+):</div>
                  <p className="text-sky-200/90 leading-relaxed">
                    Di Safari, ketuk tombol <strong>Share (Bagikan)</strong> → pilih{" "}
                    <strong>Add to Home Screen (Tambah ke Layar Utama)</strong>, lalu buka
                    Pantau P2C dari ikon Home Screen agar tombol notifikasi bisa diaktifkan.
                  </p>
                  <p className="text-sky-200/80 pt-1">
                    Catatan: Notifikasi web bersifat standar (tidak menembus mode Silent/DND).
                  </p>
                </section>
              </div>
            )}
          </>
        )}
      </div>

      {/* Bottom Navigation */}
      <nav className="fixed bottom-0 inset-x-0 border-t border-slate-800 bg-[#0b1220]/95 backdrop-blur">
        <div className="max-w-2xl mx-auto grid grid-cols-4 py-2 text-xs">
          {[
            { id: "home" as const, icon: "🏠", label: "Beranda" },
            { id: "chart" as const, icon: "📈", label: "Grafik" },
            { id: "raw" as const, icon: "📄", label: "KP2C" },
            { id: "notify" as const, icon: "🔔", label: "Notif" },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center gap-0.5 py-1 cursor-pointer ${
                tab === item.id ? "text-sky-400 font-semibold" : "text-slate-400"
              }`}
            >
              <span>{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
