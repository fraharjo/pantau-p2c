"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type L from "leaflet";
import {
  FACILITY_OPTIONS,
  P2C_CENTER,
  calcDistanceKm,
  formatDistanceFromP2c,
} from "@/lib/shelters";
import type { EvacuationShelter, ShelterCategory, ShelterStatus } from "@/lib/types";

export type ShelterModalMode = "suggest" | "admin_add" | "admin_edit";

interface ShelterModalProps {
  open: boolean;
  mode: ShelterModalMode;
  initialShelter?: EvacuationShelter | null;
  onClose: () => void;
  onSuccess: (shelter: EvacuationShelter, mode: ShelterModalMode) => void;
}

interface SearchResultItem {
  displayName: string;
  shortName: string;
  lat: number;
  lng: number;
}

const CATEGORIES: ShelterCategory[] = [
  "Posko Pengungsian",
  "Parkir Aman",
  "Dapur Umum",
];
const STATUSES: ShelterStatus[] = ["Aktif", "Siaga", "Penuh", "Nonaktif"];

export default function ShelterModal({
  open,
  mode,
  initialShelter,
  onClose,
  onSuccess,
}: ShelterModalProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [gpsStatus, setGpsStatus] = useState("");

  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);

  const [name, setName] = useState("");
  const [category, setCategory] = useState<ShelterCategory>("Posko Pengungsian");
  const [status, setStatus] = useState<ShelterStatus>("Aktif");
  const [facilities, setFacilities] = useState<string[]>(["Air Bersih"]);
  const [pic, setPic] = useState("");
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState("");

  // Anti-spam states
  const [honeypot, setHoneypot] = useState("");
  const openedAtRef = useRef<number>(Date.now());
  const [cooldownUntil, setCooldownUntil] = useState<number>(0);
  const [cooldownSeconds, setCooldownSeconds] = useState<number>(0);

  const searchAbortRef = useRef<AbortController | null>(null);
  const lastAutoNameRef = useRef<string>("");
  const miniMapContainerRef = useRef<HTMLDivElement | null>(null);
  const miniMapRef = useRef<L.Map | null>(null);
  const miniMarkerRef = useRef<L.Marker | null>(null);

  useEffect(() => {
    if (!open) {
      if (searchAbortRef.current) {
        searchAbortRef.current.abort();
        searchAbortRef.current = null;
      }
      setSearchQuery("");
      setSearchResults([]);
      setHasSearched(false);
      setSearchLoading(false);
      setSearchError("");
      setGpsStatus("");
      setErrMsg("");
      setHoneypot("");
      return;
    }

    openedAtRef.current = Date.now();
    setErrMsg("");
    setSearchError("");
    setGpsStatus("");
    setSearchResults([]);
    setHasSearched(false);
    setSearchLoading(false);
    setHoneypot("");

    if (mode === "admin_edit" && initialShelter) {
      setName(initialShelter.name);
      lastAutoNameRef.current = "";
      setSearchQuery(initialShelter.name.slice(0, 100));
      setCategory(initialShelter.category);
      setStatus(initialShelter.status);
      setFacilities(initialShelter.facilities);
      setPic(initialShelter.pic);
      setLat(initialShelter.lat);
      setLng(initialShelter.lng);
    } else {
      setName("");
      lastAutoNameRef.current = "";
      setSearchQuery("");
      setCategory("Posko Pengungsian");
      setStatus("Aktif");
      setFacilities(["Air Bersih"]);
      setPic("");
      setLat(null);
      setLng(null);
    }
  }, [open, mode, initialShelter]);

  // Cooldown countdown ticker
  useEffect(() => {
    if (cooldownUntil <= Date.now()) {
      setCooldownSeconds(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
      setCooldownSeconds(rem);
    };
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  const applyAutoName = useCallback((resolvedName: string) => {
    const clean = resolvedName.trim().slice(0, 150);
    if (!clean) return;
    setName((prev) => {
      if (!prev.trim() || prev === lastAutoNameRef.current) {
        lastAutoNameRef.current = clean;
        return clean;
      }
      return prev;
    });
  }, []);

  const reverseGeocodeForShelter = useCallback(
    async (nextLat: number, nextLng: number) => {
      try {
        const res = await fetch(
          `/api/geocode/reverse?lat=${nextLat}&lng=${nextLng}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          objectName?: string;
          areaName?: string;
        };
        const candidate = data.objectName?.trim() || data.areaName?.trim() || "";
        if (candidate) {
          applyAutoName(candidate);
        }
      } catch {
        // Ignore transient reverse geocode failure
      }
    },
    [applyAutoName]
  );

  // Always mount & sync Mini-Map (supports direct tap-to-pin even before search/GPS)
  useEffect(() => {
    if (!open) {
      if (miniMapRef.current) {
        miniMapRef.current.remove();
        miniMapRef.current = null;
        miniMarkerRef.current = null;
      }
      return;
    }

    let cancelled = false;
    async function syncMiniMap() {
      const container = miniMapContainerRef.current;
      if (!container) return;
      const leaflet = (await import("leaflet")).default;
      if (cancelled || !miniMapContainerRef.current) return;

      const hasCoords = lat !== null && lng !== null;
      const center: [number, number] = hasCoords
        ? [lat!, lng!]
        : [P2C_CENTER.lat, P2C_CENTER.lng];

      const createShelterIcon = () =>
        leaflet.divIcon({
          className: "custom-shelter-pin",
          html: '<div class="shelter-pin-box" style="background-color:#1F655E;"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></div>',
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        });

      const attachMarker = (map: L.Map, mLat: number, mLng: number) => {
        if (miniMarkerRef.current) {
          miniMarkerRef.current.setLatLng([mLat, mLng]);
          return miniMarkerRef.current;
        }
        const marker = leaflet
          .marker([mLat, mLng], { icon: createShelterIcon(), draggable: true })
          .addTo(map);
        marker.on("dragend", () => {
          const pos = marker.getLatLng();
          const nLat = Number(pos.lat.toFixed(6));
          const nLng = Number(pos.lng.toFixed(6));
          setLat(nLat);
          setLng(nLng);
          setSearchError("");
          setGpsStatus("Titik disesuaikan dari geser pin di peta.");
          void reverseGeocodeForShelter(nLat, nLng);
        });
        miniMarkerRef.current = marker;
        return marker;
      };

      if (!miniMapRef.current) {
        const map = leaflet.map(miniMapContainerRef.current, {
          center,
          zoom: hasCoords ? 16 : 14,
          zoomControl: true,
          attributionControl: false,
        });
        leaflet
          .tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
            maxZoom: 19,
          })
          .addTo(map);

        if (hasCoords) {
          attachMarker(map, lat!, lng!);
        }

        map.on("click", (e: L.LeafletMouseEvent) => {
          const nextLat = Number(e.latlng.lat.toFixed(6));
          const nextLng = Number(e.latlng.lng.toFixed(6));
          attachMarker(map, nextLat, nextLng);
          setLat(nextLat);
          setLng(nextLng);
          setSearchError("");
          setGpsStatus("Titik dipilih dari peta. Geser pin jika perlu.");
          void reverseGeocodeForShelter(nextLat, nextLng);
        });

        miniMapRef.current = map;
        window.setTimeout(() => map.invalidateSize(), 120);
      } else {
        if (hasCoords) {
          miniMapRef.current.setView([lat!, lng!], Math.max(miniMapRef.current.getZoom(), 15));
          attachMarker(miniMapRef.current, lat!, lng!);
        } else {
          if (miniMarkerRef.current) {
            miniMarkerRef.current.remove();
            miniMarkerRef.current = null;
          }
          miniMapRef.current.setView([P2C_CENTER.lat, P2C_CENTER.lng], 14);
        }
      }
    }

    void syncMiniMap();

    return () => {
      cancelled = true;
    };
  }, [open, lat, lng, reverseGeocodeForShelter]);

  if (!open) return null;

  const hasCoords = lat !== null && lng !== null;
  const distKm = hasCoords
    ? calcDistanceKm(P2C_CENTER.lat, P2C_CENTER.lng, lat!, lng!)
    : 0;
  const isOutOfCorridor = hasCoords && distKm > 25;

  async function handleSearch() {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      setHasSearched(false);
      setGpsStatus("");
      setSearchError(
        "Isi nama lokasi pada kolom pencarian terlebih dahulu, atau gunakan GPS."
      );
      return;
    }

    if (searchAbortRef.current) {
      searchAbortRef.current.abort();
    }

    const controller = new AbortController();
    searchAbortRef.current = controller;
    const timer = window.setTimeout(() => controller.abort(), 6000);

    setSearchLoading(true);
    setHasSearched(true);
    setSearchError("");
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
      const mapped: SearchResultItem[] = rows.map((r) => ({
        displayName: r.displayName,
        shortName: r.shortName?.trim() || r.displayName.split(",")[0]?.trim() || r.displayName,
        lat: r.lat,
        lng: r.lng,
      }));
      setSearchResults(mapped);
      if (mapped.length === 0) {
        setSearchError(
          "Lokasi tidak ditemukan. Coba kata kunci lain, gunakan GPS, atau ketuk langsung pada peta."
        );
      } else {
        setGpsStatus(
          `${mapped.length} lokasi ditemukan. Pilih salah satu untuk mengunci titik.`
        );
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError" && searchAbortRef.current !== controller) {
        return;
      }
      setSearchResults([]);
      setSearchError(
        "Pencarian melebihi batas waktu atau gagal. Silakan coba lagi, gunakan GPS, atau ketuk peta."
      );
    } finally {
      window.clearTimeout(timer);
      if (searchAbortRef.current === controller) {
        searchAbortRef.current = null;
        setSearchLoading(false);
      }
    }
  }

  function pickLocation(item: SearchResultItem) {
    setLat(item.lat);
    setLng(item.lng);
    setSearchQuery(item.shortName.slice(0, 100));
    applyAutoName(item.shortName);
    setSearchResults([]);
    setHasSearched(false);
    setSearchError("");
    setGpsStatus("Titik dipilih dari hasil pencarian. Geser pin jika perlu.");
  }

  function handleUseGps() {
    setSearchError("");
    if (!("geolocation" in navigator)) {
      setGpsStatus("GPS tidak tersedia di browser ini.");
      return;
    }
    setGpsStatus("Mengambil lokasi GPS...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        setLat(nextLat);
        setLng(nextLng);
        setGpsStatus("Lokasi GPS berhasil dikunci. Geser pin jika perlu.");
        void reverseGeocodeForShelter(nextLat, nextLng);
      },
      () => {
        setGpsStatus("Izin GPS ditolak. Cari lokasi atau ketuk peta di bawah.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (cooldownSeconds > 0 && mode === "suggest") {
      setErrMsg(`Tunggu ${cooldownSeconds} detik sebelum mengirim usulan lagi.`);
      return;
    }
    if (!hasCoords) {
      setErrMsg("Pilih titik lokasi di peta, pencarian, atau GPS terlebih dahulu.");
      return;
    }
    if (name.trim().length < 3) {
      setErrMsg("Nama posko wajib diisi (minimal 3 karakter).");
      return;
    }

    setBusy(true);
    setErrMsg("");
    try {
      const isEdit = mode === "admin_edit" && initialShelter;
      const res = await fetch("/api/shelters", {
        method: isEdit ? "PATCH" : "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isEdit
            ? {
                id: initialShelter.id,
                name: name.trim(),
                category,
                status,
                lat,
                lng,
                facilities,
                pic: pic.trim(),
              }
            : {
                name: name.trim(),
                category,
                status: mode === "admin_add" ? status : "Aktif",
                lat,
                lng,
                facilities,
                pic: pic.trim(),
                isAdminAdd: mode === "admin_add",
                website: honeypot,
                openedAt: openedAtRef.current,
              }
        ),
      });

      const data = (await res.json().catch(() => ({}))) as {
        shelter?: EvacuationShelter;
        error?: string;
        retryAfterSeconds?: number;
      };
      if (!res.ok || !data.shelter) {
        if (res.status === 429 && typeof data.retryAfterSeconds === "number") {
          setCooldownUntil(Date.now() + data.retryAfterSeconds * 1000);
        }
        throw new Error(data.error || "Gagal menyimpan posko");
      }

      if (mode === "suggest") {
        setCooldownUntil(Date.now() + 15_000);
      }
      onSuccess(data.shelter, mode);
    } catch (err: unknown) {
      setErrMsg(err instanceof Error ? err.message : "Gagal menyimpan posko");
    } finally {
      setBusy(false);
    }
  }

  const title =
    mode === "admin_edit"
      ? "Edit Posko Evakuasi"
      : mode === "admin_add"
        ? "Tambah Posko Evakuasi"
        : "Usulkan Posko Evakuasi";
  const subtitle =
    mode === "suggest"
      ? "Usulan akan diverifikasi admin sebelum tampil di peta."
      : "Perubahan langsung tersinkronisasi ke peta warga.";
  const submitLabel =
    mode === "admin_edit"
      ? "Simpan Perubahan Posko"
      : mode === "admin_add"
        ? "Simpan Posko ke Peta"
        : "Kirim Usulan Posko";

  return (
    <div className="fixed inset-0 z-[1100] flex items-end lg:items-center justify-center bg-black/50 backdrop-blur-[2px] lg:p-4">
      <div className="w-full max-w-md lg:max-w-lg max-h-[92dvh] lg:max-h-[88vh] flex flex-col rounded-t-3xl lg:rounded-2xl bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 pt-3 lg:pt-4 pb-3.5 border-b border-gray-200 shrink-0">
          <div className="w-10 h-1 rounded-full bg-gray-300 mx-auto mb-3 lg:hidden" />
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[17px] font-extrabold text-[#181D1B] leading-tight">
                {title}
              </h2>
              <p className="text-[12px] text-[#5F6B66] mt-0.5">{subtitle}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup modal"
              className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-600 text-sm font-bold shrink-0"
            >
              ✕
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
          {/* Honeypot field (anti-bot) */}
          <input
            type="text"
            name="website"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="hidden"
          />

          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-[#F8FAF9]">
            {/* BLOK A: PENENTUAN TITIK AKURAT */}
            <div className="rounded-2xl bg-white border border-gray-200 p-3.5 space-y-3">
              <div className="space-y-2">
                <label className="block text-[13px] font-bold text-[#181D1B]">
                  1. Tentukan Titik Lokasi Posko <span className="text-[#C81E1E]">*</span>
                </label>

                <div className="flex gap-2">
                  <div className="relative flex-1 min-w-0">
                    <input
                      type="text"
                      autoComplete="off"
                      maxLength={100}
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value.slice(0, 100));
                        if (searchError) setSearchError("");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleSearch();
                        }
                      }}
                      placeholder="Ketik masjid, kelurahan, perumahan..."
                      className="w-full min-h-[44px] rounded-xl border border-gray-300 bg-[#FAFAFA] pl-3.5 pr-10 text-[13px] text-[#181D1B] focus:outline-none focus:border-brand-primary/40 focus:bg-white"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery("");
                          setSearchResults([]);
                          setHasSearched(false);
                          setSearchError("");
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
                    type="button"
                    disabled={searchLoading}
                    onClick={() => void handleSearch()}
                    className="min-h-[44px] px-4 rounded-xl rounded-full bg-brand-primary hover:bg-brand-dark text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] cursor-pointer text-xs font-bold shrink-0 disabled:opacity-50 transition-colors"
                  >
                    {searchLoading ? "..." : "Cari"}
                  </button>
                </div>

                {searchError && (
                  <p className="text-[11.5px] font-semibold text-[#C81E1E] bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-3 py-2">
                    {searchError}
                  </p>
                )}

                {hasSearched && searchResults.length > 0 && (
                  <div className="rounded-xl border border-[#CDE3DE] bg-[#F8FAF9] divide-y divide-[#E5EAE8] max-h-52 overflow-y-auto shadow-sm">
                    {searchResults.map((item, idx) => {
                      const isPicked =
                        lat !== null &&
                        lng !== null &&
                        Math.abs(lat - item.lat) < 0.0001 &&
                        Math.abs(lng - item.lng) < 0.0001;
                      return (
                        <button
                          key={`${item.lat}-${item.lng}-${idx}`}
                          type="button"
                          onClick={() => pickLocation(item)}
                          className={`w-full text-left px-3 py-2.5 transition-colors space-y-1 ${
                            isPicked ? "bg-[#EEF6F4]" : "hover:bg-white"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-bold text-[#181D1B] break-words">
                              {item.shortName}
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
              </div>

              <button
                type="button"
                onClick={handleUseGps}
                className="w-full min-h-[42px] rounded-xl bg-[#ECFDF5] hover:bg-[#D1FAE5] active:scale-[0.99] transition border border-[#A7F3D0] py-2.5 px-3 text-[12.5px] font-bold text-[#168055]"
              >
                Pakai Lokasi GPS Saya (Otomatis)
              </button>

              {gpsStatus && <p className="text-[11px] text-[#171A21] font-medium">{gpsStatus}</p>}

              <div className="space-y-2 pt-1">
                <div className="rounded-xl overflow-hidden border border-[#CDE3DE] relative isolate z-0 bg-[#E8ECEA]">
                  <div ref={miniMapContainerRef} className="w-full h-[185px]" />
                  {!hasCoords && (
                    <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 z-[400] whitespace-nowrap rounded-full bg-white/95 border border-[#CDE3DE] px-3 py-1 text-[11px] font-semibold text-[#171A21] shadow-sm">
                      Ketuk peta untuk pasang pin lokasi
                    </div>
                  )}
                </div>

                {hasCoords ? (
                  <div className="rounded-xl bg-[#F4F6F5] border border-gray-200 px-3 py-2 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-[#168055]">
                        <span className="w-2 h-2 rounded-full bg-[#168055]" />
                        Titik terkunci
                      </span>
                      <span className="text-[11px] font-bold text-[#171A21]">
                        {formatDistanceFromP2c(lat!, lng!)}
                      </span>
                    </div>
                    <p className="font-mono text-[11px] text-[#4A5651]">
                      {lat!.toFixed(5)}, {lng!.toFixed(5)}
                    </p>
                    <p className="text-[10.5px] text-[#5F6B66]">
                      Geser pin atau ketuk peta untuk menyempurnakan posisi.
                    </p>
                  </div>
                ) : (
                  <p className="text-[11px] text-[#5F6B66]">
                    Belum ada titik dipilih. Ketuk langsung pada peta di atas, cari lokasi, atau pakai GPS.
                  </p>
                )}

                {hasCoords && isOutOfCorridor && (
                  <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 space-y-2">
                    <p className="text-[11.5px] font-bold text-[#C81E1E] leading-snug">
                      ⚠️ Titik berada di luar koridor P2C (&gt;25 km). Pastikan lokasi tidak
                      keliru.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setLat(P2C_CENTER.lat);
                        setLng(P2C_CENTER.lng);
                      }}
                      className="rounded-lg bg-white border border-[#FCA5A5] hover:bg-[#FEE2E2] px-2.5 py-1 text-[11px] font-bold text-[#C81E1E]"
                    >
                      Kembalikan ke Area P2C
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* BLOK B: DETAIL POSKO */}
            <div className="rounded-2xl bg-white border border-gray-200 p-3.5 space-y-3.5">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[13px] font-bold text-[#181D1B]">
                    2. Nama Posko / Tempat (bisa diedit)
                  </label>
                  <span className="text-[11px] text-[#6B7772] tabular-nums shrink-0">
                    {name.length}/150
                  </span>
                </div>
                <input
                  type="text"
                  maxLength={150}
                  value={name}
                  onChange={(e) => setName(e.target.value.slice(0, 150))}
                  placeholder="Contoh: Posko Masjid Al-Muhajirin VNI"
                  className="w-full min-h-[44px] rounded-xl border border-gray-300 px-3.5 text-[13px] text-[#181D1B] focus:outline-none focus:border-brand-primary/40"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[13px] font-bold text-[#181D1B]">
                  Kategori Titik
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`min-h-[40px] rounded-xl border py-2 px-1.5 text-[11px] text-center transition ${
                        category === cat
                          ? "bg-brand-primary text-white border-brand-primary shadow-sm font-bold"
                          : "bg-[#F8FAF9] text-[#181D1B] border-gray-200 font-semibold"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {mode !== "suggest" && (
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-bold text-[#181D1B]">
                    Status Posko (Admin)
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {STATUSES.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatus(st)}
                        className={`min-h-[38px] rounded-xl border py-2 text-[11px] text-center transition ${
                          status === st
                            ? "bg-brand-primary text-white border-brand-primary shadow-sm font-bold"
                            : "bg-[#F8FAF9] text-[#181D1B] border-gray-200 font-semibold"
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-[13px] font-bold text-[#181D1B]">
                  Fasilitas Tersedia
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {FACILITY_OPTIONS.map((fac) => {
                    const active = facilities.includes(fac);
                    return (
                      <button
                        key={fac}
                        type="button"
                        onClick={() =>
                          setFacilities((prev) =>
                            prev.includes(fac)
                              ? prev.filter((x) => x !== fac)
                              : [...prev, fac]
                          )
                        }
                        className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                          active
                            ? "bg-brand-primary text-white border-brand-primary shadow-sm"
                            : "bg-[#F8FAF9] text-[#5F6B66] border-gray-200"
                        }`}
                      >
                        {fac}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[13px] font-bold text-[#181D1B]">
                    Nomor WA Penanggung Jawab (PIC)
                  </label>
                  <span className="text-[11px] text-[#6B7772] tabular-nums shrink-0">
                    {pic.length}/30
                  </span>
                </div>
                <input
                  type="tel"
                  maxLength={30}
                  value={pic}
                  onChange={(e) => setPic(e.target.value.slice(0, 30))}
                  placeholder="Contoh: 0812-3456-7890"
                  className="w-full min-h-[44px] rounded-xl border border-gray-300 px-3.5 text-[13px] text-[#181D1B] focus:outline-none focus:border-brand-primary/40"
                />
              </div>

              {errMsg && (
                <p className="text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-2.5">
                  {errMsg}
                </p>
              )}
            </div>
          </div>

          <div className="px-4 pt-3 pb-6 bg-white border-t border-gray-200 space-y-2 shrink-0">
            {!hasCoords && (
              <p className="text-center text-[11.5px] font-semibold text-[#E56B00]">
                Pilih lokasi di peta, pencarian, atau GPS terlebih dahulu
              </p>
            )}
            <button
              type="submit"
              disabled={!hasCoords || busy || (cooldownSeconds > 0 && mode === "suggest")}
              className={`w-full min-h-[44px] rounded-xl py-3 px-4 text-[13.5px] font-bold transition shadow-sm ${
                hasCoords && !busy && !(cooldownSeconds > 0 && mode === "suggest")
                  ? "rounded-full bg-brand-primary hover:bg-brand-dark text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] cursor-pointer"
                  : "bg-gray-300 text-gray-500 cursor-not-allowed"
              }`}
            >
              {busy
                ? "Menyimpan..."
                : cooldownSeconds > 0 && mode === "suggest"
                  ? `Tunggu ${cooldownSeconds} dtk...`
                  : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
