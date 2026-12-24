"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
const REPORTS_PER_PAGE = 4;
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

      {/* Dashboard-shaped Loading Skeleton */}
      {initialLoading ? (
        <div className="px-4 pt-4 space-y-4 animate-pulse">
          <div className="grid grid-cols-2 gap-1.5 bg-white border border-[#E5EAE8] p-1 rounded-2xl">
            <div className="h-[44px] rounded-xl bg-[#E5EAE8]" />
            <div className="h-[44px] rounded-xl bg-[#F4F6F5]" />
          </div>
          <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-4 w-44 rounded bg-[#E5EAE8]" />
              <div className="h-8 w-20 rounded-xl bg-[#F4F6F5]" />
            </div>
            <div className="h-40 w-full rounded-xl bg-[#F4F6F5]" />
            <div className="h-4 w-56 rounded bg-[#E5EAE8]" />
            <div className="h-[44px] w-full rounded-xl bg-[#E5EAE8]" />
          </div>
        </div>
      ) : loadError ? (
        <div className="px-4 pt-4">
          <div className="bg-white rounded-2xl border border-[#FECACA] p-5 shadow-sm space-y-3">
            <h2 className="text-sm font-bold text-[#B91C1C]">Gagal Memuat Dashboard</h2>
            <p className="text-xs text-[#4B5853] leading-relaxed">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadReports(true)}
              className="w-full min-h-[44px] rounded-xl bg-[#1F655E] hover:bg-[#18524C] text-white text-xs font-bold transition-colors"
            >
              Coba lagi
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* 3-Tab Switcher */}
          <div className="px-4 pt-4">
            <div className="grid grid-cols-3 gap-1.5 bg-white border border-[#E5EAE8] p-1 rounded-2xl shadow-sm">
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
                className={`min-h-[44px] rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1 ${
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
              <button
                type="button"
                onClick={() => setActiveTab("posko")}
                className={`min-h-[44px] rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1 ${
                  activeTab === "posko"
                    ? "bg-[#1F655E] text-white"
                    : "text-[#6B7772] hover:text-[#181D1B]"
                }`}
              >
                <span>Posko</span>
                {shelters.some((s) => s.pending) ? (
                  <span
                    className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full ${
                      activeTab === "posko"
                        ? "bg-white/20 text-white"
                        : "bg-[#FEF2F2] text-[#B91C1C]"
                    }`}
                  >
                    {shelters.filter((s) => s.pending).length}
                  </span>
                ) : (
                  <span
                    className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full ${
                      activeTab === "posko"
                        ? "bg-white/20 text-white"
                        : "bg-[#F4F6F5] text-[#181D1B]"
                    }`}
                  >
                    {shelters.length}
                  </span>
                )}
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
                          Tanggal:{" "}
                          <strong>{parsedPreview.reportDateDisplay || "Tidak terdeteksi"}</strong>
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
                                    <span className="font-bold">B{line.lineNumber}:</span>{" "}
                                    {line.text} ({line.reason})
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
                      onClick={() => void loadReports(false)}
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
                                onClick={() => void handleDeleteReport(r)}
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

            {/* TAB 3: POSKO EVAKUASI */}
            {activeTab === "posko" && (
              <div className="space-y-4">
                {shelterMsg && (
                  <div className="rounded-xl bg-[#EEF6F4] border border-[#CDE3DE] px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1F655E]">{shelterMsg}</span>
                    <button
                      type="button"
                      onClick={() => setShelterMsg("")}
                      className="text-xs font-bold text-[#1F655E] underline shrink-0"
                    >
                      Tutup
                    </button>
                  </div>
                )}

                {/* Usulan Warga (Pending) */}
                {(() => {
                  const pendingShelters = shelters.filter((s) => s.pending);
                  if (pendingShelters.length === 0) return null;
                  return (
                    <section className="bg-[#FFFBEB] rounded-2xl border border-[#FDE68A] p-4 shadow-sm space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-xs font-bold uppercase tracking-wider text-[#92400E]">
                          Usulan Warga (Pending · {pendingShelters.length})
                        </h2>
                      </div>
                      <div className="space-y-2.5">
                        {pendingShelters.map((s) => {
                          const isPreviewOpen = previewPendingId === s.id;
                          return (
                            <div
                              key={s.id}
                              className="rounded-xl bg-white border border-[#FDE68A] p-3 space-y-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-[#181D1B] break-words">
                                    {s.name}
                                  </p>
                                  <p className="text-[11px] text-[#5F6B66] mt-0.5 break-words">
                                    {s.category} · {s.address}
                                  </p>
                                </div>
                                <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">
                                  Pending
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#4B5853]">
                                <span className="font-semibold text-[#1F655E]">
                                  {formatDistanceFromP2c(s.lat, s.lng)}
                                </span>
                                <span>· Kapasitas: {s.capacity} org</span>
                                {s.picPhone && <span>· PIC: {s.picPhone}</span>}
                              </div>
                              {s.facilities.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {s.facilities.map((fac) => (
                                    <span
                                      key={fac}
                                      className="text-[10px] px-2 py-0.5 rounded-md bg-[#F4F6F5] border border-[#E5EAE8] text-[#4B5853]"
                                    >
                                      {fac}
                                    </span>
                                  ))}
                                </div>
                              )}
                              <div className="flex items-center gap-1.5 pt-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewPendingId(isPreviewOpen ? null : s.id)
                                  }
                                  className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[#E5EAE8] bg-[#F4F6F5] text-[11px] font-bold text-[#181D1B]"
                                >
                                  {isPreviewOpen ? "Tutup Peta" : "Cek Titik di Peta"}
                                </button>
                                <button
                                  type="button"
                                  disabled={shelterBusyId === s.id}
                                  onClick={() => void handleApproveShelter(s)}
                                  className="flex-1 min-h-[36px] rounded-lg bg-[#168055] hover:bg-[#126845] text-white text-[11px] font-bold disabled:opacity-50"
                                >
                                  Setujui
                                </button>
                                <button
                                  type="button"
                                  disabled={shelterBusyId === s.id}
                                  onClick={() => void handleRejectShelter(s)}
                                  className="min-h-[36px] px-3 py-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[11px] font-bold text-[#B91C1C] disabled:opacity-50"
                                >
                                  Tolak
                                </button>
                              </div>
                              {isPreviewOpen && (
                                <div className="pt-1 space-y-1">
                                  <div className="w-full h-40 rounded-xl overflow-hidden border border-[#E5EAE8] bg-[#F4F6F5]">
                                    <iframe
                                      title={`Preview lokasi ${s.name}`}
                                      src={`https://www.openstreetmap.org/export/embed.html?bbox=${s.lng - 0.008},${s.lat - 0.006},${s.lng + 0.008},${s.lat + 0.006}&layer=mapnik&marker=${s.lat},${s.lng}`}
                                      className="w-full h-full border-0"
                                    />
                                  </div>
                                  <p className="text-[10px] text-[#6B7772] tabular-nums">
                                    Koordinat: {s.lat.toFixed(5)}, {s.lng.toFixed(5)}
                                  </p>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                })()}

                {/* Posko Terdaftar */}
                <section className="bg-white rounded-2xl border border-[#E5EAE8] p-4 shadow-sm space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-[#181D1B]">Posko Terdaftar</h2>
                      <p className="text-[11px] text-[#6B7772]">
                        {shelters.filter((s) => !s.pending).length} posko terverifikasi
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
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#1F655E] hover:bg-[#18524C] text-white text-xs font-bold transition-colors shrink-0"
                    >
                      + Tambah Posko
                    </button>
                  </div>

                  {shelters.filter((s) => !s.pending).length === 0 ? (
                    <p className="text-xs text-[#6B7772] py-6 text-center">
                      Belum ada posko terdaftar.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {shelters
                        .filter((s) => !s.pending)
                        .map((s) => (
                          <div
                            key={s.id}
                            className="rounded-xl border border-[#E5EAE8] bg-[#F4F6F5]/60 p-3 space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <h3 className="text-xs font-bold text-[#181D1B] break-words">
                                  {s.name}
                                </h3>
                                <p className="text-[11px] text-[#5F6B66] mt-0.5 break-words">
                                  {s.category} · {s.address}
                                </p>
                              </div>
                              <span className="shrink-0 text-[10px] font-semibold text-[#1F655E]">
                                {formatDistanceFromP2c(s.lat, s.lng)}
                              </span>
                            </div>

                            <div className="text-[10px] text-[#4B5853]">
                              Kapasitas: {s.capacity} org
                              {s.picPhone ? ` · PIC: ${s.picPhone}` : ""}
                            </div>

                            {/* 1-Tap Status Toggle */}
                            <div className="grid grid-cols-4 gap-1 bg-white p-1 rounded-xl border border-[#E5EAE8]">
                              {(["Aktif", "Siaga", "Penuh", "Nonaktif"] as const).map((st) => {
                                const isActive = s.status === st;
                                const activeColor =
                                  st === "Aktif"
                                    ? "bg-[#168055] text-white"
                                    : st === "Siaga"
                                      ? "bg-[#D97706] text-white"
                                      : st === "Penuh"
                                        ? "bg-[#B91C1C] text-white"
                                        : "bg-[#6B7772] text-white";
                                return (
                                  <button
                                    key={st}
                                    type="button"
                                    disabled={shelterBusyId === s.id}
                                    onClick={() => void handleStatusChangeShelter(s, st)}
                                    className={`min-h-[32px] rounded-lg text-[10px] font-bold transition-colors disabled:opacity-50 ${
                                      isActive
                                        ? activeColor
                                        : "text-[#5F6B66] hover:bg-[#F4F6F5]"
                                    }`}
                                  >
                                    {st}
                                  </button>
                                );
                              })}
                            </div>

                            <div className="flex items-center justify-end gap-2">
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
                                className="min-h-[36px] px-3 py-1 rounded-xl border border-[#E5EAE8] bg-white hover:border-[#1F655E] text-[11px] font-bold text-[#181D1B] disabled:opacity-50"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={shelterBusyId === s.id}
                                onClick={() => void handleDeleteShelter(s)}
                                className="min-h-[36px] px-3 py-1 rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[11px] font-bold text-[#B91C1C] disabled:opacity-50"
                              >
                                Hapus
                              </button>
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                </section>
              </div>
            )}
          </main>
        </>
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
    </div>
  );
}
