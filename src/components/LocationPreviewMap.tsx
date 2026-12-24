"use client";

import { useEffect, useRef } from "react";
import type L from "leaflet";

interface LocationPreviewMapProps {
  lat: number | null;
  lng: number | null;
  onChange: (lat: number, lng: number) => void;
}

const DEFAULT_CENTER: [number, number] = [-6.3025, 106.9605];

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

      const hasCoords = lat !== null && lng !== null;
      const center: [number, number] = hasCoords ? [lat!, lng!] : DEFAULT_CENTER;

      const createPinIcon = () =>
        leaflet.divIcon({
          className: "custom-flood-pin",
          html: '<div class="flood-pin-wrap"><span class="flood-pin-pulse" style="background-color:#DC2626;"></span><span class="flood-pin-dot" style="background-color:#DC2626;"></span></div>',
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        });

      const attachMarker = (map: L.Map, mLat: number, mLng: number) => {
        if (markerRef.current) {
          markerRef.current.setLatLng([mLat, mLng]);
          return markerRef.current;
        }
        const marker = leaflet
          .marker([mLat, mLng], { icon: createPinIcon(), draggable: true })
          .addTo(map);
        marker.on("dragend", () => {
          const pos = marker.getLatLng();
          onChangeRef.current(
            Number(pos.lat.toFixed(6)),
            Number(pos.lng.toFixed(6))
          );
        });
        markerRef.current = marker;
        return marker;
      };

      if (!mapRef.current) {
        const map = leaflet.map(containerRef.current, {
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
          onChangeRef.current(nextLat, nextLng);
        });

        mapRef.current = map;
        window.setTimeout(() => map.invalidateSize(), 120);
      } else {
        if (hasCoords) {
          mapRef.current.setView([lat!, lng!], Math.max(mapRef.current.getZoom(), 15));
          attachMarker(mapRef.current, lat!, lng!);
        } else {
          if (markerRef.current) {
            markerRef.current.remove();
            markerRef.current = null;
          }
          mapRef.current.setView(DEFAULT_CENTER, 14);
        }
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

  const hasCoords = lat !== null && lng !== null;

  return (
    <div className="space-y-1.5">
      <div className="relative isolate rounded-xl border border-[#CDE3DE] overflow-hidden bg-[#E8ECEA]">
        <div
          ref={containerRef}
          className="w-full h-[175px]"
          aria-label="Preview lokasi titik banjir"
        />
        {!hasCoords && (
          <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 z-[400] whitespace-nowrap rounded-full bg-white/95 border border-[#CDE3DE] px-3 py-1 text-[11px] font-semibold text-[#1F655E] shadow-sm">
            Ketuk peta untuk pasang pin lokasi
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 text-[10.5px] text-[#5F6B66]">
        <span>
          {hasCoords
            ? "Geser pin atau ketuk peta untuk sesuaikan titik persis"
            : "Ketuk peta, cari lokasi, atau pakai GPS"}
        </span>
        <span className="font-mono tabular-nums text-[#1F655E] font-semibold shrink-0">
          {hasCoords ? `${lat!.toFixed(5)}, ${lng!.toFixed(5)}` : "Belum dipilih"}
        </span>
      </div>
    </div>
  );
}
