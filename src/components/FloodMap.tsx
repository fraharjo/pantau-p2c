"use client";

import { useEffect, useRef, useState } from "react";
import { FLOOD_DEPTH_META } from "@/lib/flood";
import type { FloodAreaReport } from "@/lib/types";
import type L from "leaflet";

interface FloodMapProps {
  reports: FloodAreaReport[];
  focusLocation?: { lat: number; lng: number } | null;
  onMapClick?: (lat: number, lng: number) => void;
}

const DEFAULT_CENTER: [number, number] = [-6.275, 106.985];
const DEFAULT_ZOOM = 12;

export default function FloodMap({
  reports,
  focusLocation,
  onMapClick,
}: FloodMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const onMapClickRef = useRef(onMapClick);
  const [selectedReport, setSelectedReport] = useState<FloodAreaReport | null>(null);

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
        scrollWheelZoom: true,
      });

      leaflet
        .tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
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

      drawReportMarkers(leaflet, map, markersLayer, reports, setSelectedReport);
    }

    initMap();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markersLayerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function syncMarkers() {
      if (!markersLayerRef.current || !mapRef.current) return;
      const leaflet = (await import("leaflet")).default;
      if (cancelled || !markersLayerRef.current || !mapRef.current) return;
      drawReportMarkers(
        leaflet,
        mapRef.current,
        markersLayerRef.current,
        reports,
        setSelectedReport
      );
    }
    syncMarkers();
    return () => {
      cancelled = true;
    };
  }, [reports]);

  useEffect(() => {
    if (!focusLocation || !mapRef.current) return;
    mapRef.current.setView([focusLocation.lat, focusLocation.lng], 15, {
      animate: true,
    });
  }, [focusLocation]);

  return (
    <div className="space-y-2.5">
      <div className="relative rounded-lg border border-[#dde3de] overflow-hidden bg-[#eef2ef]">
        <div
          ref={containerRef}
          className="w-full h-[380px] sm:h-[420px]"
          aria-label="Peta interaktif lokasi laporan banjir"
        />

        {reports.length === 0 && (
          <div className="pointer-events-none absolute top-3 left-14 z-[400] rounded-md bg-white/95 border border-[#dde3de] px-2.5 py-1.5 text-xs text-[#52605b] shadow-sm">
            Belum ada pin banjir. Ketuk peta atau tombol <strong>+ Lapor Banjir</strong>.
          </div>
        )}
      </div>

      {selectedReport && (
        <div
          className={`rounded-lg border p-3 text-xs flex items-start justify-between gap-2 ${
            FLOOD_DEPTH_META[selectedReport.depth].bgClass
          }`}
        >
          <div className="space-y-0.5">
            <div className="font-bold text-[#0f1f1c]">{selectedReport.areaName}</div>
            <div className={`font-semibold ${FLOOD_DEPTH_META[selectedReport.depth].textClass}`}>
              {FLOOD_DEPTH_META[selectedReport.depth].label}
            </div>
            {selectedReport.note && (
              <div className="text-[#374151]">{selectedReport.note}</div>
            )}
            <div className="text-[#64746f]">
              Dilaporkan{" "}
              {new Date(selectedReport.reportedAt).toLocaleString("id-ID", {
                hour: "2-digit",
                minute: "2-digit",
                day: "numeric",
                month: "short",
              })}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelectedReport(null)}
            className="text-xs text-[#52605b] hover:text-[#0f1f1c] underline cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 text-xs text-[#556560]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#eab308] inline-block" /> Semata kaki
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#ea580c] inline-block" /> Selutut
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#dc2626] inline-block" /> Sepinggang
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#7f1d1d] inline-block" /> &gt; Pinggang
        </span>
      </div>
    </div>
  );
}

function drawReportMarkers(
  leaflet: typeof L,
  map: L.Map,
  layer: L.LayerGroup,
  reports: FloodAreaReport[],
  onSelectReport: (r: FloodAreaReport) => void
) {
  layer.clearLayers();

  if (reports.length === 0) return;

  const bounds: Array<[number, number]> = [];
  reports.forEach((report) => {
    bounds.push([report.lat, report.lng]);
    const meta = FLOOD_DEPTH_META[report.depth];
    leaflet
      .circle([report.lat, report.lng], {
        radius: 300,
        color: meta.color,
        weight: 1.25,
        fillColor: meta.color,
        fillOpacity: 0.22,
      })
      .addTo(layer);

    const pin = leaflet.circleMarker([report.lat, report.lng], {
      radius: 9,
      color: "#ffffff",
      weight: 2.5,
      fillColor: meta.color,
      fillOpacity: 1,
    });
    pin.bindTooltip(`${report.areaName} — ${meta.shortLabel}`, { direction: "top" });
    pin.on("click", (e) => {
      leaflet.DomEvent.stopPropagation(e);
      onSelectReport(report);
    });
    pin.addTo(layer);
  });

  if (bounds.length === 1) {
    map.setView(bounds[0], 14, { animate: true });
  } else {
    map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
  }
}
