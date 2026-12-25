import { NextRequest, NextResponse } from "next/server";
import { CORRIDOR_POIS, P2C_CENTER, calcDistanceKm } from "@/lib/shelters";
import { checkIpRateLimit } from "@/lib/submission-guard";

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

const ABBREV_MAP: Record<string, string> = {
  msjd: "masjid",
  masjd: "masjid",
  msjid: "masjid",
  mushola: "musholla",
  musola: "musholla",
  perum: "perumahan",
  jl: "jalan",
  jln: "jalan",
  kel: "kelurahan",
  kec: "kecamatan",
  vni: "vila nusa indah",
  pgp: "pondok gede permai",
  pml: "pondok mitra lestari",
  kp: "kampung",
};

const CORRIDOR_VOCAB = [
  "masjid",
  "musholla",
  "baiturrahman",
  "muhajirin",
  "ikhlas",
  "alfalah",
  "agung",
  "kantor",
  "kelurahan",
  "kecamatan",
  "desa",
  "lapangan",
  "taman",
  "perumahan",
  "vila",
  "nusa",
  "indah",
  "pondok",
  "gede",
  "permai",
  "mitra",
  "lestari",
  "kemang",
  "pratama",
  "jatiasih",
  "jatirasa",
  "jatimekar",
  "jatiluhur",
  "jatiwarna",
  "jatibening",
  "bojongkulur",
  "gunung",
  "putri",
  "cileungsi",
  "cikeas",
  "bekasi",
  "bogor",
  "cibubur",
  "kota",
  "wisata",
  "rawalumbu",
  "bantargebang",
  "babelan",
  "pekayon",
  "narogong",
  "cikunir",
  "jakasetia",
  "galaxy",
  "margahayu",
  "teluk",
  "pucung",
  "kebalen",
  "bumi",
  "mutiara",
  "mahkota",
  "pesona",
  "metropolitan",
  "ciangsana",
  "kranggan",
];

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
}

function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (b.includes(a) || a.includes(b)) {
    return Math.min(a.length, b.length) / Math.max(a.length, b.length) + 0.15;
  }
  const maxLen = Math.max(a.length, b.length);
  return 1 - levenshtein(a, b) / maxLen;
}

function normalizeAndCorrectQuery(raw: string): string {
  const words = raw
    .toLowerCase()
    .split(/[\s,./-]+/)
    .map((w) => w.replace(/[^a-z0-9]/g, ""))
    .filter(Boolean);

  const corrected = words.map((w) => {
    if (ABBREV_MAP[w]) return ABBREV_MAP[w];
    if (w.length < 4) return w;
    let bestWord = w;
    let bestDist = Infinity;
    for (const vocab of CORRIDOR_VOCAB) {
      if (Math.abs(vocab.length - w.length) > 2) continue;
      const d = levenshtein(w, vocab);
      if (d < bestDist) {
        bestDist = d;
        bestWord = vocab;
      }
    }
    const maxAllowed = w.length >= 7 ? 2 : 1;
    return bestDist <= maxAllowed ? bestWord : w;
  });

  return corrected.join(" ");
}

async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  headers?: Record<string, string>
) {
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

async function queryProviders(queryText: string, timeoutMs = 3200): Promise<GeocodeItem[]> {
  const arcgisUrl =
    `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates` +
    `?SingleLine=${encodeURIComponent(queryText)}` +
    `&countryCode=IDN&location=${P2C_CENTER.lng},${P2C_CENTER.lat}&f=json&maxLocations=6&outFields=PlaceName,Place_addr`;

  const photonUrl =
    `https://photon.komoot.io/api/?q=${encodeURIComponent(queryText)}` +
    `&lat=${P2C_CENTER.lat}&lon=${P2C_CENTER.lng}&limit=6`;

  const nomUrl =
    `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=id&limit=5&accept-language=id` +
    `&viewbox=106.75,-6.15,107.15,-6.45&q=${encodeURIComponent(queryText)}`;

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

export async function GET(request: NextRequest) {
  const rl = checkIpRateLimit(request, "geocode", 30, 60);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Terlalu banyak permintaan pencarian lokasi. Coba lagi sebentar.", results: [] },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim().slice(0, 120);
  if (!q) {
    return NextResponse.json({ results: [] });
  }

  const correctedQuery = normalizeAndCorrectQuery(q);
  const queryTokens = correctedQuery
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));

  // Fuzzy match against local CORRIDOR_POIS (handles typos & abbreviations)
  const scoredLocal = CORRIDOR_POIS.map((poi) => {
    const hay = `${poi.name} ${poi.area}`.toLowerCase();
    const hayWords = hay.split(/[\s,()/-]+/).filter((w) => w.length >= 3);

    let score = 0;
    for (const token of queryTokens) {
      if (hay.includes(token)) {
        score += 1;
        continue;
      }
      let bestSim = 0;
      for (const hw of hayWords) {
        const sim = similarity(token, hw);
        if (sim > bestSim) bestSim = sim;
      }
      if (bestSim >= 0.72) {
        score += bestSim * 0.85;
      }
    }
    return { poi, score };
  })
    .filter((x) => x.score >= 0.7)
    .sort((a, b) => b.score - a.score);

  const localMatches: GeocodeItem[] = scoredLocal.map(({ poi }) => ({
    displayName: `${poi.name}, ${poi.area}`,
    shortName: poi.name,
    source: "Koridor P2C",
    lat: poi.lat,
    lng: poi.lng,
  }));

  // Primary remote query (use corrected query if typos/abbreviations were fixed, else original)
  const primaryQuery = correctedQuery !== q.toLowerCase() ? correctedQuery : q;
  let remoteItems = await queryProviders(primaryQuery, 2500);

  // Single bounded fallback round: strip block/number tokens and try Bekasi & Bogor context in parallel
  if (remoteItems.length === 0) {
    const cleaned = correctedQuery
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !STOP_WORDS.has(w) && !/^\d+[a-z]?$/.test(w))
      .join(" ");

    const candidates = new Set<string>();
    if (cleaned && cleaned !== primaryQuery.toLowerCase()) {
      candidates.add(cleaned);
    }
    const baseForRegion = cleaned || primaryQuery;
    if (!/bekasi|bogor|cileungsi|cikeas|jatiasih/i.test(baseForRegion)) {
      candidates.add(`${baseForRegion} Bekasi`);
      candidates.add(`${baseForRegion} Bogor`);
    }

    if (candidates.size > 0) {
      const batches = await Promise.allSettled(
        Array.from(candidates)
          .slice(0, 3)
          .map((cand) => queryProviders(cand, 2200))
      );
      for (const b of batches) {
        if (b.status === "fulfilled") {
          remoteItems.push(...b.value);
        }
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
