"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FLOOD_DEPTH_META, STATION_META } from "@/lib/flood";
import { parseKp2cWhatsAppReport } from "@/lib/kp2c-parser";
import type { FloodAreaReport, StationId } from "@/lib/types";

const SESSION_KEY = "pantau_p2c_admin_secret";

export default function AdminPage() {
  const [passwordInput, setPasswordInput] = useState("");
  const [adminSecret, setAdminSecret] = useState<string>("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  const [reports, setReports] = useState<FloodAreaReport[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [deleteBusyId, setDeleteBusyId] = useState<string | null>(null);
  const [reportMsg, setReportMsg] = useState("");

  const [pasteText, setPasteText] = useState("");
  const [sendPush, setSendPush] = useState(true);
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [uploadStatus, setUploadStatus] = useState("");
  const [uploadBusy, setUploadBusy] = useState(false);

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
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          sessionStorage.removeItem(SESSION_KEY);
          if (!silent) setAuthError(data.error || "Password admin salah.");
          return false;
        }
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
    const saved = sessionStorage.getItem(SESSION_KEY);
    if (saved) {
      void verifyAndLogin(saved, true);
    }
  }, [verifyAndLogin]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    const secret = passwordInput.trim();
    if (!secret) return;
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

  async function handlePasteSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pasteText.trim()) return;
    if (!parsedPreview || parsedPreview.readings.length === 0) {
      setUploadStatus("Tidak ditemukan baris 'Jam HH.MM tma N' yang valid pada teks.");
      return;
    }

    setUploadBusy(true);
    setUploadStatus("Menyimpan laporan KP2C...");
    try {
      const res = await fetch("/api/admin/kp2c", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminSecret}`,
        },
        // Kirim teks asli apa adanya tanpa mengubah isi/spasi
        body: JSON.stringify({ rawText: pasteText, sendPush }),
      });
      const data = (await res.json()) as {
        status?: string;
        reason?: string;
        message?: string;
        error?: string;
        parsed?: { readingCount?: number; unparsedCount?: number };
        alert?: { shouldNotify?: boolean };
        push?: { sent?: number };
      };
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan laporan KP2C.");

      if (data.status === "skipped" && data.reason === "duplicate") {
        setUploadStatus(
          "Laporan ini sudah pernah disimpan — tidak dibuat data ganda."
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
        `Berhasil disimpan! (${data.parsed?.readingCount ?? parsedPreview.readings.length} pembacaan)${alertInfo}${warnInfo}`
      );
      setPasteText("");
    } catch (err: unknown) {
      setUploadStatus(err instanceof Error ? err.message : "Gagal menyimpan laporan KP2C.");
    } finally {
      setUploadBusy(false);
    }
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

      const extracted = parts.join("\n\n").trim();
      if (!extracted) {
        throw new Error("Teks tidak terbaca dari gambar. Pastikan screenshot jelas.");
      }

      // Masukkan ke textarea agar admin cek pratinjau dulu sebelum menekan Simpan
      setPasteText(extracted);
      setUploadFiles([]);
      setUploadStatus(
        `OCR selesai (${uploadFiles.length} foto). Periksa pratinjau di atas lalu klik Simpan Laporan KP2C.`
      );
    } catch (err: unknown) {
      setUploadStatus(err instanceof Error ? err.message : "Gagal membaca gambar.");
    } finally {
      setUploadBusy(false);
    }
  }

  function formatTimestamp(iso: string): string {
    const ts = Date.parse(iso);
    if (Number.isNaN(ts)) return iso;
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ts));
  }

  return (
    <main className="min-h-screen bg-[#f6f7f4] text-[#16201d] px-4 py-8">
      <div className="max-w-3xl mx-auto space-y-5">
        <header className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-[#0f1f1c]">Admin · Pantau P2C</h1>
            <p className="text-xs text-[#556560] mt-0.5">
              Kelola laporan banjir warga &amp; input manual laporan KP2C.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="text-xs px-3 py-1.5 rounded-lg border border-[#cbd5cf] bg-white text-[#16201d] font-medium hover:border-[#0d6e6e]"
            >
              ← Dashboard
            </Link>
            {adminSecret && (
              <button
                type="button"
                onClick={handleLogout}
                className="text-xs px-3 py-1.5 rounded-lg border border-[#e5c7c7] bg-white text-[#b91c1c] font-medium hover:bg-[#fef2f2] cursor-pointer"
              >
                Keluar
              </button>
            )}
          </div>
        </header>

        {!adminSecret ? (
          <section className="rounded-xl border border-[#dde3de] bg-white p-6 shadow-[0_1px_2px_rgba(15,31,28,0.04)]">
            <h2 className="text-sm font-bold text-[#0f1f1c]">Login Admin</h2>
            <p className="text-xs text-[#556560] mt-1">
              Masukkan <code>ADMIN_PASSWORD</code> (atau <code>CRON_SECRET</code> jika
              <code>ADMIN_PASSWORD</code> belum diset di Vercel).
            </p>
            <form onSubmit={handleLogin} className="mt-4 flex flex-col sm:flex-row gap-2.5">
              <input
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Password admin"
                className="flex-1 rounded-lg border border-[#cbd5cf] bg-[#f8faf8] px-3 py-2 text-sm text-[#16201d]"
                autoFocus
              />
              <button
                type="submit"
                disabled={authBusy || !passwordInput.trim()}
                className="px-4 py-2 rounded-lg bg-[#0d6e6e] hover:bg-[#095555] text-white text-sm font-semibold disabled:opacity-40 cursor-pointer"
              >
                {authBusy ? "Memeriksa..." : "Masuk"}
              </button>
            </form>
            {authError && (
              <p className="mt-3 text-xs text-[#b91c1c] font-medium">{authError}</p>
            )}
          </section>
        ) : (
          <>
            {/* KELOLA LAPORAN BANJIR */}
            <section className="rounded-xl border border-[#dde3de] bg-white p-5 space-y-3 shadow-[0_1px_2px_rgba(15,31,28,0.04)]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#0f1f1c]">
                    Kelola Laporan Banjir Warga ({reports.length})
                  </h2>
                  <p className="text-xs text-[#556560]">
                    Hapus laporan yang sudah surut, duplikat, atau tidak valid.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadReports()}
                  className="text-xs px-3 py-1.5 rounded-lg border border-[#cbd5cf] bg-[#f8faf8] text-[#16201d] hover:border-[#0d6e6e] cursor-pointer"
                >
                  {reportsLoading ? "Memuat..." : "Muat Ulang"}
                </button>
              </div>

              {reportMsg && (
                <p className="text-xs rounded-lg bg-[#f3f6f4] border border-[#dde3de] px-3 py-2 text-[#16201d] font-medium">
                  {reportMsg}
                </p>
              )}

              {reports.length === 0 ? (
                <p className="text-xs text-[#556560] py-4 text-center border border-dashed border-[#dde3de] rounded-lg">
                  {reportsLoading ? "Memuat daftar laporan..." : "Belum ada laporan banjir warga."}
                </p>
              ) : (
                <div className="divide-y divide-[#eef2ee] border border-[#eef2ee] rounded-lg">
                  {reports.map((rep) => {
                    const depth = FLOOD_DEPTH_META[rep.depth];
                    return (
                      <div
                        key={rep.id}
                        className="p-3.5 flex flex-wrap items-start justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-[#0f1f1c]">
                              {rep.areaName}
                            </span>
                            <span
                              className="text-[11px] px-2 py-0.5 rounded-full font-medium text-white"
                              style={{ backgroundColor: depth?.color ?? "#556560" }}
                            >
                              {depth?.label ?? rep.depth}
                            </span>
                          </div>
                          {rep.note && (
                            <p className="text-xs text-[#3b4a45] break-words">{rep.note}</p>
                          )}
                          <p className="text-[11px] text-[#6b7b76]">
                            {formatTimestamp(rep.reportedAt)} WIB · {rep.lat.toFixed(4)},{" "}
                            {rep.lng.toFixed(4)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteReport(rep)}
                          disabled={deleteBusyId === rep.id}
                          className="text-xs px-3 py-1.5 rounded-lg border border-[#e5c7c7] bg-[#fef2f2] text-[#b91c1c] font-semibold hover:bg-[#fee2e2] disabled:opacity-40 cursor-pointer"
                        >
                          {deleteBusyId === rep.id ? "Menghapus..." : "Hapus"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* INPUT MANUAL LAPORAN KP2C */}
            <section className="rounded-xl border border-[#dde3de] bg-white p-5 space-y-4 text-xs shadow-[0_1px_2px_rgba(15,31,28,0.04)]">
              <div>
                <h2 className="text-sm font-bold text-[#0f1f1c]">
                  Input Manual Laporan KP2C
                </h2>
                <p className="text-xs text-[#556560] mt-0.5">
                  Paste teks asli KP2C atau upload 1–3 screenshot sekaligus (Tesseract.js · gratis, tanpa 503).
                </p>
              </div>

              <form onSubmit={handlePasteSubmit} className="space-y-3 pb-4 border-b border-[#eef2ee]">
                <div className="font-semibold text-[#2F6B66]">
                  Paste laporan KP2C dari WhatsApp
                </div>
                <textarea
                  rows={8}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={
                    "Paste teks asli WhatsApp KP2C di sini...\nContoh:\nJumat, 18/12/2026\nLevel Siaga:\nPos Cileungsi: Siaga 4\nPos Cikeas: Normal\nP2C: Siaga 1\nBawah Bendung Bekasi: Siaga 2\n\nHulu Cileungsi\nJam 18 15 tma 500++ (gerimis"
                  }
                  className="w-full rounded-lg border border-[#cbd5cf] bg-[#f8faf8] px-3 py-2 text-xs font-mono text-[#16201d] leading-relaxed"
                />

                {/* LIVE PREVIEW (tidak auto-save, admin cek dulu lalu tekan Simpan) */}
                {parsedPreview && (
                  <div className="rounded-xl border border-[#dde3de] bg-[#f8faf8] p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#e5eae6]">
                      <span className="font-bold text-[#0f1f1c]">
                        Pratinjau Hasil Parsing
                      </span>
                      <span className="text-[11px] font-medium text-[#556560]">
                        Tanggal:{" "}
                        <strong className="text-[#14201C]">
                          {parsedPreview.reportDateKey
                            ? `${parsedPreview.reportDateDisplay ?? parsedPreview.reportDateKey} (${parsedPreview.reportDateKey})`
                            : "Belum terdeteksi"}
                        </strong>
                      </span>
                    </div>

                    {/* Level Siaga tiap pos */}
                    <div className="flex flex-wrap gap-1.5">
                      {(["cileungsi", "cikeas", "p2c", "bekasi"] as StationId[]).map((id) => {
                        const lvl = parsedPreview.stationLevels[id];
                        const badgeClass = !lvl
                          ? "bg-white border-[#dde3de] text-[#64746f]"
                          : lvl.label === "Siaga 1"
                          ? "bg-[#B3201B] border-[#B3201B] text-white"
                          : lvl.label === "Siaga 2"
                          ? "bg-[#E8710A] border-[#E8710A] text-[#14201C]"
                          : lvl.label === "Siaga 3"
                          ? "bg-[#F2C200] border-[#F2C200] text-[#14201C]"
                          : lvl.label === "Siaga 4"
                          ? "bg-[#1D6FB8] border-[#1D6FB8] text-white"
                          : "bg-[#1B7F4B] border-[#1B7F4B] text-white";
                        return (
                          <span
                            key={id}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold ${badgeClass}`}
                          >
                            {STATION_META[id].shortName}: {lvl ? lvl.label : "–"}
                          </span>
                        );
                      })}
                    </div>

                    {/* Tabel hasil pembacaan */}
                    {parsedPreview.readingRows.length > 0 ? (
                      <div className="overflow-x-auto border border-[#dde3de] rounded-lg bg-white">
                        <table className="w-full text-left border-collapse text-[11px]">
                          <thead>
                            <tr className="bg-[#f3f6f4] text-[#556560] border-b border-[#dde3de]">
                              <th className="px-2.5 py-1.5 font-semibold">Pos</th>
                              <th className="px-2.5 py-1.5 font-semibold">Jam</th>
                              <th className="px-2.5 py-1.5 font-semibold">TMA</th>
                              <th className="px-2.5 py-1.5 font-semibold">Cuaca</th>
                              <th className="px-2.5 py-1.5 font-semibold">Catatan</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#eef2ee]">
                            {parsedPreview.readingRows.map((row, idx) => (
                              <tr key={`${row.stationId}-${row.observedTime}-${idx}`}>
                                <td className="px-2.5 py-1.5 font-medium text-[#14201C] whitespace-nowrap">
                                  {STATION_META[row.stationId].shortName}
                                </td>
                                <td className="px-2.5 py-1.5 tabular-nums font-mono">
                                  {row.observedTime}
                                </td>
                                <td className="px-2.5 py-1.5 tabular-nums font-bold">
                                  {row.isPlus ? `${row.tmaCm}+ (di atas ${row.tmaCm})` : `${row.tmaCm} cm`}
                                </td>
                                <td className="px-2.5 py-1.5 text-[#556560]">
                                  {row.weather || "—"}
                                </td>
                                <td className="px-2.5 py-1.5 text-[#9A7B00]">
                                  {row.warnings.length > 0 ? row.warnings.join("; ") : "OK"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#B3201B] font-medium">
                        Belum ada baris &ldquo;Jam HH.MM tma N&rdquo; yang berhasil dibaca.
                      </p>
                    )}

                    {/* Baris yang gagal dibaca — TIDAK dibuang diam-diam */}
                    {parsedPreview.unparsedLines.length > 0 && (
                      <div className="rounded-lg border border-[#B3201B]/40 bg-[#FEF2F2] p-3 space-y-1.5">
                        <div className="font-bold text-[#B3201B]">
                          Baris gagal dibaca ({parsedPreview.unparsedLines.length}) — tetap disimpan di teks asli
                        </div>
                        <ul className="space-y-1 text-[11px]">
                          {parsedPreview.unparsedLines.map((u) => (
                            <li key={`${u.lineNumber}-${u.text}`} className="font-mono text-[#7f1d1d] break-words">
                              <span className="font-bold">Baris {u.lineNumber}:</span>{" "}
                              &ldquo;{u.text}&rdquo;{" "}
                              <span className="font-sans text-[#B3201B]">— {u.reason}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <p className="text-[10px] text-[#64746f] font-mono break-all">
                      ID deduplikasi: {parsedPreview.dedupeKey}
                    </p>
                  </div>
                )}

                <label className="flex items-center gap-2 text-[11px] text-[#3b4a45] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sendPush}
                    onChange={(e) => setSendPush(e.target.checked)}
                    className="accent-[#2F6B66]"
                  />
                  Kirim notifikasi push ke perangkat jika status naik
                </label>

                <button
                  type="submit"
                  disabled={
                    uploadBusy ||
                    !pasteText.trim() ||
                    !parsedPreview ||
                    parsedPreview.readings.length === 0
                  }
                  className="px-4 py-2.5 rounded-lg bg-[#2F6B66] hover:bg-[#245652] text-white font-semibold disabled:opacity-40 cursor-pointer"
                >
                  {uploadBusy ? "Menyimpan..." : "Simpan Laporan KP2C"}
                </button>
              </form>

              <form onSubmit={handleUpload} className="space-y-3">
                <div className="font-semibold text-[#556560]">
                  Atau baca teks dari screenshot (Tesseract.js, masuk ke pratinjau dulu)
                </div>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => setUploadFiles(Array.from(e.target.files ?? []))}
                  className="block w-full text-xs text-[#556560] file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-[#cbd5cf] file:bg-[#f8faf8] file:text-[#16201d] file:font-medium"
                />
                {uploadFiles.length > 0 && (
                  <p className="text-[11px] text-[#556560]">
                    {uploadFiles.length} file dipilih:{" "}
                    {uploadFiles.map((f) => f.name).join(", ")}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={uploadBusy || uploadFiles.length === 0}
                  className="px-3.5 py-2 rounded-lg bg-[#16201d] text-white font-semibold disabled:opacity-40 cursor-pointer"
                >
                  {uploadBusy ? "Memproses..." : "Baca Screenshot ke Pratinjau"}
                </button>
              </form>

              {uploadStatus && (
                <p className="rounded-lg bg-[#f3f6f4] border border-[#dde3de] px-3 py-2 text-[#16201d] font-medium">
                  {uploadStatus}
                </p>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
