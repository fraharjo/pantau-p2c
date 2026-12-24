"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { validateAdminPasswordFormat } from "@/lib/admin-auth";
import {
  FLOOD_DEPTH_META,
  STATION_META,
  addDaysToDateKey,
  getTodayWibDateKey,
} from "@/lib/flood";
import { parseKp2cWhatsAppReport } from "@/lib/kp2c-parser";
import type { FloodAreaReport, StationId } from "@/lib/types";

const SESSION_KEY = "pantau_p2c_admin_secret";
const REPORTS_PER_PAGE = 4;

type AdminTab = "input" | "reports";
type ReportDateFilter = "all" | "today" | "yesterday" | "custom";

const SAMPLE_KP2C_REPORT = `Assalamualaikum Wr. Wb.
Selamat malam, izin melaporkan Tinggi Muka Air (TMA) Wilayah Sungai Cileungsi - Cikeas - Kali Bekasi :
Hari / Tanggal : Rabu, 23 Desember 2026

Hulu Cileungsi (Normal < 100 cm)
Jam 18.00 tma 70 (mendung)
Jam 19.00 tma 85 (gerimis)
Level Siaga : Normal

Hulu Cikeas (Normal < 200 cm)
Jam 18.00 tma 140 (mendung)
Jam 19.00 tma 150 (terang)
Level Siaga : Normal

Pertemuan Cileungsi-Cikeas (P2C) (Normal < 350 cm)
Jam 18.00 tma 190 (mendung)
Jam 19.00 tma 205 (mendung)
Level Siaga : Normal

Bendung Bekasi (Normal < 350 cm)
Jam 18.00 tma 220 (terang)
Jam 19.00 tma 230 (terang)
Level Siaga : Normal`;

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

