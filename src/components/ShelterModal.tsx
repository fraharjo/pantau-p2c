"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type L from "leaflet";
import {
  CORRIDOR_POIS,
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
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [remoteResults, setRemoteResults] = useState<
    Array<{ name: string; area: string; source?: string; lat: number; lng: number }>
  >([]);
  const [searchLoading, setSearchLoading] = useState(false);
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

  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const miniMapContainerRef = useRef<HTMLDivElement | null>(null);
  const miniMapRef = useRef<L.Map | null>(null);
  const miniMarkerRef = useRef<L.Marker | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrMsg("");
    setGpsStatus("");
    setDropdownOpen(false);
    setRemoteResults([]);
    setSearchLoading(false);
    if (mode === "admin_edit" && initialShelter) {
      setName(initialShelter.name);
      setSearchQuery(initialShelter.name);
      setCategory(initialShelter.category);
      setStatus(initialShelter.status);
      setFacilities(initialShelter.facilities);
      setPic(initialShelter.pic);
      setLat(initialShelter.lat);
      setLng(initialShelter.lng);
    } else {
      setName("");
      setSearchQuery("");
      setCategory("Posko Pengungsian");
      setStatus("Aktif");
      setFacilities(["Air Bersih"]);
      setPic("");
      setLat(null);
      setLng(null);
    }
  }, [open, mode, initialShelter]);

  // Close dropdown when clicking outside search box
  useEffect(() => {
    if (!dropdownOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [dropdownOpen]);

  // Debounced multi-provider search via /api/geocode (ArcGIS + Photon + OSM)
  useEffect(() => {
    const q = searchQuery.trim();
    if (!open || q.length < 3) {
      setRemoteResults([]);
      setSearchLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearchLoading(true);
      try {
        const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          results?: Array<{
            displayName: string;
            shortName?: string;
            source?: string;
            lat: number;
            lng: number;
          }>;
        };
        const rows = Array.isArray(data.results) ? data.results : [];
        setRemoteResults(
          rows.map((r) => {
            const parts = r.displayName.split(",");
            const fallbackName = parts[0]?.trim() || r.displayName;
            const areaParts = parts.slice(1, 4).join(", ").trim();
            return {
              name: r.shortName?.trim() || fallbackName,
              area: areaParts || r.displayName,
              source: r.source,
              lat: r.lat,
              lng: r.lng,
            };
          })
        );
      } catch {
        // Ignore abort / transient network errors
      } finally {
        if (!controller.signal.aborted) {
          setSearchLoading(false);
        }
      }
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, open]);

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
          setLat(Number(pos.lat.toFixed(6)));
          setLng(Number(pos.lng.toFixed(6)));
          setGpsStatus("Titik disesuaikan dari geser pin di peta.");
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
          setDropdownOpen(false);
          setGpsStatus("Titik dipilih dari peta. Geser pin jika perlu.");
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
  }, [open, lat, lng]);

  const suggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const localMatches = CORRIDOR_POIS.filter((p) => {
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.area.toLowerCase().includes(q);
    }).slice(0, 6);

    const combined: Array<{
      name: string;
      area: string;
      source?: string;
      lat: number;
      lng: number;
    }> = [...localMatches];
    for (const remote of remoteResults) {
      if (!combined.some((c) => c.name.toLowerCase() === remote.name.toLowerCase())) {
        combined.push(remote);
      }
    }
    return combined.slice(0, 7);
  }, [searchQuery, remoteResults]);

  if (!open) return null;

  const hasCoords = lat !== null && lng !== null;
  const distKm = hasCoords
    ? calcDistanceKm(P2C_CENTER.lat, P2C_CENTER.lng, lat!, lng!)
    : 0;
  const isOutOfCorridor = hasCoords && distKm > 25;

  function pickLocation(item: { name: string; area: string; lat: number; lng: number }) {
    setLat(item.lat);
    setLng(item.lng);
    setSearchQuery(item.name);
    if (!name.trim()) setName(item.name);
    setDropdownOpen(false);
    setGpsStatus("Titik dipilih dari daftar lokasi.");
  }

  function handleUseGps() {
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
      },
      () => {
        setGpsStatus("Izin GPS ditolak. Cari lokasi dari daftar di atas.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!hasCoords) {
      setErrMsg("Pilih lokasi dari dropdown atau GPS terlebih dahulu.");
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
              }
        ),
      });
      const data = (await res.json()) as { shelter?: EvacuationShelter; error?: string };
      if (!res.ok || !data.shelter) {
        throw new Error(data.error || "Gagal menyimpan data posko.");
      }
      onSuccess(data.shelter, mode);
      onClose();
    } catch (err: unknown) {
      setErrMsg(err instanceof Error ? err.message : "Gagal menyimpan data posko.");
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
    <div
      className="fixed inset-0 z-[1100] flex items-end lg:items-center justify-center bg-black/50 backdrop-blur-[2px] lg:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md lg:max-w-lg max-h-[92dvh] lg:max-h-[88vh] flex flex-col rounded-t-3xl lg:rounded-2xl bg-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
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
              className="text-[13px] font-semibold text-[#5F6B66] underline underline-offset-2 hover:text-[#181D1B] shrink-0 pt-0.5"
            >
              Batal
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-[#F8FAF9]">
            {/* BLOK A: 3-LAPIS PENENTUAN TITIK AKURAT */}
            <div className="rounded-2xl bg-white border border-gray-200 p-3.5 space-y-3">
              <div ref={searchBoxRef} className="space-y-1.5 relative">
                <label className="block text-[13px] font-bold text-[#181D1B]">
                  1. Tentukan Titik Lokasi Posko <span className="text-[#C81E1E]">*</span>
                </label>

                <div className="relative">
                  <input
                    type="text"
                    autoComplete="off"
                    value={searchQuery}
                    onFocus={() => setDropdownOpen(true)}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setDropdownOpen(true);
                    }}
                    placeholder="Ketik masjid, kelurahan, perumahan..."
                    className="w-full min-h-[44px] rounded-xl border border-gray-300 bg-[#FAFAFA] pl-3.5 pr-9 text-[13px] text-[#181D1B] focus:outline-none focus:border-[#1F655E] focus:bg-white"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setDropdownOpen(true);
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-gray-200 text-gray-600 text-xs font-bold flex items-center justify-center"
                    >
                      ×
                    </button>
                  )}
                </div>

                {dropdownOpen && (suggestions.length > 0 || searchLoading || searchQuery.trim().length >= 3) && (
                  <div className="absolute left-0 right-0 top-[74px] z-[500] rounded-xl bg-white border border-gray-200 shadow-xl max-h-56 overflow-y-auto divide-y divide-gray-100">
                    {searchLoading && (
                      <div className="px-3 py-2 text-[11.5px] font-medium text-[#1F655E] bg-[#F8FAF9]">
                        Mencari lokasi...
                      </div>
                    )}
                    {suggestions.map((item, idx) => (
                      <button
                        key={`${item.name}-${item.lat}-${idx}`}
                        type="button"
                        onClick={() => pickLocation(item)}
                        className="w-full text-left px-3 py-2.5 hover:bg-[#F4F6F5] transition"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[12.5px] font-bold text-[#181D1B] leading-tight">
                            {item.name}
                          </p>
                          {item.source && (
                            <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#F1F5F3] text-[#1F655E]">
                              {item.source}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#5F6B66] mt-0.5 truncate">
                          {item.area}
                        </p>
                      </button>
                    ))}
                    {!searchLoading && suggestions.length === 0 && searchQuery.trim().length >= 3 && (
                      <div className="px-3 py-3 text-[11.5px] text-[#5F6B66]">
                        Lokasi tidak ditemukan. Ketuk peta di bawah atau gunakan GPS untuk pasang pin langsung.
                      </div>
                    )}
                  </div>
                )}

                {!searchQuery && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[10.5px] font-semibold text-[#5F6B66]">
                      Coba cepat:
                    </span>
                    {[
                      "Masjid Al-Muhajirin VNI",
                      "Kantor Kel. Jatiasih",
                      "Lapangan PGP (Pondok Gede Permai)",
                    ].map((poiName) => {
                      const poi = CORRIDOR_POIS.find((p) => p.name === poiName);
                      if (!poi) return null;
                      return (
                        <button
                          key={poiName}
                          type="button"
                          onClick={() => pickLocation(poi)}
                          className="rounded-full bg-[#F1F5F3] hover:bg-[#E2ECE8] border border-gray-200 px-2.5 py-0.5 text-[11px] font-semibold text-[#1F655E] transition"
                        >
                          {poiName.replace(" (Pondok Gede Permai)", "")}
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

              {gpsStatus && <p className="text-[11px] text-[#1F655E]">{gpsStatus}</p>}

              <div className="space-y-2 pt-1">
                <div className="rounded-xl overflow-hidden border border-[#CDE3DE] relative isolate z-0 bg-[#E8ECEA]">
                  <div ref={miniMapContainerRef} className="w-full h-[185px]" />
                  {!hasCoords && (
                    <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 z-[400] whitespace-nowrap rounded-full bg-white/95 border border-[#CDE3DE] px-3 py-1 text-[11px] font-semibold text-[#1F655E] shadow-sm">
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
                      <span className="text-[11px] font-bold text-[#1F655E]">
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
                    Belum ada titik dipilih. Ketuk langsung pada peta di atas, cari nama lokasi, atau pakai GPS.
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
                <label className="block text-[13px] font-bold text-[#181D1B]">
                  2. Nama Posko / Tempat (bisa diedit)
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Posko Masjid Al-Muhajirin VNI"
                  className="w-full min-h-[44px] rounded-xl border border-gray-300 px-3.5 text-[13px] text-[#181D1B] focus:outline-none focus:border-[#1F655E]"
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
                          ? "bg-[#1F655E] text-white border-[#1F655E] font-bold"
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
                            ? "bg-[#1F655E] text-white border-[#1F655E] font-bold"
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
                            ? "bg-[#1F655E] text-white border-[#1F655E]"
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
                <label className="block text-[13px] font-bold text-[#181D1B]">
                  Nomor WA Penanggung Jawab (PIC)
                </label>
                <input
                  type="tel"
                  value={pic}
                  onChange={(e) => setPic(e.target.value)}
                  placeholder="Contoh: 0812-3456-7890 (untuk konfirmasi)"
                  className="w-full min-h-[44px] rounded-xl border border-gray-300 px-3.5 text-[13px] text-[#181D1B] focus:outline-none focus:border-[#1F655E]"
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
                Pilih lokasi dari dropdown atau GPS terlebih dahulu
              </p>
            )}
            <button
              type="submit"
              disabled={!hasCoords || busy}
              className={`w-full min-h-[44px] rounded-xl py-3 px-4 text-[13.5px] font-bold transition shadow-sm ${
                hasCoords && !busy
                  ? "bg-[#1F655E] hover:bg-[#17504A] text-white"
                  : "bg-gray-300 text-gray-500 cursor-not-allowed"
              }`}
            >
              {busy ? "Menyimpan..." : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
