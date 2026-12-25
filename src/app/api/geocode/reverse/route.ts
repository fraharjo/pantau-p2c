import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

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

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json({ error: "Koordinat tidak valid" }, { status: 400 });
  }

  const nomUrl =
    `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}` +
    `&zoom=18&addressdetails=1&accept-language=id`;
  const arcgisUrl =
    `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/reverseGeocode` +
    `?location=${lng},${lat}&f=json`;

  const [nomRes, arcgisRes] = await Promise.allSettled([
    fetchWithTimeout(nomUrl, 3000, {
      "User-Agent": "SiagaP2C/1.0 (https://siaga-p2c.vercel.app)",
    }),
    fetchWithTimeout(arcgisUrl, 3000),
  ]);

  let objectName = "";
  let areaName = "";
  let displayName = "";

  if (nomRes.status === "fulfilled" && nomRes.value.ok) {
    try {
      const data = (await nomRes.value.json()) as {
        name?: string;
        display_name?: string;
        address?: {
          amenity?: string;
          building?: string;
          mosque?: string;
          school?: string;
          place_of_worship?: string;
          road?: string;
          residential?: string;
          neighbourhood?: string;
          hamlet?: string;
          suburb?: string;
          village?: string;
          town?: string;
          city_district?: string;
          city?: string;
          county?: string;
        };
      };
      const a = data.address ?? {};
      const poiCandidate =
        data.name?.trim() ||
        a.amenity ||
        a.place_of_worship ||
        a.mosque ||
        a.school ||
        a.building ||
        "";

      const complexOrSuburb =
        a.residential || a.neighbourhood || a.hamlet || a.suburb || a.village || "";
      const districtOrCity = a.city_district || a.town || a.city || a.county || "";

      const areaParts = [complexOrSuburb, districtOrCity].filter(
        (v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx
      );
      areaName = areaParts.join(", ");

      if (poiCandidate) {
        objectName = poiCandidate;
      } else if (a.road) {
        objectName = complexOrSuburb ? `${a.road}, ${complexOrSuburb}` : a.road;
      } else if (areaName) {
        objectName = areaName;
      }

      if (!areaName && data.display_name) {
        areaName = data.display_name.split(",").slice(0, 2).join(", ").trim();
      }
      displayName = data.display_name || areaName || objectName;
    } catch {
      // Fall through to ArcGIS fallback
    }
  }

  if ((!objectName || !areaName) && arcgisRes.status === "fulfilled" && arcgisRes.value.ok) {
    try {
      const data = (await arcgisRes.value.json()) as {
        address?: {
          PlaceName?: string;
          Address?: string;
          Neighborhood?: string;
          District?: string;
          City?: string;
          Subregion?: string;
          Match_addr?: string;
        };
      };
      const a = data.address ?? {};
      if (!objectName) {
        objectName = a.PlaceName?.trim() || a.Address?.trim() || a.Neighborhood?.trim() || "";
      }
      if (!areaName) {
        const parts = [
          a.Neighborhood || a.District,
          a.City || a.Subregion,
        ].filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx);
        areaName = parts.join(", ") || a.Match_addr || "";
      }
      if (!displayName) {
        displayName = a.Match_addr || areaName || objectName;
      }
    } catch {
      // Ignore malformed response
    }
  }

  return NextResponse.json({
    objectName: objectName || areaName || "",
    areaName: areaName || objectName || "",
    displayName: displayName || "",
  });
}
