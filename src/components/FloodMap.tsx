"use client";

import { useEffect, useRef, useState } from "react";
import { FLOOD_DEPTH_META } from "@/lib/flood";
import { SHELTER_CATEGORY_COLOR } from "@/lib/shelters";
import type { EvacuationShelter, FloodAreaReport } from "@/lib/types";
import type L from "leaflet";

interface FloodMapProps {
  reports: FloodAreaReport[];
  shelters?: EvacuationShelter[];
  showFloodLayer?: boolean;
  showShelterLayer?: boolean;
  focusReport?: { id: string; lat: number; lng: number; seq: number } | null;
  focusShelter?: { id: string; lat: number; lng: number; seq: number } | null;
  fitSheltersSeq?: number;
  mapHeightClass?: string;
  onMapClick?: (lat: number, lng: number) => void;
  onUserLocationChange?: (loc: { lat: number; lng: number } | null) => void;
}

const DEFAULT_CENTER: [number, number] = [-6.3025, 106.9605];
const DEFAULT_ZOOM = 14;

const TILE_URLS = {
  osm: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
  satellite:
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
} as const;

const TILE_ATTRIBUTIONS = {
  osm: "&copy; OpenStreetMap contributors",
  satellite: "&copy; Esri &mdash; Maxar, Earthstar Geographics",
} as const;

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatPopupTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return (
    new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ts)) + " WIB"
  );
}

