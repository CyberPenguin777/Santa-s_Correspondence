import { NextResponse } from "next/server";
import { checkRateLimit, extractClientIp } from "@/lib/rateLimit";
import type { GeocodeResult } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_CACHE_ENTRIES = 256;
const geocodeCache = new Map<string, GeocodeResult[]>();

function cacheSet(key: string, value: GeocodeResult[]): void {
  if (geocodeCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = geocodeCache.keys().next().value;
    if (oldest) geocodeCache.delete(oldest);
  }
  geocodeCache.set(key, value);
}

function formatReverseCity(address: Record<string, unknown> | undefined, fallback: string): string {
  if (!address) return fallback.split(",").slice(0, 2).join(", ").trim();
  const locality =
    (typeof address.city === "string" && address.city) ||
    (typeof address.town === "string" && address.town) ||
    (typeof address.village === "string" && address.village) ||
    (typeof address.municipality === "string" && address.municipality) ||
    (typeof address.county === "string" && address.county) ||
    "";
  const region =
    (typeof address.state === "string" && address.state) ||
    (typeof address.country === "string" && address.country) ||
    "";

  if (locality && region && locality !== region) {
    return `${locality}, ${region}`;
  }
  if (locality) return locality;
  if (region) return region;
  return fallback.split(",").slice(0, 2).join(", ").trim() || "Tu ciudad";
}

export async function GET(request: Request) {
  const ip = extractClientIp(request);
  const limit = checkRateLimit(`geocode:${ip}`, 15);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Demasiadas consultas de ubicación seguidas. Espera unos segundos." },
      {
        status: 429,
        headers: {
          "Retry-After": String(limit.retryAfterSec),
          "X-Content-Type-Options": "nosniff",
        },
      }
    );
  }

  const { searchParams } = new URL(request.url);
  const latParam = searchParams.get("lat");
  const lonParam = searchParams.get("lon");

  if (latParam !== null && lonParam !== null) {
    const lat = Number(latParam);
    const lon = Number(lonParam);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      return NextResponse.json(
        { error: "Las coordenadas proporcionadas no son válidas." },
        { status: 400, headers: { "X-Content-Type-Options": "nosniff" } }
      );
    }

    const cacheKey = `rev:${lat.toFixed(3)},${lon.toFixed(3)}`;
    const cached = geocodeCache.get(cacheKey);
    if (cached && cached.length > 0) {
      return NextResponse.json(cached[0], {
        status: 200,
        headers: {
          "Cache-Control": "public, max-age=3600",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const url = new URL("https://nominatim.openstreetmap.org/reverse");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("lat", lat.toFixed(5));
    url.searchParams.set("lon", lon.toFixed(5));
    url.searchParams.set("zoom", "10");

    try {
      const upstream = await fetch(url.toString(), {
        headers: {
          "User-Agent": "LaCorrespondenciaDeSanta/1.0 (https://github.com/CyberPenguin777)",
          "Accept-Language": "es,en;q=0.8",
        },
        signal: AbortSignal.timeout(8000),
      });

      if (!upstream.ok) {
        throw new Error(`Nominatim HTTP ${upstream.status}`);
      }

      const payload = (await upstream.json()) as {
        display_name?: unknown;
        address?: Record<string, unknown>;
      };

      const displayName = typeof payload.display_name === "string" ? payload.display_name : "";
      const ciudad = formatReverseCity(payload.address, displayName);
      const result: GeocodeResult = {
        ciudad,
        displayName: displayName || ciudad,
        lat: Number(lat.toFixed(5)),
        lon: Number(lon.toFixed(5)),
      };

      cacheSet(cacheKey, [result]);
      return NextResponse.json(result, {
        status: 200,
        headers: {
          "Cache-Control": "public, max-age=3600",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch {
      return NextResponse.json(
        { error: "No fue posible determinar tu ciudad en este momento." },
        { status: 503, headers: { "X-Content-Type-Options": "nosniff" } }
      );
    }
  }

  const rawQuery = searchParams.get("q") || "";
  const normalized = rawQuery.trim().toLowerCase().replace(/\s+/g, " ");
  if (normalized.length < 2 || normalized.length > 120) {
    return NextResponse.json(
      { error: "Escribe entre 2 y 120 caracteres para buscar una ciudad." },
      { status: 400, headers: { "X-Content-Type-Options": "nosniff" } }
    );
  }

  const cacheKey = `search:${normalized}`;
  const cached = geocodeCache.get(cacheKey);
  if (cached) {
    return NextResponse.json(
      { results: cached },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, max-age=3600",
          "X-Content-Type-Options": "nosniff",
        },
      }
    );
  }

  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", "5");
  url.searchParams.set("q", normalized);

  try {
    const upstream = await fetch(url.toString(), {
      headers: {
        "User-Agent": "LaCorrespondenciaDeSanta/1.0 (https://github.com/CyberPenguin777)",
        "Accept-Language": "es,en;q=0.8",
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!upstream.ok) {
      throw new Error(`Nominatim HTTP ${upstream.status}`);
    }

    const payload = (await upstream.json()) as {
      display_name?: unknown;
      lat?: unknown;
      lon?: unknown;
    }[];

    const results: GeocodeResult[] = [];
    for (const item of payload) {
      const lat = Number(item.lat);
      const lon = Number(item.lon);
      const displayName = typeof item.display_name === "string" ? item.display_name : "";
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || !displayName) continue;
      const shortCity = displayName.split(",").slice(0, 2).join(", ").trim();
      results.push({
        ciudad: shortCity,
        displayName,
        lat: Number(lat.toFixed(5)),
        lon: Number(lon.toFixed(5)),
      });
    }

    cacheSet(cacheKey, results);
    return NextResponse.json(
      { results },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, max-age=3600",
          "X-Content-Type-Options": "nosniff",
        },
      }
    );
  } catch {
    return NextResponse.json(
      { error: "El servicio de búsqueda de ciudades no está disponible temporalmente." },
      { status: 503, headers: { "X-Content-Type-Options": "nosniff" } }
    );
  }
}