export default function AdminPage() {
  const [passwordInput, setPasswordInput] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [adminSecret, setAdminSecret] = useState<string>("");
  const [authChecking, setAuthChecking] = useState(true);
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [lockoutUntil, setLockoutUntil] = useState<number>(0);

  const [activeTab, setActiveTab] = useState<AdminTab>("input");

  // Tab 1: Input KP2C
  const [pasteText, setPasteText] = useState("");
  const [sendPush, setSendPush] = useState(true);
  const [unparsedOpen, setUnparsedOpen] = useState(false);
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [uploadStatus, setUploadStatus] = useState("");
  const [uploadBusy, setUploadBusy] = useState(false);
  const [duplicateFound, setDuplicateFound] = useState(false);

  // Tab 2: Reports
  const [reports, setReports] = useState<FloodAreaReport[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [deleteBusyId, setDeleteBusyId] = useState<string | null>(null);
  const [reportMsg, setReportMsg] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFilter, setDateFilter] = useState<ReportDateFilter>("all");
  const [customDate, setCustomDate] = useState("");
  const [reportPage, setReportPage] = useState(1);

  const parsedPreview = useMemo(
    () => (pasteText.trim() ? parseKp2cWhatsAppReport(pasteText) : null),
    [pasteText]
  );

  const loadReports = useCallback(async () => {
    setReportsLoading(true);
    try {
      const res = await fetch("/api/reports", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { reports?: FloodAreaReport[] };
      if (Array.isArray(data.reports)) setReports(data.reports);
    } finally {
      setReportsLoading(false);
    }
  }, []);

  const verifyAndLogin = useCallback(
    async (secret: string, silent = false) => {
      if (!silent) {
        setAuthBusy(true);
        setAuthError("");
      }
      try {
        const res = await fetch("/api/admin/verify", {
          headers: { Authorization: `Bearer ${secret}` },
          cache: "no-store",
        });
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          retryAfterSeconds?: number;
        };
        if (!res.ok) {
          sessionStorage.removeItem(SESSION_KEY);
          if (res.status === 429 && typeof data.retryAfterSeconds === "number") {
            setLockoutUntil(Date.now() + data.retryAfterSeconds * 1000);
          }
          if (!silent) {
            setAuthError(
              data.error || "Kata sandi admin salah. Periksa kembali kredensial Anda."
            );
          }
          return false;
        }
        setLockoutUntil(0);
        sessionStorage.setItem(SESSION_KEY, secret);
        setAdminSecret(secret);
        await loadReports();
        return true;
      } catch {
        if (!silent) setAuthError("Gagal menghubungi server.");
        return false;
      } finally {
        if (!silent) setAuthBusy(false);
      }
    },
    [loadReports]
  );

  useEffect(() => {
    let active = true;
    const saved = sessionStorage.getItem(SESSION_KEY);
    if (!saved) {
      setAuthChecking(false);
      return;
    }
    void verifyAndLogin(saved, true).finally(() => {
      if (active) setAuthChecking(false);
    });
    return () => {
      active = false;
    };
  }, [verifyAndLogin]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (lockoutUntil > Date.now()) {
      const mins = Math.max(1, Math.ceil((lockoutUntil - Date.now()) / 60_000));
      setAuthError(`Terlalu banyak percobaan login gagal. Coba lagi dalam ${mins} menit.`);
      return;
    }
    const secret = passwordInput.trim();
    const formatCheck = validateAdminPasswordFormat(secret);
    if (!formatCheck.valid) {
      setAuthError(
        formatCheck.error ??
          "Format kata sandi tidak valid. Gunakan 6–128 karakter tanpa spasi."
      );
      return;
    }
    await verifyAndLogin(secret, false);
  }

  function handleLogout() {
    sessionStorage.removeItem(SESSION_KEY);
    setAdminSecret("");
    setPasswordInput("");
    setReports([]);
    setReportMsg("");
    setUploadStatus("");
  }

  async function handleDeleteReport(report: FloodAreaReport) {
    if (!confirm(`Hapus laporan banjir di "${report.areaName}"?`)) return;
    setDeleteBusyId(report.id);
    setReportMsg("");
    try {
      const res = await fetch(`/api/reports?id=${encodeURIComponent(report.id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${adminSecret}` },
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Gagal menghapus laporan.");
      setReports((prev) => prev.filter((r) => r.id !== report.id));
      setReportMsg(`Laporan "${report.areaName}" berhasil dihapus.`);
    } catch (err: unknown) {
      setReportMsg(err instanceof Error ? err.message : "Gagal menghapus laporan.");
    } finally {
      setDeleteBusyId(null);
    }
  }

  async function submitKp2cText(force: boolean) {
    if (!pasteText.trim()) return;
    if (!parsedPreview || parsedPreview.readings.length === 0) {
      setUploadStatus("Tidak ditemukan baris 'Jam HH.MM tma N' yang valid pada teks.");
      return;
    }

    setUploadBusy(true);
    setDuplicateFound(false);
    setUploadStatus(force ? "Menimpa laporan KP2C lama..." : "Menyimpan laporan KP2C...");
    try {
      const res = await fetch("/api/admin/kp2c", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminSecret}`,
        },
        body: JSON.stringify({ rawText: pasteText, sendPush, force }),
      });
      const data = (await res.json()) as {
        status?: string;
        reason?: string;
        error?: string;
        parsed?: { readingCount?: number; unparsedCount?: number };
        alert?: { shouldNotify?: boolean };
        push?: { sent?: number };
      };
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan laporan KP2C.");

      if (data.status === "skipped" && data.reason === "duplicate") {
        setDuplicateFound(true);
        setUploadStatus(
          "Laporan dengan tanggal & pembacaan yang sama sudah ada. Jika sebelumnya teks belum lengkap (terpotong), klik 'Timpa Data Lama' di bawah untuk memperbarui."
        );
        return;
      }

      const alertInfo =
        data.alert?.shouldNotify && sendPush
          ? ` · Alert terkirim ke ${data.push?.sent ?? 0} perangkat`
          : " · Tidak ada eskalasi alert baru";
      const warnInfo =
        (data.parsed?.unparsedCount ?? 0) > 0
          ? ` · ${data.parsed?.unparsedCount} baris gagal dibaca tetap disimpan di teks asli`
          : "";
      setUploadStatus(
        `${force ? "Berhasil diperbarui" : "Berhasil disimpan"}! (${data.parsed?.readingCount ?? parsedPreview.readings.length} pembacaan)${alertInfo}${warnInfo}`
      );
      setPasteText("");
    } catch (err: unknown) {
      setUploadStatus(err instanceof Error ? err.message : "Gagal menyimpan laporan KP2C.");
    } finally {
      setUploadBusy(false);
    }
  }

  async function handlePasteSubmit(e: React.FormEvent) {
    e.preventDefault();
    await submitKp2cText(false);
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (uploadFiles.length === 0) return;
    setUploadBusy(true);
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

      const parts: string[] = [];
      for (let i = 0; i < uploadFiles.length; i++) {
        setUploadStatus(
          `Membaca gambar ${i + 1}/${uploadFiles.length} dengan Tesseract.js...`
        );
        const result = await worker.recognize(uploadFiles[i]);
        const text = (result.data.text ?? "").trim();
        if (text) parts.push(text);
      }
      await worker.terminate();

      const extracted = parts.join("\n").trim();
      if (!extracted) {
        throw new Error("Teks tidak terbaca dari gambar. Pastikan screenshot jelas.");
      }

      setPasteText(extracted);
      setUploadStatus(
        "Hasil OCR dimasukkan ke pratinjau di atas. Periksa lalu klik Simpan Laporan KP2C."
      );
    } catch (err: unknown) {
      setUploadStatus(err instanceof Error ? err.message : "Gagal membaca gambar.");
    } finally {
      setUploadBusy(false);
    }
  }

  const todayWibKey = getTodayWibDateKey();
  const yesterdayWibKey = addDaysToDateKey(todayWibKey, -1);

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reports.filter((r) => {
      if (q) {
        const hay = `${r.areaName} ${r.note ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (dateFilter === "all") return true;
      const key = toWibDateKeyFromIso(r.reportedAt);
      if (dateFilter === "today") return key === todayWibKey;
      if (dateFilter === "yesterday") return key === yesterdayWibKey;
      if (dateFilter === "custom" && customDate) return key === customDate;
      return true;
    });
  }, [reports, searchQuery, dateFilter, customDate, todayWibKey, yesterdayWibKey]);

  const totalPages = Math.max(1, Math.ceil(filteredReports.length / REPORTS_PER_PAGE));
  const safePage = Math.min(reportPage, totalPages);
  const paginatedReports = useMemo(() => {
    const start = (safePage - 1) * REPORTS_PER_PAGE;
    return filteredReports.slice(start, start + REPORTS_PER_PAGE);
  }, [filteredReports, safePage]);

  const badgeCountText = reports.length > 99 ? "99+" : String(reports.length);

  if (authChecking) {
    return (
      <div className="max-w-md mx-auto min-h-screen bg-[#F4F6F5] shadow-sm flex flex-col justify-center px-4 py-8">
        <div className="bg-white rounded-3xl border border-[#E5EAE8] p-6 shadow-sm space-y-4 animate-pulse">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#E5EAE8]" />
            <div className="space-y-2 flex-1">
              <div className="h-4 w-40 rounded bg-[#E5EAE8]" />
              <div className="h-3 w-52 rounded bg-[#E5EAE8]" />
            </div>
          </div>
          <div className="h-11 w-full rounded-xl bg-[#F4F6F5]" />
          <div className="h-11 w-full rounded-xl bg-[#E5EAE8]" />
        </div>
      </div>
    );
  }

  if (!adminSecret) {
    return (
      <div className="max-w-md mx-auto min-h-screen bg-[#F4F6F5] shadow-sm flex flex-col justify-center px-4 py-8">
        <div className="bg-white rounded-3xl border border-[#E5EAE8] p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#1F655E] flex items-center justify-center text-white shrink-0">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
            </div>
            <div>
              <h1 className="text-base font-bold text-[#181D1B]">Portal Admin · Siaga P2C</h1>
              <p className="text-xs text-[#6B7772]">
                Masuk untuk input laporan KP2C &amp; kelola laporan warga.
              </p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-[#181D1B] mb-1.5">
                Kata Sandi Admin
              </label>
              <div className="relative flex items-center">
                <input
                  type={showPassword ? "text" : "password"}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Masukkan password admin..."
                  required
                  className="w-full min-h-[44px] rounded-xl border border-[#E5EAE8] bg-[#F4F6F5] pl-3 pr-16 text-xs text-[#181D1B]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 px-2 py-1 text-[11px] font-bold text-[#1F655E]"
                >
                  {showPassword ? "Sembunyi" : "Lihat"}
                </button>
              </div>
            </div>

            {authError && (
              <p className="text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-2.5">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authBusy}
              className="w-full min-h-[44px] rounded-xl bg-[#1F655E] hover:bg-[#18524C] text-white text-xs font-bold transition-colors disabled:opacity-50"
            >
              {authBusy ? "Memverifikasi..." : "Masuk ke Portal Admin"}
            </button>
          </form>

          <div className="pt-1 text-center">
            <Link
              href="/?tab=kp2c"
              className="inline-flex items-center justify-center min-h-[44px] text-xs font-semibold text-[#1F655E] hover:underline"
            >
              ← Kembali ke Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto min-h-screen bg-[#F4F6F5] shadow-sm flex flex-col pb-8">
      {/* 2-Row Anti-Overlap Header */}
      <header className="bg-white border-b border-[#E5EAE8] px-4 py-3 sticky top-0 z-30 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Link
            href="/?tab=kp2c"
            className="inline-flex items-center min-h-[36px] px-2.5 py-1 rounded-xl border border-[#E5EAE8] bg-[#F4F6F5] text-xs font-semibold text-[#181D1B] hover:border-[#1F655E]"
          >
            ← Dashboard
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="min-h-[36px] px-3 py-1 rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-xs font-bold text-[#B91C1C]"
          >
            Keluar
          </button>
        </div>
        <div>
          <h1 className="text-[15px] font-bold text-[#181D1B] leading-tight">
            Admin · Pantau P2C
          </h1>
          <p className="text-[11px] text-[#6B7772]">
            Input manual laporan KP2C &amp; moderasi laporan banjir warga
          </p>
        </div>
      </header>

      {/* 2-Tab Switcher */}
      <div className="px-4 pt-4">
        <div className="grid grid-cols-2 gap-1.5 bg-white border border-[#E5EAE8] p-1 rounded-2xl shadow-sm">
          <button
            type="button"
            onClick={() => setActiveTab("input")}
            className={`min-h-[44px] rounded-xl text-xs font-bold transition-colors ${
              activeTab === "input"
                ? "bg-[#1F655E] text-white"
                : "text-[#6B7772] hover:text-[#181D1B]"
            }`}
          >
            Input KP2C
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("reports")}
            className={`min-h-[44px] rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 ${
              activeTab === "reports"
                ? "bg-[#1F655E] text-white"
                : "text-[#6B7772] hover:text-[#181D1B]"
            }`}
          >
            <span>Laporan</span>
            <span
              className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full ${
                activeTab === "reports"
                  ? "bg-white/20 text-white"
                  : "bg-[#F4F6F5] text-[#181D1B]"
              }`}
            >
              {badgeCountText}
            </span>
          </button>
        </div>
      </div>

      <main className="flex-1 px-4 pt-4 space-y-4">
        {/* TAB 1: INPUT KP2C */}
        {activeTab === "input" && (
          <div className="space-y-4">
            <section className="bg-white rounded-2xl border border-[#E5EAE8] p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#181D1B]">
                  Paste Laporan KP2C (WhatsApp)
                </h2>
                <button
                  type="button"
                  onClick={() => setPasteText(SAMPLE_KP2C_REPORT)}
                  className="min-h-[36px] px-2.5 py-1 rounded-xl border border-[#E5EAE8] bg-[#F4F6F5] text-[11px] font-semibold text-[#1F655E] hover:border-[#1F655E]"
                >
                  Isi Contoh
                </button>
              </div>

              <form onSubmit={handlePasteSubmit} className="space-y-3">
                <textarea
                  rows={8}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder="Tempel teks laporan KP2C dari WhatsApp di sini..."
                  className="w-full rounded-xl border border-[#E5EAE8] bg-[#F4F6F5] p-3 font-mono text-xs text-[#181D1B] leading-relaxed"
                />

                {parsedPreview && (
                  <div className="rounded-xl border border-[#E5EAE8] bg-[#F4F6F5]/70 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#181D1B]">
                        Pratinjau Hasil Parse
                      </span>
                      <span className="text-[11px] font-semibold text-[#1F655E]">
                        {parsedPreview.readings.length} titik pembacaan
                      </span>
                    </div>

                    <p className="text-[11px] text-[#6B7772]">
                      Tanggal: <strong>{parsedPreview.reportDateDisplay || "Tidak terdeteksi"}</strong>
                    </p>

                    <div className="grid grid-cols-2 gap-1.5">
                      {(["cileungsi", "cikeas", "p2c", "bekasi"] as StationId[]).map((sid) => (
                        <div
                          key={sid}
                          className="rounded-lg bg-white border border-[#E5EAE8] px-2.5 py-1.5"
                        >
                          <p className="text-[10px] text-[#6B7772] truncate">
                            {STATION_META[sid].name}
                          </p>
                          <p className="text-[11px] font-bold text-[#181D1B]">
                            {parsedPreview.stationLevels[sid]?.label ?? "–"}
                          </p>
                        </div>
                      ))}
                    </div>

                    {parsedPreview.unparsedLines.length > 0 && (
                      <div className="border-t border-[#E5EAE8] pt-2">
                        <button
                          type="button"
                          onClick={() => setUnparsedOpen((v) => !v)}
                          className="w-full flex items-center justify-between text-[11px] font-bold text-[#C2410C]"
                        >
                          <span>
                            Baris gagal dibaca ({parsedPreview.unparsedLines.length})
                          </span>
                          <span>{unparsedOpen ? "Tutup" : "Lihat"}</span>
                        </button>
                        {unparsedOpen && (
                          <ul className="mt-1.5 space-y-1 max-h-32 overflow-y-auto">
                            {parsedPreview.unparsedLines.map((line) => (
                              <li
                                key={line.lineNumber}
                                className="font-mono text-[10px] bg-[#FFF7ED] border border-[#FED7AA] text-[#9A3412] rounded px-2 py-1 break-words"
                              >
                                <span className="font-bold">B{line.lineNumber}:</span> {line.text} ({line.reason})
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <label className="flex items-center gap-2 text-xs text-[#181D1B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sendPush}
                    onChange={(e) => setSendPush(e.target.checked)}
                    className="w-4 h-4 accent-[#1F655E]"
                  />
                  <span>Kirim push notifikasi ke warga jika status siaga naik</span>
                </label>

                <button
                  type="submit"
                  disabled={uploadBusy || !pasteText.trim()}
                  className="w-full min-h-[44px] rounded-xl bg-[#1F655E] hover:bg-[#18524C] text-white text-xs font-bold transition-colors disabled:opacity-40"
                >
                  {uploadBusy ? "Menyimpan..." : "Simpan Laporan KP2C"}
                </button>
              </form>
            </section>

            {/* OCR Screenshot Card */}
            <section className="bg-white rounded-2xl border border-[#E5EAE8] p-4 shadow-sm space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#6B7772]">
                Atau Baca Screenshot (Tesseract OCR)
              </h3>
              <form onSubmit={handleUpload} className="space-y-3">
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => setUploadFiles(Array.from(e.target.files ?? []))}
                  className="block w-full text-xs text-[#6B7772] file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-[#EEF6F4] file:text-[#1F655E]"
                />
                <button
                  type="submit"
                  disabled={uploadBusy || uploadFiles.length === 0}
                  className="w-full min-h-[44px] rounded-xl border border-[#E5EAE8] bg-[#F4F6F5] hover:border-[#1F655E] text-xs font-bold text-[#181D1B] disabled:opacity-40"
                >
                  Baca Gambar ke Pratinjau
                </button>
              </form>
            </section>

            {uploadStatus && (
              <div className="rounded-xl bg-[#EEF6F4] border border-[#CDE3DE] p-3 text-xs font-medium text-[#1F655E] space-y-2.5">
                <p>{uploadStatus}</p>
                {duplicateFound && (
                  <button
                    type="button"
                    disabled={uploadBusy}
                    onClick={() => void submitKp2cText(true)}
                    className="w-full min-h-[40px] rounded-xl bg-[#E66E00] hover:bg-[#C25B00] text-white text-xs font-bold transition-colors disabled:opacity-40"
                  >
                    {uploadBusy ? "Memperbarui..." : "Timpa Data Lama dengan Teks Ini"}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: LAPORAN WARGA */}
        {activeTab === "reports" && (
          <div className="space-y-4">
            <section className="bg-white rounded-2xl border border-[#E5EAE8] p-4 shadow-sm space-y-3">
              {/* 2-Row Card Header */}
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#181D1B]">Daftar Laporan Warga</h2>
                  <p className="text-[11px] text-[#6B7772]">
                    Total {reports.length.toLocaleString("id-ID")} laporan
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadReports}
                  disabled={reportsLoading}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#E5EAE8] bg-[#F4F6F5] text-xs font-bold text-[#1F655E] hover:border-[#1F655E]"
                >
                  {reportsLoading ? "Memuat..." : "Muat Ulang"}
                </button>
              </div>

              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setReportPage(1);
                }}
                placeholder="Cari nama daerah atau catatan..."
                className="w-full min-h-[44px] rounded-xl border border-[#E5EAE8] bg-[#F4F6F5] px-3 text-xs text-[#181D1B]"
              />

              {/* 1-Line Date Filter */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {(
                  [
                    { id: "all", label: "Semua" },
                    { id: "today", label: "Hari Ini" },
                    { id: "yesterday", label: "Kemarin" },
                  ] as const
                ).map((item) => {
                  const active = dateFilter === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setDateFilter(item.id);
                        setReportPage(1);
                      }}
                      className={`whitespace-nowrap shrink-0 min-h-[36px] px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                        active
                          ? "bg-[#1F655E] text-white border-[#1F655E]"
                          : "bg-[#F4F6F5] text-[#181D1B] border-[#E5EAE8]"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
                <input
                  type="date"
                  value={customDate}
                  max={todayWibKey}
                  onChange={(e) => {
                    setCustomDate(e.target.value);
                    setDateFilter(e.target.value ? "custom" : "all");
                    setReportPage(1);
                  }}
                  aria-label="Filter tanggal laporan"
                  className="shrink-0 min-h-[36px] px-2.5 rounded-full text-xs font-semibold border border-[#E5EAE8] bg-[#F4F6F5] text-[#181D1B]"
                />
              </div>

              {reportMsg && (
                <p className="text-xs font-medium text-[#1F655E] bg-[#EEF6F4] border border-[#CDE3DE] rounded-xl p-2.5">
                  {reportMsg}
                </p>
              )}

              {paginatedReports.length === 0 ? (
                <p className="text-xs text-[#6B7772] py-6 text-center">
                  Tidak ada laporan warga yang cocok.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {paginatedReports.map((r) => {
                    const depthMeta = FLOOD_DEPTH_META[r.depth];
                    return (
                      <div
                        key={r.id}
                        className="rounded-xl border border-[#E5EAE8] bg-[#F4F6F5]/60 p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-bold text-[#181D1B] break-words min-w-0">
                            {r.areaName}
                          </span>
                          <span className="shrink-0 whitespace-nowrap text-[10px] font-bold px-2 py-0.5 rounded-full border bg-white border-[#E5EAE8] text-[#181D1B]">
                            {depthMeta.shortLabel}
                          </span>
                        </div>
                        {r.note && (
                          <p className="text-[11px] text-[#4B5853] break-words">{r.note}</p>
                        )}
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <span className="text-[10px] text-[#6B7772]">
                            {new Date(r.reportedAt).toLocaleString("id-ID", {
                              timeZone: "Asia/Jakarta",
                              day: "numeric",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}{" "}
                            WIB
                          </span>
                          <button
                            type="button"
                            disabled={deleteBusyId === r.id}
                            onClick={() => handleDeleteReport(r)}
                            className="min-h-[36px] px-3 py-1 rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[11px] font-bold text-[#B91C1C] disabled:opacity-50"
                          >
                            {deleteBusyId === r.id ? "Menghapus..." : "Hapus"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* 1-Line Pagination without arrows */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between gap-2 pt-1 whitespace-nowrap">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setReportPage((p) => Math.max(1, p - 1))}
                    className="min-h-[36px] px-3 py-1 rounded-xl border border-[#E5EAE8] bg-[#F4F6F5] text-xs font-semibold text-[#181D1B] disabled:opacity-40"
                  >
                    Sebelumnya
                  </button>
                  <span className="text-xs font-semibold text-[#6B7772]">
                    Hal. {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setReportPage((p) => Math.min(totalPages, p + 1))}
                    className="min-h-[36px] px-3 py-1 rounded-xl border border-[#E5EAE8] bg-[#F4F6F5] text-xs font-semibold text-[#181D1B] disabled:opacity-40"
                  >
                    Selanjutnya
                  </button>
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
