"use client";

import { useEffect, useRef, useState } from "react";
import {
  FLOOD_DEPTH_META,
  FLOOD_PRESET_AREAS,
  STATION_COORDS,
  STATION_META,
} from "@/lib/flood";
import type { FloodAreaReport, StationId } from "@/lib/types";
import type L from "leaflet";

interface FloodMapProps {
  reports: FloodAreaReport[];
  onSelectLocation?: (area: { areaName: string; lat: number; lng: number }) => void;
}

const DEFAULT_CENTER: [number, number] = [-6.298, 106.976];
const DEFAULT_ZOOM = 12;

export default function FloodMap({ reports, onSelectLocation }: FloodMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectLocation);
  const [selectedReport, setSelectedReport] = useState<FloodAreaReport | null>(null);

  useEffect(() => {
    onSelectRef.current = onSelectLocation;
  }, [onSelectLocation]);

  // Initialize Leaflet map once on client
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

      // Clean, fresh Google-Maps-like street basemap (CARTO Voyager, no API key needed)
      leaflet
        .tileLayer(
          "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
          {
            attribution:
              '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
            subdomains: "abcd",
            maxZoom: 19,
          }
        )
        .addTo(map);

      const markersLayer = leaflet.layerGroup().addTo(map);

      // Click anywhere on map to report flood at exact coordinate
      map.on("click", (e: L.LeafletMouseEvent) => {
        if (!onSelectRef.current) return;
        const lat = Number(e.latlng.lat.toFixed(5));
        const lng = Number(e.latlng.lng.toFixed(5));
        onSelectRef.current({
          areaName: `Titik Peta (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
          lat,
          lng,
        });
      });

      mapRef.current = map;
      markersLayerRef.current = markersLayer;

      // Trigger immediate marker draw after map init
      drawMarkers(leaflet, markersLayer, reports, setSelectedReport, onSelectRef);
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

  // Re-draw markers whenever reports change
  useEffect(() => {
    let cancelled = false;
    async function syncMarkers() {
      if (!markersLayerRef.current) return;
      const leaflet = (await import("leaflet")).default;
      if (cancelled || !markersLayerRef.current) return;
      drawMarkers(
        leaflet,
        markersLayerRef.current,
        reports,
        setSelectedReport,
        onSelectRef
      );
    }
    syncMarkers();
    return () => {
      cancelled = true;
    };
  }, [reports]);

  return (
    <div className="space-y-2.5">
      <div className="relative rounded-lg border border-[#dde3de] overflow-hidden bg-[#eef2ef]">
        <div
          ref={containerRef}
          className="w-full h-[380px] sm:h-[420px]"
          aria-label="Peta interaktif wilayah banjir Cileungsi, Cikeas, P2C, dan Bekasi"
        />

        {reports.length === 0 && (
          <div className="pointer-events-none absolute top-3 left-14 z-[400] rounded-md bg-white/95 border border-[#dde3de] px-2.5 py-1.5 text-xs text-[#52605b] shadow-sm">
            Belum ada laporan banjir aktif. Ketuk peta untuk melapor.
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
          <span className="w-2.5 h-2.5 rounded-sm bg-[#0d6e6e] inline-block" /> Pos KP2C
        </span>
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

function drawMarkers(
  leaflet: typeof L,
  layer: L.LayerGroup,
  reports: FloodAreaReport[],
  onSelectReport: (r: FloodAreaReport) => void,
  onSelectLocationRef: React.MutableRefObject<
    ((area: { areaName: string; lat: number; lng: number }) => void) | undefined
  >
) {
  layer.clearLayers();

  // 1. KP2C Monitoring Stations (square teal/dark badges)
  (["cileungsi", "cikeas", "p2c", "bekasi"] as StationId[]).forEach((id) => {
    const coord = STATION_COORDS[id];
    const meta = STATION_META[id];
    const isP2c = id === "p2c";
    const icon = leaflet.divIcon({
      className: "kp2c-station-icon",
      html: `<div style="display:flex;align-items:center;gap:4px;white-space:nowrap;">
        <span style="width:${isP2c ? 14 : 11}px;height:${isP2c ? 14 : 11}px;border-radius:3px;background:${isP2c ? "#0f1f1c" : "#0d6e6e"};border:2px solid #ffffff;box-shadow:0 1px 4px rgba(0,0,0,0.3);display:inline-block;"></span>
        <span style="background:rgba(255,255,255,0.92);color:#0f1f1c;font-size:11px;font-weight:700;padding:1px 5px;border-radius:4px;border:1px solid #cbd5cf;box-shadow:0 1px 2px rgba(0,0,0,0.12);">${meta.shortName}</span>
      </div>`,
      iconSize: [120, 20],
      iconAnchor: [7, 10],
    });
    leaflet
      .marker([coord.lat, coord.lng], { icon })
      .bindTooltip(`${meta.name} (Normal ${meta.normalLimitCm} cm)`, { direction: "top" })
      .addTo(layer);
  });

  // 2. Preset residential area dots (subtle clickable hints)
  FLOOD_PRESET_AREAS.forEach((area) => {
    const dot = leaflet.circleMarker([area.lat, area.lng], {
      radius: 5,
      color: "#64746f",
      weight: 1.5,
      fillColor: "#ffffff",
      fillOpacity: 0.9,
    });
    dot.bindTooltip(area.name, { direction: "top" });
    dot.on("click", (e) => {
      leaflet.DomEvent.stopPropagation(e);
      onSelectLocationRef.current?.({
        areaName: area.name,
        lat: area.lat,
        lng: area.lng,
      });
    });
    dot.addTo(layer);
  });

  // 3. Active Flood Report Pins (pulsing halo + colored core)
  reports.forEach((report) => {
    const meta = FLOOD_DEPTH_META[report.depth];
    leaflet
      .circle([report.lat, report.lng], {
        radius: 380,
        color: meta.color,
        weight: 1,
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
}
