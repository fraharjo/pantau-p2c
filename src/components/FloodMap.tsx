"use client";

import { useEffect, useRef } from "react";
import { FLOOD_DEPTH_META } from "@/lib/flood";
import type { FloodAreaReport } from "@/lib/types";
import type L from "leaflet";

interface FloodMapProps {
  reports: FloodAreaReport[];
  focusReport?: { id: string; lat: number; lng: number; seq: number } | null;
  onMapClick?: (lat: number, lng: number) => void;
}

const DEFAULT_CENTER: [number, number] = [-6.3025, 106.9605];
const DEFAULT_ZOOM = 14;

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
  focusReport,
  onMapClick,
}: FloodMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const markersByIdRef = useRef<Record<string, L.Marker>>({});
  const onMapClickRef = useRef(onMapClick);

  useEffect(() => {
    onMapClickRef.current = onMapClick;
  }, [onMapClick]);

  useEffect(() => {
    let cancelled = false;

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

      leaflet
        .tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "&copy; OpenStreetMap contributors",
          maxZoom: 19,
        })
        .addTo(map);

      const markersLayer = leaflet.layerGroup().addTo(map);

      map.on("click", (e: L.LeafletMouseEvent) => {
        if (!onMapClickRef.current) return;
        const lat = Number(e.latlng.lat.toFixed(6));
        const lng = Number(e.latlng.lng.toFixed(6));
        onMapClickRef.current(lat, lng);
      });

      mapRef.current = map;
      markersLayerRef.current = markersLayer;

      syncMarkers(leaflet, markersLayer, markersByIdRef.current, reports);
      setTimeout(() => {
        map.invalidateSize();
      }, 150);
    }

    initMap();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markersLayerRef.current = null;
        markersByIdRef.current = {};
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function runSync() {
      if (!markersLayerRef.current) return;
      const leaflet = (await import("leaflet")).default;
      if (cancelled || !markersLayerRef.current) return;
      syncMarkers(leaflet, markersLayerRef.current, markersByIdRef.current, reports);
    }
    runSync();
    return () => {
      cancelled = true;
    };
  }, [reports]);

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

  return (
    <div className="space-y-3">
      <div className="relative isolate z-0 rounded-xl border border-[#E5E7EB] overflow-hidden bg-[#E8ECEA]">
        <div
          ref={containerRef}
          className="w-full h-[300px]"
          aria-label="Peta interaktif lokasi laporan banjir"
        />

        {reports.length === 0 && (
          <div className="pointer-events-none absolute top-3 left-12 z-[400] rounded-lg bg-white/95 border border-[#E5E7EB] px-2.5 py-1.5 text-[11.5px] text-[#5F6B66] shadow-sm">
            Belum ada pin banjir. Ketuk peta atau tombol <strong>+ Lapor Banjir</strong>.
          </div>
        )}
      </div>

      {/* Legenda Ketinggian Air */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-0.5 text-[12px] font-medium text-[#5F6B66]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#EAB308]" />
          10–20 cm
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#E66E00]" />
          30–50 cm
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626]" />
          60–100 cm
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#7F1D1D]" />
          &gt; 100 cm
        </span>
      </div>
    </div>
  );
}

function syncMarkers(
  leaflet: typeof L,
  layer: L.LayerGroup,
  markersMap: Record<string, L.Marker>,
  reports: FloodAreaReport[]
) {
  layer.clearLayers();
  Object.keys(markersMap).forEach((k) => {
    delete markersMap[k];
  });

  reports.forEach((report) => {
    const meta = FLOOD_DEPTH_META[report.depth];
    const pinColor = report.depth === "lebih" ? "#7F1D1D" : meta.color;

    const icon = leaflet.divIcon({
      className: "custom-flood-pin",
      html: `<div class="flood-pin-wrap"><span class="flood-pin-pulse" style="background-color:${pinColor};"></span><span class="flood-pin-dot" style="background-color:${pinColor};"></span></div>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12],
    });

    const noteHtml = report.note
      ? `<div style="margin-top:8px;font-size:12px;line-height:1.45;color:#5F6B66;word-break:normal;overflow-wrap:break-word;">${escapeHtml(report.note)}</div>`
      : "";

    const popupHtml =
      `<div style="width:215px;font-family:inherit;padding:2px 0;">` +
      `<div style="font-weight:800;font-size:13px;color:#181D1B;line-height:1.35;padding-right:16px;word-break:normal;overflow-wrap:break-word;">${escapeHtml(report.areaName)}</div>` +
      `<div style="margin-top:8px;display:inline-flex;align-items:center;white-space:nowrap;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:700;background:${pinColor}22;color:${pinColor};border:1px solid ${pinColor}55;">Ketinggian: ${escapeHtml(meta.shortLabel)}</div>` +
      noteHtml +
      `<div style="margin-top:8px;font-size:11px;color:#8A9994;">${escapeHtml(formatPopupTime(report.reportedAt))}</div>` +
      `</div>`;

    const marker = leaflet
      .marker([report.lat, report.lng], { icon })
      .addTo(layer)
      .bindPopup(popupHtml, {
        minWidth: 210,
        maxWidth: 240,
        autoPan: true,
      });

    markersMap[report.id] = marker;
  });
}