export default function FloodMap({
  reports,
  shelters = [],
  showFloodLayer = true,
  showShelterLayer = true,
  focusReport,
  focusShelter,
  fitSheltersSeq = 0,
  mapHeightClass = "h-[320px]",
  onMapClick,
  onUserLocationChange,
}: FloodMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const shelterLayerRef = useRef<L.LayerGroup | null>(null);
  const userLocLayerRef = useRef<L.LayerGroup | null>(null);
  const markersByIdRef = useRef<Record<string, L.Marker>>({});
  const shelterMarkersByIdRef = useRef<Record<string, L.Marker>>({});
  const onMapClickRef = useRef(onMapClick);
  const onUserLocRef = useRef(onUserLocationChange);
  const [mapStyle, setMapStyle] = useState<"osm" | "satellite">("osm");
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsToast, setGpsToast] = useState("");

  useEffect(() => {
    onMapClickRef.current = onMapClick;
  }, [onMapClick]);

  useEffect(() => {
    onUserLocRef.current = onUserLocationChange;
  }, [onUserLocationChange]);

  useEffect(() => {
    let cancelled = false;
    let observer: ResizeObserver | null = null;

    async function initMap() {
      const container = containerRef.current;
      if (!container || mapRef.current) return;

      const leaflet = (await import("leaflet")).default;
      if (cancelled || !containerRef.current || mapRef.current) return;

      const map = leaflet.map(containerRef.current, {
        center: DEFAULT_CENTER,
        zoom: DEFAULT_ZOOM,
        zoomControl: true,
        attributionControl: true,
      });

      const tileLayer = leaflet
        .tileLayer(TILE_URLS.osm, {
          attribution: TILE_ATTRIBUTIONS.osm,
          maxZoom: 19,
        })
        .addTo(map);
      tileLayerRef.current = tileLayer;

      const markersLayer = leaflet.layerGroup().addTo(map);
      const shelterLayer = leaflet.layerGroup().addTo(map);
      const userLocLayer = leaflet.layerGroup().addTo(map);

      map.on("click", (e: L.LeafletMouseEvent) => {
        if (!onMapClickRef.current) return;
        const lat = Number(e.latlng.lat.toFixed(6));
        const lng = Number(e.latlng.lng.toFixed(6));
        onMapClickRef.current(lat, lng);
      });

      mapRef.current = map;
      markersLayerRef.current = markersLayer;
      shelterLayerRef.current = shelterLayer;
      userLocLayerRef.current = userLocLayer;

      if (typeof ResizeObserver !== "undefined" && containerRef.current) {
        observer = new ResizeObserver(() => {
          map.invalidateSize();
        });
        observer.observe(containerRef.current);
      }

      syncFloodMarkers(
        leaflet,
        markersLayer,
        markersByIdRef.current,
        showFloodLayer ? reports : []
      );
      syncShelterMarkers(
        leaflet,
        shelterLayer,
        shelterMarkersByIdRef.current,
        showShelterLayer ? shelters : []
      );
      setTimeout(() => {
        map.invalidateSize();
      }, 150);
    }

    initMap();

    return () => {
      cancelled = true;
      if (observer) {
        observer.disconnect();
      }
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      tileLayerRef.current = null;
      markersLayerRef.current = null;
      shelterLayerRef.current = null;
      userLocLayerRef.current = null;
      markersByIdRef.current = {};
      shelterMarkersByIdRef.current = {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function syncTileStyle() {
      const map = mapRef.current;
      if (!map) return;
      const leaflet = (await import("leaflet")).default;
      if (cancelled || !mapRef.current) return;
      if (tileLayerRef.current) {
        tileLayerRef.current.remove();
      }
      tileLayerRef.current = leaflet
        .tileLayer(TILE_URLS[mapStyle], {
          attribution: TILE_ATTRIBUTIONS[mapStyle],
          maxZoom: 19,
        })
        .addTo(map);
    }
    void syncTileStyle();
    return () => {
      cancelled = true;
    };
  }, [mapStyle]);

  useEffect(() => {
    let cancelled = false;
    async function runSync() {
      if (!markersLayerRef.current) return;
      const leaflet = (await import("leaflet")).default;
      if (cancelled || !markersLayerRef.current) return;
      syncFloodMarkers(
        leaflet,
        markersLayerRef.current,
        markersByIdRef.current,
        showFloodLayer ? reports : []
      );
    }
    runSync();
    return () => {
      cancelled = true;
    };
  }, [reports, showFloodLayer]);

  useEffect(() => {
    let cancelled = false;
    async function runSync() {
      if (!shelterLayerRef.current) return;
      const leaflet = (await import("leaflet")).default;
      if (cancelled || !shelterLayerRef.current) return;
      syncShelterMarkers(
        leaflet,
        shelterLayerRef.current,
        shelterMarkersByIdRef.current,
        showShelterLayer ? shelters : []
      );
    }
    runSync();
    return () => {
      cancelled = true;
    };
  }, [shelters, showShelterLayer]);

  useEffect(() => {
    if (!focusReport || !mapRef.current) return;
    const map = mapRef.current;
    map.flyTo([focusReport.lat, focusReport.lng], 15, { duration: 0.7 });
    const timer = setTimeout(() => {
      const marker = markersByIdRef.current[focusReport.id];
      if (marker) marker.openPopup();
    }, 420);
    return () => clearTimeout(timer);
  }, [focusReport]);

  useEffect(() => {
    if (!focusShelter || !mapRef.current) return;
    const map = mapRef.current;
    map.flyTo([focusShelter.lat, focusShelter.lng], 15, { duration: 0.7 });
    const timer = setTimeout(() => {
      const marker = shelterMarkersByIdRef.current[focusShelter.id];
      if (marker) marker.openPopup();
    }, 420);
    return () => clearTimeout(timer);
  }, [focusShelter]);

  useEffect(() => {
    if (!fitSheltersSeq || !mapRef.current) return;
    const visible = shelters.filter((s) => !s.pending && s.status !== "Nonaktif");
    if (visible.length === 0) return;
    const map = mapRef.current;
    import("leaflet").then(({ default: leaflet }) => {
      const bounds = leaflet.latLngBounds(visible.map((s) => [s.lat, s.lng] as [number, number]));
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
    });
  }, [fitSheltersSeq, shelters]);

  function handleGpsCenterMap() {
    if (!("geolocation" in navigator)) {
      setGpsToast("Browser tidak mendukung GPS.");
      window.setTimeout(() => setGpsToast(""), 2600);
      return;
    }
    setGpsBusy(true);
    setGpsToast("Mencari lokasi GPS...");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const map = mapRef.current;
        const userLayer = userLocLayerRef.current;
        if (map && userLayer) {
          const leaflet = (await import("leaflet")).default;
          userLayer.clearLayers();
          const icon = leaflet.divIcon({
            className: "custom-user-gps-pin",
            html: '<div class="flood-pin-wrap"><span class="flood-pin-pulse" style="background-color:#2563EB;"></span><span class="flood-pin-dot" style="background-color:#2563EB;border:2px solid #FFFFFF;"></span></div>',
            iconSize: [24, 24],
            iconAnchor: [12, 12],
          });
          leaflet
            .marker([lat, lng], { icon })
            .addTo(userLayer)
            .bindPopup(
              `<div style="font-size:12px;font-weight:700;color:#181D1B;">Lokasi Anda Saat Ini<div style="font-size:10.5px;font-weight:500;color:#5F6B66;margin-top:2px;">${lat.toFixed(5)}, ${lng.toFixed(5)}</div></div>`
            )
            .openPopup();
          map.flyTo([lat, lng], 16, { duration: 0.6 });
          onUserLocRef.current?.({ lat, lng });
        }
        setGpsBusy(false);
        setGpsToast("");
      },
      () => {
        setGpsBusy(false);
        setGpsToast("Izin GPS ditolak atau gagal.");
        window.setTimeout(() => setGpsToast(""), 2800);
      },
      { enableHighAccuracy: true, timeout: 9000 }
    );
  }

  return (
    <div className="space-y-3">
      <div className="relative isolate z-0 rounded-xl border border-[#E5E7EB] overflow-hidden bg-[#E8ECEA]">
        <div
          ref={containerRef}
          className={`w-full ${mapHeightClass}`}
          aria-label="Peta interaktif lokasi laporan banjir dan posko evakuasi"
        />

        {/* Top-Right OSM | Satelit Switcher */}
        <div className="absolute top-3 right-3 z-[400] bg-white/95 backdrop-blur-sm p-1 rounded-xl shadow-md border border-[#D5DDD9] flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setMapStyle("osm")}
            className={`px-2.5 py-1 rounded-lg text-[11px] transition ${
              mapStyle === "osm"
                ? "bg-[#1F655E] text-white font-bold shadow-sm"
                : "text-[#5F6B66] font-semibold hover:text-[#181D1B]"
            }`}
          >
            OSM
          </button>
          <button
            type="button"
            onClick={() => setMapStyle("satellite")}
            className={`px-2.5 py-1 rounded-lg text-[11px] transition ${
              mapStyle === "satellite"
                ? "bg-[#1F655E] text-white font-bold shadow-sm"
                : "text-[#5F6B66] font-semibold hover:text-[#181D1B]"
            }`}
          >
            Satelit
          </button>
        </div>

        {/* Bottom-Right Floating P2C Reset + GPS Icon */}
        <div className="absolute bottom-7 right-3 z-[400] flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={() => mapRef.current?.flyTo(DEFAULT_CENTER, DEFAULT_ZOOM, { duration: 0.5 })}
            title="Pusatkan ke Area P2C"
            className="px-2.5 py-1.5 rounded-xl bg-white/95 hover:bg-white active:scale-95 transition border border-[#D5DDD9] shadow-md text-[11px] font-extrabold text-[#1F655E]"
          >
            P2C
          </button>
          <button
            type="button"
            onClick={handleGpsCenterMap}
            disabled={gpsBusy}
            title="Pusatkan ke lokasi GPS saya"
            aria-label="Pusatkan peta ke lokasi GPS saya"
            className="w-11 h-11 rounded-xl bg-white/95 hover:bg-white border border-[#D5DDD9] shadow-md text-[#1F655E] flex items-center justify-center active:scale-95 transition disabled:opacity-60"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={gpsBusy ? "animate-spin" : ""}
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
              <circle cx="12" cy="12" r="7" />
            </svg>
          </button>
        </div>

        {gpsToast && (
          <div className="pointer-events-none absolute bottom-3 left-3 z-[400] rounded-lg bg-[#181D1B]/90 text-white px-2.5 py-1.5 text-[11px] font-semibold shadow-sm">
            {gpsToast}
          </div>
        )}

        {reports.length === 0 && (!showShelterLayer || shelters.length === 0) && (
          <div className="pointer-events-none absolute top-3 left-12 right-36 z-[400] rounded-lg bg-white/95 border border-[#E5E7EB] px-2.5 py-1.5 text-[11.5px] text-[#5F6B66] shadow-sm">
            Belum ada pin. Ketuk peta atau tombol <strong>+ Lapor Banjir</strong>.
          </div>
        )}
      </div>

      {/* Legenda Ketinggian Air & Posko Evakuasi */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-0.5 text-[11px] font-medium text-[#5F6B66]">
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full bg-[#D99B00]" />
          10–20 cm
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full bg-[#E56B00]" />
          30–50 cm
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full bg-[#C81E1E]" />
          60–100 cm
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full bg-[#7F1D1D]" />
          &gt;100 cm
        </span>
        <span className="inline-flex items-center gap-1 font-semibold text-[#2563EB]">
          <span className="w-2.5 h-2.5 rounded-[3px] bg-[#2563EB]" />
          Posko
        </span>
        <span className="inline-flex items-center gap-1 font-semibold text-[#1F655E]">
          <span className="w-2.5 h-2.5 rounded-[3px] bg-[#1F655E]" />
          Parkir
        </span>
        <span className="inline-flex items-center gap-1 font-semibold text-[#D97706]">
          <span className="w-2.5 h-2.5 rounded-[3px] bg-[#D97706]" />
          Dapur Umum
        </span>
      </div>
    </div>
  );
}

function syncFloodMarkers(
  leaflet: typeof import("leaflet"),
  layerGroup: L.LayerGroup,
  markersById: Record<string, L.Marker>,
  reports: FloodAreaReport[]
) {
  layerGroup.clearLayers();
  Object.keys(markersById).forEach((k) => {
    delete markersById[k];
  });

  for (const report of reports) {
    const meta = FLOOD_DEPTH_META[report.depth];
    const pinColor = report.depth === "lebih" ? "#7F1D1D" : meta.color;
    const icon = leaflet.divIcon({
      className: "custom-flood-pin",
      html: `<div class="flood-pin-wrap"><span class="flood-pin-pulse" style="background-color:${pinColor};"></span><span class="flood-pin-dot" style="background-color:${pinColor};"></span></div>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12],
    });

    const popupHtml =
      `<div style="width:215px;padding:2px 0;">` +
      `<div style="font-weight:800;font-size:13px;color:#181D1B;line-height:1.35;padding-right:18px;">${escapeHtml(report.areaName)}</div>` +
      `<div style="margin-top:8px;display:inline-flex;align-items:center;white-space:nowrap;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:700;background:${pinColor}22;color:${pinColor};border:1px solid ${pinColor}55;">Ketinggian: ${escapeHtml(meta.shortLabel)}</div>` +
      (report.note
        ? `<div style="margin-top:8px;font-size:12px;line-height:1.45;color:#4A5651;">${escapeHtml(report.note)}</div>`
        : "") +
      `<div style="margin-top:8px;font-size:11px;color:#7D8E89;">${escapeHtml(formatPopupTime(report.reportedAt))}</div>` +
      `</div>`;

    const marker = leaflet
      .marker([report.lat, report.lng], { icon })
      .addTo(layerGroup)
      .bindPopup(popupHtml, { minWidth: 210, maxWidth: 240, autoPan: true });

    markersById[report.id] = marker;
  }
}

function syncShelterMarkers(
  leaflet: typeof import("leaflet"),
  layerGroup: L.LayerGroup,
  markersById: Record<string, L.Marker>,
  shelters: EvacuationShelter[]
) {
  layerGroup.clearLayers();
  Object.keys(markersById).forEach((k) => {
    delete markersById[k];
  });

  const visible = shelters.filter((s) => !s.pending && s.status !== "Nonaktif");
  for (const sh of visible) {
    const pinBg =
      sh.status === "Penuh"
        ? "#C81E1E"
        : SHELTER_CATEGORY_COLOR[sh.category] || "#2563EB";
    const icon = leaflet.divIcon({
      className: "custom-shelter-pin",
      html: `<div class="shelter-pin-box" style="background-color:${pinBg};"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12h6"/><path d="M12 9v6"/></svg></div>`,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });

    const stColor =
      sh.status === "Aktif" ? "#168055" : sh.status === "Penuh" ? "#C81E1E" : "#D97706";
    const tagsHtml = sh.facilities
      .map(
        (f) =>
          `<span style="display:inline-block;padding:2px 7px;border-radius:6px;background:#F1F5F9;color:#334155;font-size:10.5px;font-weight:600;">${escapeHtml(f)}</span>`
      )
      .join("");
    const gmapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${sh.lat},${sh.lng}`;

    const popupHtml =
      `<div style="width:220px;padding:2px 0;">` +
      `<div style="display:flex;align-items:center;gap:6px;padding-right:18px;flex-wrap:wrap;">` +
      `<span style="padding:2px 7px;border-radius:6px;background:${pinBg}18;color:${pinBg};font-size:9.5px;font-weight:800;">${escapeHtml(sh.category.toUpperCase())}</span>` +
      `<span style="padding:2px 7px;border-radius:999px;font-size:10px;font-weight:700;background:${stColor}18;color:${stColor};">${escapeHtml(sh.status)}</span>` +
      `</div>` +
      `<div style="margin-top:8px;font-weight:800;font-size:13px;color:#181D1B;line-height:1.35;">${escapeHtml(sh.name)}</div>` +
      (tagsHtml
        ? `<div style="margin-top:7px;display:flex;flex-wrap:wrap;gap:4px;">${tagsHtml}</div>`
        : "") +
      `<a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" style="margin-top:10px;display:flex;align-items:center;justify-content:center;width:100%;padding:8px 10px;border-radius:10px;background:#1F655E;color:#FFFFFF;font-size:11.5px;font-weight:700;text-decoration:none;">Buka Rute di Google Maps</a>` +
      `</div>`;

    const marker = leaflet
      .marker([sh.lat, sh.lng], { icon })
      .addTo(layerGroup)
      .bindPopup(popupHtml, { minWidth: 210, maxWidth: 240, autoPan: true });

    markersById[sh.id] = marker;
  }
}
