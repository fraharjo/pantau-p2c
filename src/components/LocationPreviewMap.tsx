"use client";

import { useEffect, useRef } from "react";
import type L from "leaflet";

interface LocationPreviewMapProps {
  lat: number;
  lng: number;
  onChange: (lat: number, lng: number) => void;
}

export default function LocationPreviewMap({
  lat,
  lng,
  onChange,
}: LocationPreviewMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    let cancelled = false;

    async function syncPreview() {
      if (!containerRef.current) return;
      const leaflet = (await import("leaflet")).default;
      if (cancelled || !containerRef.current) return;

      if (!mapRef.current) {
        const map = leaflet.map(containerRef.current, {
          center: [lat, lng],
          zoom: 16,
          zoomControl: true,
          attributionControl: false,
        });

        leaflet
          .tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
            maxZoom: 19,
          })
          .addTo(map);

        const icon = leaflet.divIcon({
          className: "custom-flood-pin",
          html: '<div class="flood-pin-wrap"><span class="flood-pin-pulse" style="background-color:#DC2626;"></span><span class="flood-pin-dot" style="background-color:#DC2626;"></span></div>',
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        });

        const marker = leaflet
          .marker([lat, lng], { icon, draggable: true })
          .addTo(map);

        marker.on("dragend", () => {
          const pos = marker.getLatLng();
          onChangeRef.current(
            Number(pos.lat.toFixed(6)),
            Number(pos.lng.toFixed(6))
          );
        });

        map.on("click", (e: L.LeafletMouseEvent) => {
          const nextLat = Number(e.latlng.lat.toFixed(6));
          const nextLng = Number(e.latlng.lng.toFixed(6));
          marker.setLatLng([nextLat, nextLng]);
          onChangeRef.current(nextLat, nextLng);
        });

        mapRef.current = map;
        markerRef.current = marker;
        window.setTimeout(() => map.invalidateSize(), 120);
      } else {
        mapRef.current.setView([lat, lng], Math.max(mapRef.current.getZoom(), 15));
        markerRef.current?.setLatLng([lat, lng]);
      }
    }

    void syncPreview();

    return () => {
      cancelled = true;
    };
  }, [lat, lng]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markerRef.current = null;
      }
    };
  }, []);

  return (
    <div className="space-y-1.5">
      <div className="relative isolate rounded-xl border border-[#CDE3DE] overflow-hidden bg-[#E8ECEA]">
        <div
          ref={containerRef}
          className="w-full h-[175px]"
          aria-label="Preview lokasi titik banjir"
        />
      </div>
      <div className="flex items-center justify-between gap-2 text-[10.5px] text-[#5F6B66]">
        <span>Geser pin atau ketuk peta untuk sesuaikan titik persis</span>
        <span className="font-mono tabular-nums text-[#1F655E] font-semibold shrink-0">
          {lat.toFixed(5)}, {lng.toFixed(5)}
        </span>
      </div>
    </div>
  );
}
