"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AdminDesktopShell from "@/components/AdminDesktopShell";
import ShelterModal from "@/components/ShelterModal";
import {
  FLOOD_DEPTH_META,
  STATION_META,
  addDaysToDateKey,
  getTodayWibDateKey,
} from "@/lib/flood";
import { parseKp2cWhatsAppReport } from "@/lib/kp2c-parser";
import { formatDistanceFromP2c } from "@/lib/shelters";
import type {
  EvacuationShelter,
  FloodAreaReport,
  ShelterStatus,
  StationId,
} from "@/lib/types";

const DRAFT_KEY = "siaga_p2c_admin_draft";
const REPORTS_PER_PAGE = 20;
const SHELTERS_PER_PAGE = 20;
const LOAD_TIMEOUT_MS = 8000;

type AdminTab = "input" | "reports" | "posko";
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

export default function AdminDashboardClient() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<AdminTab>("input");

  // Initial dashboard loading + 8s timeout state
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  // Tab 1: Input KP2C (persisted draft in localStorage)
  const [pasteText, setPasteText] = useState("");
  const draftHydratedRef = useRef(false);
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

  // Tab 3: Posko Evakuasi
  const [shelters, setShelters] = useState<EvacuationShelter[]>([]);
  const [shelterBusyId, setShelterBusyId] = useState<string | null>(null);
  const [shelterMsg, setShelterMsg] = useState("");
  const [previewPendingId, setPreviewPendingId] = useState<string | null>(null);
  const [shelterPage, setShelterPage] = useState(1);
  const [shelterModalState, setShelterModalState] = useState<{
    open: boolean;
    mode: "admin_add" | "admin_edit";
    shelter: EvacuationShelter | null;
  }>({ open: false, mode: "admin_add", shelter: null });

  const parsedPreview = useMemo(
    () => (pasteText.trim() ? parseKp2cWhatsAppReport(pasteText) : null),
    [pasteText]
  );

  // Restore draft from localStorage on mount
  useEffect(() => {
    try {
      const savedDraft = window.localStorage.getItem(DRAFT_KEY);
      if (savedDraft) setPasteText(savedDraft);
    } catch {
      // Ignore storage error
    }
    draftHydratedRef.current = true;
  }, []);

  // Persist draft to localStorage on change
  useEffect(() => {
    if (!draftHydratedRef.current) return;
    try {
      if (pasteText) {
        window.localStorage.setItem(DRAFT_KEY, pasteText);
      } else {
        window.localStorage.removeItem(DRAFT_KEY);
      }
    } catch {
      // Ignore storage error
    }
  }, [pasteText]);

  const loadReports = useCallback(async (isInitial = false) => {
    if (isInitial) {
      setInitialLoading(true);
    }
    setReportsLoading(true);
    setLoadError("");

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), LOAD_TIMEOUT_MS);

    try {
      const [repRes, shelterRes] = await Promise.all([
        fetch("/api/reports", {
          cache: "no-store",
          signal: controller.signal,
        }),
        fetch("/api/shelters?all=1", {
          cache: "no-store",
          credentials: "include",
          signal: controller.signal,
        }),
      ]);
      if (!repRes.ok) {
        throw new Error(`Gagal memuat data dashboard (HTTP ${repRes.status}).`);
      }
      const data = (await repRes.json()) as { reports?: FloodAreaReport[] };
      if (Array.isArray(data.reports)) setReports(data.reports);

      if (shelterRes.ok) {
        const sData = (await shelterRes.json()) as { shelters?: EvacuationShelter[] };
        if (Array.isArray(sData.shelters)) setShelters(sData.shelters);
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setLoadError("Memuat dashboard melebihi 8 detik. Periksa koneksi Anda lalu coba lagi.");
      } else {
        setLoadError(
          err instanceof Error ? err.message : "Gagal memuat data dashboard."
        );
      }
    } finally {
      window.clearTimeout(timer);
      setReportsLoading(false);
      if (isInitial) {
        setInitialLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadReports(true);
  }, [loadReports]);

  async function handleApproveShelter(shelter: EvacuationShelter) {
    setShelterBusyId(shelter.id);
    setShelterMsg("");
    try {
      const res = await fetch("/api/shelters", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ id: shelter.id, pending: false, status: "Aktif" }),
      });
      if (res.status === 401) {
        router.replace("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        shelter?: EvacuationShelter;
        error?: string;
      };
      if (!res.ok || !data.shelter) {
        throw new Error(data.error || "Gagal menyetujui usulan posko.");
      }
      setShelters((prev) => prev.map((s) => (s.id === shelter.id ? data.shelter! : s)));
      if (previewPendingId === shelter.id) setPreviewPendingId(null);
      setShelterMsg(`Posko "${shelter.name}" disetujui dan tampil di peta publik.`);
    } catch (err: unknown) {
      setShelterMsg(err instanceof Error ? err.message : "Gagal menyetujui usulan posko.");
    } finally {
      setShelterBusyId(null);
    }
  }

  async function handleRejectShelter(shelter: EvacuationShelter) {
    if (!confirm(`Tolak dan hapus usulan posko "${shelter.name}"?`)) return;
    setShelterBusyId(shelter.id);
    setShelterMsg("");
    try {
      const res = await fetch(`/api/shelters?id=${encodeURIComponent(shelter.id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (res.status === 401) {
        router.replace("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Gagal menolak usulan posko.");
      setShelters((prev) => prev.filter((s) => s.id !== shelter.id));
      if (previewPendingId === shelter.id) setPreviewPendingId(null);
      setShelterMsg(`Usulan posko "${shelter.name}" ditolak dan dihapus.`);
    } catch (err: unknown) {
      setShelterMsg(err instanceof Error ? err.message : "Gagal menolak usulan posko.");
    } finally {
      setShelterBusyId(null);
    }
  }

  async function handleStatusChangeShelter(shelter: EvacuationShelter, status: ShelterStatus) {
    if (shelter.status === status) return;
    setShelterBusyId(shelter.id);
    setShelterMsg("");
    try {
      const res = await fetch("/api/shelters", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ id: shelter.id, status }),
      });
      if (res.status === 401) {
        router.replace("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        shelter?: EvacuationShelter;
        error?: string;
      };
      if (!res.ok || !data.shelter) {
        throw new Error(data.error || "Gagal mengubah status posko.");
      }
      setShelters((prev) => prev.map((s) => (s.id === shelter.id ? data.shelter! : s)));
      setShelterMsg(`Status posko "${shelter.name}" diubah ke ${status}.`);
    } catch (err: unknown) {
      setShelterMsg(err instanceof Error ? err.message : "Gagal mengubah status posko.");
    } finally {
      setShelterBusyId(null);
    }
  }

  async function handleDeleteShelter(shelter: EvacuationShelter) {
    if (!confirm(`Hapus posko evakuasi "${shelter.name}"?`)) return;
    setShelterBusyId(shelter.id);
    setShelterMsg("");
    try {
      const res = await fetch(`/api/shelters?id=${encodeURIComponent(shelter.id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (res.status === 401) {
        router.replace("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Gagal menghapus posko.");
      setShelters((prev) => prev.filter((s) => s.id !== shelter.id));
      setShelterMsg(`Posko "${shelter.name}" berhasil dihapus.`);
    } catch (err: unknown) {
      setShelterMsg(err instanceof Error ? err.message : "Gagal menghapus posko.");
    } finally {
      setShelterBusyId(null);
    }
  }

  async function handleLogout() {
    try {
      await fetch("/api/admin/verify", { method: "DELETE", cache: "no-store" });
    } catch {
      // Ignore network error on logout
    }
    router.replace("/admin/login");
    router.refresh();
  }

  async function handleDeleteReport(report: FloodAreaReport) {
    if (!confirm(`Hapus laporan banjir di "${report.areaName}"?`)) return;
    setDeleteBusyId(report.id);
    setReportMsg("");
    try {
      const res = await fetch(`/api/reports?id=${encodeURIComponent(report.id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (res.status === 401) {
        router.replace("/admin/login");
        return;
      }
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
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ rawText: pasteText, sendPush, force }),
      });
      if (res.status === 401) {
        router.replace("/admin/login");
        return;
      }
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
      try {
        window.localStorage.removeItem(DRAFT_KEY);
      } catch {
        // Ignore storage error
      }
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
  const pendingShelters = useMemo(() => shelters.filter((s) => s.pending), [shelters]);
  const registeredShelters = useMemo(() => shelters.filter((s) => !s.pending), [shelters]);
  const pendingBadgeCountText =
    pendingShelters.length > 99 ? "99+" : String(pendingShelters.length);
  const shelterBadgeCountText = shelters.length > 99 ? "99+" : String(shelters.length);
  const pageStart = filteredReports.length === 0 ? 0 : (safePage - 1) * REPORTS_PER_PAGE + 1;
  const pageEnd = Math.min(safePage * REPORTS_PER_PAGE, filteredReports.length);
  const totalShelterPages = Math.max(
    1,
    Math.ceil(registeredShelters.length / SHELTERS_PER_PAGE)
  );
  const safeShelterPage = Math.min(shelterPage, totalShelterPages);
  const paginatedRegisteredShelters = useMemo(() => {
    const start = (safeShelterPage - 1) * SHELTERS_PER_PAGE;
    return registeredShelters.slice(start, start + SHELTERS_PER_PAGE);
  }, [registeredShelters, safeShelterPage]);
  const shelterPageStart =
    registeredShelters.length === 0 ? 0 : (safeShelterPage - 1) * SHELTERS_PER_PAGE + 1;
  const shelterPageEnd = Math.min(safeShelterPage * SHELTERS_PER_PAGE, registeredShelters.length);

  return (
    <AdminDesktopShell
      title="Portal Admin · Siaga P2C"
      subtitle="Input manual laporan KP2C, moderasi laporan warga, dan manajemen posko"
      floodCount={reports.length}
      headerRight={
        <button
          type="button"
          onClick={handleLogout}
          className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] px-3.5 py-2 text-xs font-bold text-[#C81E1E] transition-colors whitespace-nowrap"
        >
          Keluar
        </button>
      }
    >
      {/* Dashboard-shaped Loading Skeleton */}
      {initialLoading ? (
        <div className="space-y-5 animate-pulse">
          <div className="glass-card rounded-[26px] p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-9 w-40 rounded-xl bg-[#E5EAE8]" />
              <div className="h-9 w-72 rounded-xl bg-[#EEF2F0]" />
            </div>
            <div className="h-9 w-20 rounded-xl bg-[#FEF2F2]" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 glass-card rounded-[26px] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="h-5 w-48 rounded bg-[#E5EAE8]" />
                <div className="h-7 w-20 rounded-lg bg-[#EEF6F4]" />
              </div>
              <div className="h-64 w-full rounded-xl bg-[#F4F6F5]" />
              <div className="h-16 w-full rounded-xl bg-[#FAFBFB] border border-dashed border-gray-200" />
            </div>
            <div className="lg:col-span-6 glass-card rounded-[26px] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="h-5 w-44 rounded bg-[#E5EAE8]" />
                <div className="h-6 w-24 rounded-full bg-[#ECFDF5]" />
              </div>
              <div className="h-64 w-full rounded-xl bg-[#F4F6F5]" />
              <div className="h-11 w-full rounded-xl bg-[#E5EAE8]" />
            </div>
          </div>
        </div>
      ) : loadError ? (
        <div className="max-w-lg mx-auto mt-8 rounded-2xl bg-white border border-[#FECACA] p-6 shadow-sm space-y-3">
          <h2 className="text-base font-extrabold text-[#C81E1E]">Gagal Memuat Dashboard</h2>
          <p className="text-xs text-[#4B5853] leading-relaxed">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadReports(true)}
            className="w-full min-h-[44px] rounded-full bg-brand-primary hover:bg-brand-dark text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] cursor-pointer text-xs font-bold transition-colors"
          >
            Coba lagi
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Top Admin Bar */}
          <div className="glass-card rounded-[26px] p-2 sm:p-3 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
            <div className="flex sm:inline-flex items-center justify-between gap-1 bg-[#EEF2F0] p-1 rounded-xl w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setActiveTab("input")}
                className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg text-[11px] sm:text-xs transition flex items-center justify-center gap-1 whitespace-nowrap shrink-0 ${
                  activeTab === "input"
                    ? "font-bold bg-brand-primary text-white shadow-[0_6px_14px_-4px_rgba(37,99,235,0.35)]"
                    : "font-semibold text-[#5F6B66] hover:text-[#181D1B]"
                }`}
              >
                <span>Input Data</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("reports")}
                className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg text-[11px] sm:text-xs transition flex items-center justify-center gap-1 whitespace-nowrap shrink-0 ${
                  activeTab === "reports"
                    ? "font-bold bg-brand-primary text-white shadow-[0_6px_14px_-4px_rgba(37,99,235,0.35)]"
                    : "font-semibold text-[#5F6B66] hover:text-[#181D1B]"
                }`}
              >
                <span>Laporan</span>
                <span
                  className={`shrink-0 px-1.5 py-0.5 rounded-full text-[10px] sm:text-[10.5px] font-bold ${
                    activeTab === "reports"
                      ? "bg-white/20 text-white"
                      : "bg-gray-300/80 text-gray-700"
                  }`}
                >
                  {badgeCountText}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("posko")}
                className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg text-[11px] sm:text-xs transition flex items-center justify-center gap-1 whitespace-nowrap shrink-0 ${
                  activeTab === "posko"
                    ? "font-bold bg-brand-primary text-white shadow-[0_6px_14px_-4px_rgba(37,99,235,0.35)]"
                    : "font-semibold text-[#5F6B66] hover:text-[#181D1B]"
                }`}
              >
                <span>Posko Evakuasi</span>
                {pendingShelters.length > 0 ? (
                  <span className="shrink-0 px-1.5 py-0.5 rounded-full text-[10px] sm:text-[10.5px] font-bold bg-[#E56B00] text-white">
                    {pendingBadgeCountText}
                  </span>
                ) : (
                  <span
                    className={`shrink-0 px-1.5 py-0.5 rounded-full text-[10px] sm:text-[10.5px] font-bold ${
                      activeTab === "posko"
                        ? "bg-white/20 text-white"
                        : "bg-gray-300/80 text-gray-700"
                    }`}
                  >
                    {shelterBadgeCountText}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* ADMIN TAB 1: INPUT KP2C (2-Column Split) */}
          {activeTab === "input" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Left 6 cols: Paste Textarea + OCR Upload Zone */}
              <div className="lg:col-span-6 glass-card rounded-[26px] p-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-4 flex flex-col justify-between">
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[15.5px] font-extrabold text-[#181D1B]">
                      Paste Teks WhatsApp KP2C
                    </h2>
                    <button
                      type="button"
                      onClick={() => setPasteText(SAMPLE_KP2C_REPORT)}
                      className="rounded-full glass-pill px-3 py-1 text-[11.5px] font-bold text-[#171A21] hover:bg-white/95 cursor-pointer transition-colors"
                    >
                      Isi Contoh
                    </button>
                  </div>

                  <form id="kp2c-paste-form" onSubmit={handlePasteSubmit}>
                    <textarea
                      rows={12}
                      value={pasteText}
                      onChange={(e) => setPasteText(e.target.value)}
                      placeholder="Tempel teks laporan KP2C dari WhatsApp di sini..."
                      className="w-full rounded-xl border border-gray-300 bg-[#FAFAFA] p-3.5 font-mono text-[11.5px] text-[#181D1B] leading-relaxed focus:outline-none focus:border-brand-primary/40 focus:bg-white transition-colors"
                    />
                  </form>
                </div>

                {/* OCR Upload Zone */}
                <form
                  onSubmit={handleUpload}
                  className="rounded-xl border-2 border-dashed border-gray-300 bg-[#FAFBFB] p-4 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-[12.5px] font-bold text-[#181D1B]">
                        Upload Screenshot KP2C
                      </p>
                      <p className="text-[11px] text-[#5F6B66]">
                        Unggah gambar laporan WA untuk dibaca otomatis ke pratinjau.
                      </p>
                    </div>
                    <button
                      type="submit"
                      disabled={uploadBusy || uploadFiles.length === 0}
                      className="shrink-0 rounded-xl bg-slate-700 hover:bg-slate-800 px-3.5 py-2 text-xs font-bold text-white transition-colors disabled:opacity-40"
                    >
                      {uploadBusy ? "Membaca..." : "Baca Screenshot"}
                    </button>
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => setUploadFiles(Array.from(e.target.files ?? []))}
                    className="block w-full text-xs text-[#5F6B66] file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-brand-primary file:text-white hover:file:bg-brand-dark file:rounded-full"
                  />
                </form>
              </div>

              {/* Right 6 cols: Pratinjau Hasil Parsing */}
              <div className="lg:col-span-6 glass-card rounded-[26px] p-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)] flex flex-col justify-between space-y-4">
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[15.5px] font-extrabold text-[#181D1B]">
                      Pratinjau Hasil Parsing
                    </h2>
                    <span className="text-[11.5px] font-bold text-[#168055] bg-[#ECFDF5] px-2.5 py-0.5 rounded-full">
                      {parsedPreview ? `${parsedPreview.readings.length} pembacaan` : "0 pembacaan"}
                    </span>
                  </div>

                  {parsedPreview ? (
                    <div className="space-y-3">
                      <p className="text-[12px] text-[#5F6B66]">
                        Tanggal laporan:{" "}
                        <strong className="text-[#181D1B]">
                          {parsedPreview.reportDateDisplay || "Tidak terdeteksi"}
                        </strong>
                      </p>

                      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2">
                        {(["cileungsi", "cikeas", "p2c", "bekasi"] as StationId[]).map((sid) => (
                          <div
                            key={sid}
                            className="rounded-xl bg-[#F8FAF9] border border-[#E5E7EB] px-3 py-2"
                          >
                            <p className="text-[10.5px] text-[#5F6B66] truncate">
                              {STATION_META[sid].name}
                            </p>
                            <p className="text-[12px] font-bold text-[#181D1B] mt-0.5">
                              {parsedPreview.stationLevels[sid]?.label ?? "–"}
                            </p>
                          </div>
                        ))}
                      </div>

                      <div className="rounded-xl border border-[#E5E7EB] overflow-hidden max-h-[300px] overflow-y-auto">
                        <table className="w-full text-left border-collapse text-[12px]">
                          <thead className="bg-[#F4F6F5] sticky top-0 text-[#5F6B66] border-b border-[#E5E7EB]">
                            <tr>
                              <th className="py-2 px-3 font-bold">Pos</th>
                              <th className="py-2 px-2.5 font-bold">Jam</th>
                              <th className="py-2 px-2.5 font-bold">TMA</th>
                              <th className="py-2 px-3 font-bold">Cuaca</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {parsedPreview.readings.length > 0 ? (
                              parsedPreview.readings.map((rd, idx) => (
                                <tr key={`${rd.stationId}-${rd.observedTime}-${idx}`}>
                                  <td className="py-2 px-3 font-semibold text-[#181D1B]">
                                    {STATION_META[rd.stationId]?.shortName ?? rd.stationId}
                                  </td>
                                  <td className="py-2 px-2.5 font-mono text-[#5F6B66]">
                                    {rd.observedTime}
                                  </td>
                                  <td className="py-2 px-2.5 font-mono font-bold text-[#181D1B]">
                                    {rd.tmaCm}
                                    {rd.isPlus ? "+" : ""} cm
                                  </td>
                                  <td className="py-2 px-3 text-[#5F6B66]">
                                    {rd.weather || "–"}
                                  </td>
                                </tr>
                              ))
                            ) : (
                              <tr>
                                <td colSpan={4} className="py-5 text-center text-[#5F6B66]">
                                  Belum ada baris TMA terbaca
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>

                      {parsedPreview.unparsedLines.length > 0 && (
                        <div className="border-t border-gray-100 pt-2">
                          <button
                            type="button"
                            onClick={() => setUnparsedOpen((v) => !v)}
                            className="w-full flex items-center justify-between text-[11.5px] font-bold text-[#C2410C]"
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
                                  className="font-mono text-[10.5px] bg-[#FFF7ED] border border-[#FED7AA] text-[#9A3412] rounded-lg px-2.5 py-1 break-words"
                                >
                                  <span className="font-bold">B{line.lineNumber}:</span>{" "}
                                  {line.text} ({line.reason})
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#FAFBFB] py-12 px-4 text-center">
                      <p className="text-xs text-[#5F6B66]">
                        Tempel teks laporan WhatsApp di sebelah kiri atau baca screenshot untuk melihat pratinjau hasil parsing.
                      </p>
                    </div>
                  )}
                </div>

                <div className="space-y-3 pt-3 border-t border-gray-100">
                  <label className="flex items-center gap-2 text-[12.5px] font-medium text-[#181D1B] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sendPush}
                      onChange={(e) => setSendPush(e.target.checked)}
                      className="w-4 h-4 accent-brand-primary rounded"
                    />
                    <span>Kirim push notification otomatis jika status siaga naik</span>
                  </label>

                  <button
                    type="submit"
                    form="kp2c-paste-form"
                    disabled={uploadBusy || !pasteText.trim()}
                    className="w-full min-h-[44px] rounded-full bg-brand-primary hover:bg-brand-dark text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] cursor-pointer text-[13.5px] font-bold py-3 shadow-sm transition-colors disabled:opacity-40"
                  >
                    {uploadBusy ? "Menyimpan..." : "Simpan Laporan KP2C"}
                  </button>

                  {uploadStatus && (
                    <div className="rounded-xl glass-tile rounded-2xl p-3.5 text-xs font-medium text-[#171A21] space-y-2.5">
                      <p>{uploadStatus}</p>
                      {duplicateFound && (
                        <button
                          type="button"
                          disabled={uploadBusy}
                          onClick={() => void submitKp2cText(true)}
                          className="w-full min-h-[40px] rounded-xl bg-[#E56B00] hover:bg-[#C2410C] text-white text-xs font-bold transition-colors disabled:opacity-40"
                        >
                          {uploadBusy ? "Memperbarui..." : "Timpa Data Lama dengan Teks Ini"}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ADMIN TAB 2: KELOLA LAPORAN BANJIR WARGA */}
          {activeTab === "reports" && (
            <section className="glass-card rounded-[26px] p-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-4">
              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                <div>
                  <h2 className="text-[16px] font-extrabold text-[#181D1B]">
                    Kelola Laporan Banjir Warga
                  </h2>
                  <p className="text-[12px] text-[#5F6B66]">
                    {filteredReports.length.toLocaleString("id-ID")} laporan aktif · Tersinkronisasi langsung dengan Peta Warga
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setReportPage(1);
                    }}
                    placeholder="Cari lokasi atau catatan..."
                    className="w-full sm:w-56 rounded-xl border border-gray-300 bg-[#FAFAFA] px-3 py-1.5 text-[12.5px] text-[#181D1B] focus:outline-none focus:border-brand-primary/40 focus:bg-white"
                  />

                  <div className="flex items-center gap-1 flex-nowrap w-full sm:w-auto">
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
                          className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] transition-colors whitespace-nowrap ${
                            active
                              ? "font-bold bg-brand-primary text-white shadow-sm"
                              : "font-semibold bg-[#F2F4F2] text-[#5F6B66] hover:bg-[#E6EAE8]"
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
                      className="min-w-0 flex-1 sm:flex-none rounded-full border border-gray-300 bg-[#F8F9F8] px-2 py-1 text-[11px] font-semibold text-[#181D1B] focus:outline-none focus:border-brand-primary/40"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => void loadReports(false)}
                    disabled={reportsLoading}
                    className="rounded-full glass-pill hover:bg-white/95 px-3.5 py-1.5 text-[11.5px] font-bold text-[#171A21] cursor-pointer transition-colors disabled:opacity-50"
                  >
                    {reportsLoading ? "Memuat..." : "Muat Ulang"}
                  </button>
                </div>
              </div>

              {reportMsg && (
                <p className="text-xs font-medium text-[#171A21] glass-tile rounded-2xl p-3">
                  {reportMsg}
                </p>
              )}

              {paginatedReports.length === 0 ? (
                <div className="rounded-xl border border-[#E5E7EB] py-10 text-center text-xs text-[#5F6B66]">
                  Tidak ada laporan yang cocok.
                </div>
              ) : (
                <>
                  {/* Mobile Card List */}
                  <div className="space-y-2.5 lg:hidden">
                    {paginatedReports.map((r) => {
                      const depthMeta = FLOOD_DEPTH_META[r.depth];
                      return (
                        <div
                          key={r.id}
                          className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-[13px] font-bold text-[#181D1B] break-words min-w-0">
                              {r.areaName}
                            </span>
                            <span
                              className={`shrink-0 whitespace-nowrap rounded-lg border px-2 py-0.5 text-[11px] font-bold ${depthMeta.bgClass} ${depthMeta.textClass}`}
                            >
                              {depthMeta.shortLabel}
                            </span>
                          </div>
                          {r.note && (
                            <p className="text-[11.5px] text-[#4A5651] break-words">{r.note}</p>
                          )}
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <span className="text-[11px] text-[#5F6B66]">
                              {new Date(r.reportedAt).toLocaleString("id-ID", {
                                timeZone: "Asia/Jakarta",
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}{" "}
                              WIB
                            </span>
                            <button
                              type="button"
                              disabled={deleteBusyId === r.id}
                              onClick={() => void handleDeleteReport(r)}
                              className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] px-2.5 py-1 text-[11.5px] font-bold text-[#C81E1E] disabled:opacity-50"
                            >
                              {deleteBusyId === r.id ? "Menghapus..." : "Hapus"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Data Table */}
                  <div className="hidden lg:block rounded-xl border border-[#E5E7EB] overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[12.5px]">
                      <thead className="bg-[#F4F6F5] text-[#5F6B66] border-b border-[#E5E7EB]">
                        <tr>
                          <th className="py-3 px-4 font-bold">Lokasi</th>
                          <th className="py-3 px-3 font-bold whitespace-nowrap">Ketinggian</th>
                          <th className="py-3 px-3 font-bold">Catatan</th>
                          <th className="py-3 px-3 font-bold whitespace-nowrap">Waktu</th>
                          <th className="py-3 px-4 font-bold text-right whitespace-nowrap">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {paginatedReports.map((r) => {
                          const depthMeta = FLOOD_DEPTH_META[r.depth];
                          return (
                            <tr key={r.id} className="hover:bg-[#FAFBFB] transition-colors">
                              <td className="py-3 px-4 font-bold text-[#181D1B]">
                                {r.areaName}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <span
                                  className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold ${depthMeta.bgClass} ${depthMeta.textClass}`}
                                >
                                  {depthMeta.shortLabel}
                                </span>
                              </td>
                              <td className="py-3 px-3 text-[#4A5651] max-w-xs truncate">
                                {r.note || "–"}
                              </td>
                              <td className="py-3 px-3 text-[#5F6B66] whitespace-nowrap">
                                {new Date(r.reportedAt).toLocaleString("id-ID", {
                                  timeZone: "Asia/Jakarta",
                                  day: "numeric",
                                  month: "short",
                                  year: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}{" "}
                                WIB
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  disabled={deleteBusyId === r.id}
                                  onClick={() => void handleDeleteReport(r)}
                                  className="rounded-lg bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] px-2.5 py-1 text-[11.5px] font-bold text-[#C81E1E] disabled:opacity-50 transition-colors"
                                >
                                  {deleteBusyId === r.id ? "Menghapus..." : "Hapus"}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-[12px] text-[#5F6B66]">
                  {filteredReports.length === 0
                    ? "0 laporan"
                    : `Menampilkan ${pageStart}–${pageEnd} dari ${filteredReports.length.toLocaleString(
                        "id-ID"
                      )} laporan`}
                </span>
                <div className="flex items-center justify-between gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setReportPage((p) => Math.max(1, p - 1))}
                    className="rounded-xl border border-gray-200 bg-white hover:bg-gray-50 px-3 py-1.5 text-xs font-semibold text-[#181D1B] disabled:opacity-40 transition-colors"
                  >
                    Sebelumnya
                  </button>
                  <span className="text-xs font-bold text-[#171A21]">
                    Hal. {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setReportPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded-xl border border-gray-200 bg-white hover:bg-gray-50 px-3 py-1.5 text-xs font-semibold text-[#181D1B] disabled:opacity-40 transition-colors"
                  >
                    Selanjutnya
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* ADMIN TAB 3: POSKO EVAKUASI */}
          {activeTab === "posko" && (
            <div className="space-y-4">
              {shelterMsg && (
                <div className="rounded-xl bg-[#EEF6F4] border border-[#CDE3DE] px-4 py-3 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#171A21]">{shelterMsg}</span>
                  <button
                    type="button"
                    onClick={() => setShelterMsg("")}
                    className="text-xs font-bold text-[#171A21] underline shrink-0"
                  >
                    Tutup
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left 5 cols: Pending Citizen Proposals */}
                <section className="lg:col-span-5 glass-card rounded-[26px] p-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[15.5px] font-extrabold text-[#181D1B]">
                      Usulan Warga (Pending)
                    </h2>
                    <span className="rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-2.5 py-0.5 text-[11px] font-bold text-[#C2410C]">
                      {pendingShelters.length} pending
                    </span>
                  </div>

                  {pendingShelters.length === 0 ? (
                    <p className="py-8 text-center text-xs text-[#5F6B66]">
                      Tidak ada usulan pending.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {pendingShelters.map((s) => {
                        const isPreviewOpen = previewPendingId === s.id;
                        return (
                          <div
                            key={s.id}
                            className="rounded-xl border border-[#FDBA74] bg-[#FFF7ED]/60 p-3.5 space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-[13.5px] font-bold text-[#181D1B] break-words">
                                  {s.name}
                                </p>
                                <p className="text-[11.5px] text-[#5F6B66] mt-0.5 break-words">
                                  {s.category} · {s.lat.toFixed(4)}, {s.lng.toFixed(4)}
                                  {s.pic ? ` · PIC: ${s.pic}` : ""}
                                </p>
                              </div>
                              <span className="shrink-0 text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">
                                {formatDistanceFromP2c(s.lat, s.lng)}
                              </span>
                            </div>

                            {s.facilities.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {s.facilities.map((fac) => (
                                  <span
                                    key={fac}
                                    className="text-[10.5px] px-2 py-0.5 rounded-md bg-white border border-[#FDBA74]/50 text-[#4B5853] font-medium"
                                  >
                                    {fac}
                                  </span>
                                ))}
                              </div>
                            )}

                            <div className="flex items-center gap-2 pt-0.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewPendingId(isPreviewOpen ? null : s.id)
                                }
                                className="rounded-lg border border-gray-200 bg-white hover:bg-gray-50 px-2.5 py-1.5 text-[11px] font-bold text-[#181D1B]"
                              >
                                {isPreviewOpen ? "Tutup Peta" : "Cek Titik"}
                              </button>
                              <button
                                type="button"
                                disabled={shelterBusyId === s.id}
                                onClick={() => void handleApproveShelter(s)}
                                className="flex-1 rounded-lg bg-[#168055] hover:bg-[#146C33] py-1.5 text-xs font-bold text-white transition-colors disabled:opacity-50"
                              >
                                Setujui
                              </button>
                              <button
                                type="button"
                                disabled={shelterBusyId === s.id}
                                onClick={() => void handleRejectShelter(s)}
                                className="flex-1 rounded-lg bg-white border border-[#FECACA] hover:bg-[#FEF2F2] py-1.5 text-xs font-bold text-[#C81E1E] transition-colors disabled:opacity-50"
                              >
                                Tolak
                              </button>
                            </div>

                            {isPreviewOpen && (
                              <div className="pt-1 space-y-1">
                                <div className="w-full h-40 rounded-xl overflow-hidden border border-[#E5E7EB] bg-[#F4F6F5]">
                                  <iframe
                                    title={`Preview lokasi ${s.name}`}
                                    src={`https://www.openstreetmap.org/export/embed.html?bbox=${s.lng - 0.008},${s.lat - 0.006},${s.lng + 0.008},${s.lat + 0.006}&layer=mapnik&marker=${s.lat},${s.lng}`}
                                    className="w-full h-full border-0"
                                  />
                                </div>
                                <p className="text-[10.5px] font-mono text-[#5F6B66]">
                                  Koordinat: {s.lat.toFixed(5)}, {s.lng.toFixed(5)}
                                </p>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Right 7 cols: Registered Shelters */}
                <section className="lg:col-span-7 glass-card rounded-[26px] p-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-[15.5px] font-extrabold text-[#181D1B]">
                        Posko Evakuasi Terdaftar ({registeredShelters.length})
                      </h2>
                      <p className="text-[12px] text-[#5F6B66]">
                        Ubah status 1-tap untuk memperbarui pin di Peta Warga
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setShelterModalState({
                          open: true,
                          mode: "admin_add",
                          shelter: null,
                        })
                      }
                      className="rounded-full bg-brand-primary hover:bg-brand-dark px-4 py-2 text-xs font-bold text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] cursor-pointer transition-colors whitespace-nowrap"
                    >
                      + Tambah Posko
                    </button>
                  </div>

                  {registeredShelters.length === 0 ? (
                    <p className="py-8 text-center text-xs text-[#5F6B66]">
                      Belum ada posko terdaftar.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {paginatedRegisteredShelters.map((s) => (
                        <div
                          key={s.id}
                          className="rounded-xl border border-gray-200 bg-[#FAFAFA] p-3.5 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h3 className="text-[13.5px] font-bold text-[#181D1B] break-words">
                                {s.name}
                              </h3>
                              <p className="text-[11px] text-[#5F6B66] mt-0.5 break-words">
                                {s.category} · {s.lat.toFixed(4)}, {s.lng.toFixed(4)} ·{" "}
                                <span className="font-semibold text-[#171A21]">
                                  {formatDistanceFromP2c(s.lat, s.lng)}
                                </span>
                                {s.pic ? ` · PIC: ${s.pic}` : ""}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={shelterBusyId === s.id}
                                onClick={() =>
                                  setShelterModalState({
                                    open: true,
                                    mode: "admin_edit",
                                    shelter: s,
                                  })
                                }
                                className="rounded-full glass-pill hover:bg-white/95 px-2.5 py-1 text-[11px] font-bold text-[#181D1B] transition-colors disabled:opacity-50"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={shelterBusyId === s.id}
                                onClick={() => void handleDeleteShelter(s)}
                                className="rounded-lg bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] px-2.5 py-1 text-[11px] font-bold text-[#C81E1E] transition-colors disabled:opacity-50"
                              >
                                Hapus
                              </button>
                            </div>
                          </div>

                          {/* 1-Tap Status Toggle */}
                          <div className="grid grid-cols-4 gap-1.5">
                            {(["Aktif", "Siaga", "Penuh", "Nonaktif"] as const).map((st) => {
                              const isActive = s.status === st;
                              const activeClass =
                                st === "Aktif"
                                  ? "bg-[#168055] border-[#168055] text-white"
                                  : st === "Siaga"
                                    ? "bg-[#D97706] border-[#D97706] text-white"
                                    : st === "Penuh"
                                      ? "bg-[#C81E1E] border-[#C81E1E] text-white"
                                      : "bg-slate-600 border-slate-600 text-white";
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  disabled={shelterBusyId === s.id}
                                  onClick={() => void handleStatusChangeShelter(s, st)}
                                  className={`rounded-lg border py-1.5 text-[11px] font-bold transition-colors disabled:opacity-50 ${
                                    isActive
                                      ? activeClass
                                      : "bg-white border-gray-200 text-gray-500 hover:bg-gray-50"
                                  }`}
                                >
                                  {st}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {registeredShelters.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <span className="text-[12px] text-[#5F6B66]">
                        Menampilkan {shelterPageStart}–{shelterPageEnd} dari{" "}
                        {registeredShelters.length.toLocaleString("id-ID")} posko
                      </span>
                      <div className="flex items-center justify-between gap-2 w-full sm:w-auto">
                        <button
                          type="button"
                          disabled={safeShelterPage <= 1}
                          onClick={() => setShelterPage((p) => Math.max(1, p - 1))}
                          className="rounded-xl border border-gray-200 bg-white hover:bg-gray-50 px-3 py-1.5 text-xs font-semibold text-[#181D1B] disabled:opacity-40 transition-colors"
                        >
                          Sebelumnya
                        </button>
                        <span className="text-xs font-bold text-[#171A21]">
                          Hal. {safeShelterPage} / {totalShelterPages}
                        </span>
                        <button
                          type="button"
                          disabled={safeShelterPage >= totalShelterPages}
                          onClick={() =>
                            setShelterPage((p) => Math.min(totalShelterPages, p + 1))
                          }
                          className="rounded-xl border border-gray-200 bg-white hover:bg-gray-50 px-3 py-1.5 text-xs font-semibold text-[#181D1B] disabled:opacity-40 transition-colors"
                        >
                          Selanjutnya
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}
        </div>
      )}

      <ShelterModal
        open={shelterModalState.open}
        mode={shelterModalState.mode}
        initialShelter={shelterModalState.shelter}
        onClose={() =>
          setShelterModalState({ open: false, mode: "admin_add", shelter: null })
        }
        onSuccess={(saved, mode) => {
          setShelterModalState({ open: false, mode: "admin_add", shelter: null });
          if (mode === "admin_edit") {
            setShelters((prev) => prev.map((s) => (s.id === saved.id ? saved : s)));
            setShelterMsg(`Posko "${saved.name}" berhasil diperbarui.`);
          } else {
            setShelters((prev) => [saved, ...prev]);
            setShelterMsg(`Posko "${saved.name}" berhasil ditambahkan.`);
          }
        }}
      />
    </AdminDesktopShell>
  );
}
