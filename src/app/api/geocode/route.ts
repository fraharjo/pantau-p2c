import { NextResponse } from "next/server";
import { CORRIDOR_POIS, P2C_CENTER, calcDistanceKm } from "@/lib/shelters";

export const dynamic = "force-dynamic";

interface GeocodeItem {
  displayName: string;
  shortName: string;
  source: string;
  lat: number;
  lng: number;
}

const STOP_WORDS = new Set([
  "cluster",
  "perumahan",
  "perum",
  "komplek",
  "kompleks",
  "blok",
  "jalan",
  "jln",
  "jl",
  "no",
  "rt",
  "rw",
  "kel",
  "kec",
]);

async function fetchWithTimeout(url: string, timeoutMs: number, headers?: Record<string, string>) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers,
      cache: "no-store",
    });
  } finally {
    clearTimeout(timer);
  }
}

async function queryProviders(queryText: string, timeoutMs = 3000): Promise<GeocodeItem[]> {
  const arcgisUrl =
    `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates` +
    `?SingleLine=${encodeURIComponent(queryText)}` +
    `&countryCode=IDN&location=${P2C_CENTER.lng},${P2C_CENTER.lat}&f=json&maxLocations=6&outFields=PlaceName,Place_addr`;

  const photonUrl =
    `https://photon.komoot.io/api/?q=${encodeURIComponent(queryText)}` +
    `&lat=${P2C_CENTER.lat}&lon=${P2C_CENTER.lng}&limit=6`;

  const nomUrl =
    `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=id&limit=5&accept-language=id` +
    `&viewbox=106.75,-6.45,107.15,-6.15&bounded=1&q=${encodeURIComponent(queryText)}`;

  const [arcgisRes, photonRes, nomRes] = await Promise.allSettled([
    fetchWithTimeout(arcgisUrl, timeoutMs),
    fetchWithTimeout(photonUrl, timeoutMs),
    fetchWithTimeout(nomUrl, timeoutMs, {
      "User-Agent": "SiagaP2C/1.0 (https://siaga-p2c.vercel.app)",
    }),
  ]);

  const items: GeocodeItem[] = [];

  if (arcgisRes.status === "fulfilled" && arcgisRes.value.ok) {
    try {
      const data = (await arcgisRes.value.json()) as {
        candidates?: Array<{
          address?: string;
          location?: { x?: number; y?: number };
          attributes?: { PlaceName?: string; Place_addr?: string };
        }>;
      };
      for (const c of data.candidates ?? []) {
        const lat = Number(c.location?.y?.toFixed(6));
        const lng = Number(c.location?.x?.toFixed(6));
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const full = c.attributes?.Place_addr || c.address || "";
        const shortName =
          c.attributes?.PlaceName?.trim() ||
          c.address?.split(",")[0]?.trim() ||
          "Lokasi";
        items.push({
          displayName: full || c.address || shortName,
          shortName,
          source: "ArcGIS",
          lat,
          lng,
        });
      }
    } catch {
      // Ignore malformed provider response
    }
  }

  if (photonRes.status === "fulfilled" && photonRes.value.ok) {
    try {
      const data = (await photonRes.value.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            name?: string;
            street?: string;
            district?: string;
            locality?: string;
            city?: string;
            county?: string;
            state?: string;
            countrycode?: string;
          };
        }>;
      };
      for (const f of data.features ?? []) {
        const coords = f.geometry?.coordinates;
        if (!coords || coords.length < 2) continue;
        const p = f.properties ?? {};
        if (p.countrycode && p.countrycode.toUpperCase() !== "ID") continue;
        const lng = Number(Number(coords[0]).toFixed(6));
        const lat = Number(Number(coords[1]).toFixed(6));
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const shortName =
          p.name || p.street || p.district || p.locality || p.city || "Lokasi";
        const parts = [
          p.name,
          p.street,
          p.district || p.locality,
          p.city || p.county,
          p.state,
        ].filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx);
        items.push({
          displayName: parts.join(", ") || shortName,
          shortName,
          source: "Peta Sekitar",
          lat,
          lng,
        });
      }
    } catch {
      // Ignore malformed provider response
    }
  }

  if (nomRes.status === "fulfilled" && nomRes.value.ok) {
    try {
      const data = (await nomRes.value.json()) as Array<{
        display_name: string;
        name?: string;
        lat: string;
        lon: string;
      }>;
      for (const item of data) {
        const lat = Number(Number(item.lat).toFixed(6));
        const lng = Number(Number(item.lon).toFixed(6));
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const shortName =
          item.name?.trim() || item.display_name.split(",")[0]?.trim() || item.display_name;
        items.push({
          displayName: item.display_name,
          shortName,
          source: "OpenStreetMap",
          lat,
          lng,
        });
      }
    } catch {
      // Ignore malformed provider response
    }
  }

  return items;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim();
  if (!q) {
    return NextResponse.json({ results: [] });
  }

  const tokens = q
    .toLowerCase()
    .split(/[\s,./-]+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));

  const localMatches: GeocodeItem[] = CORRIDOR_POIS.filter((poi) => {
    const hay = `${poi.name} ${poi.area}`.toLowerCase();
    return tokens.some((t) => hay.includes(t));
  }).map((poi) => ({
    displayName: `${poi.name}, ${poi.area}`,
    shortName: poi.name,
    source: "Koridor P2C",
    lat: poi.lat,
    lng: poi.lng,
  }));

  let remoteItems = await queryProviders(q, 3000);

  // Single fast fallback round if exact query yielded nothing
  if (remoteItems.length === 0) {
    const cleaned = q
      .split(/[\s,./-]+/)
      .filter((w) => {
        const lw = w.toLowerCase().replace(/[^a-z0-9]/g, "");
        return lw.length >= 2 && !STOP_WORDS.has(lw) && !/^\d+[a-z]?$/.test(lw);
      })
      .join(" ");

    const fallbackQueries: string[] = [];
    if (cleaned && cleaned.toLowerCase() !== q.toLowerCase()) {
      fallbackQueries.push(cleaned);
    } else if (tokens.length >= 2) {
      fallbackQueries.push(`${tokens[tokens.length - 1]} Bekasi`);
    }

    if (fallbackQueries.length > 0) {
      remoteItems = await queryProviders(fallbackQueries[0], 2800);
      if (remoteItems.length === 0 && !/bekasi|bogor|cileungsi|cikeas|jatiasih/i.test(cleaned)) {
        remoteItems = await queryProviders(`${cleaned} Bekasi`, 2500);
      }
    }
  }

  const combined = [...localMatches, ...remoteItems];
  const deduped: GeocodeItem[] = [];
  for (const item of combined) {
    const dup = deduped.some(
      (d) => Math.abs(d.lat - item.lat) < 0.0005 && Math.abs(d.lng - item.lng) < 0.0005
    );
    if (!dup) deduped.push(item);
  }

  deduped.sort(
    (a, b) =>
      calcDistanceKm(P2C_CENTER.lat, P2C_CENTER.lng, a.lat, a.lng) -
      calcDistanceKm(P2C_CENTER.lat, P2C_CENTER.lng, b.lat, b.lng)
  );

  const nearby = deduped.filter(
    (item) => calcDistanceKm(P2C_CENTER.lat, P2C_CENTER.lng, item.lat, item.lng) <= 60
  );
  const finalResults = nearby.length > 0 ? nearby : deduped;

  return NextResponse.json({ results: finalResults.slice(0, 6) });
}
