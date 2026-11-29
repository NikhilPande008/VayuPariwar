/**
 * GET /api/aqi — Fetches live Indian CPCB/WAQI station readings and Open-Meteo hourly forecasts,
 * applies 15-minute coordinate-rounded TTL caching, and computes deterministic CPCB NAQI + Safe Window.
 */
import { NextRequest, NextResponse } from "next/server";
import type { AqiApiResponse } from "@/types";
import { aqiCache } from "@/lib/aqi/cache";
import { findCityByIdOrName, INDIAN_CITIES } from "@/lib/aqi/cities";
import { fetchOpenMeteoAirQuality } from "@/lib/aqi/openMeteoClient";
import { fetchWaqiStation } from "@/lib/aqi/waqiClient";
import { calculateNaqiSafe } from "@/lib/engine/naqi";
import { detectSafeWindow } from "@/lib/engine/safeWindow";
import { aqiRateLimiter, getClientIp } from "@/lib/validation/rateLimit";
import { aqiQuerySchema } from "@/lib/validation/schemas";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
} as const;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const clientIp = getClientIp(request);
  const limit = aqiRateLimiter.check(clientIp);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: "Too many AQI requests. Please retry shortly.",
        code: "RATE_LIMIT_EXCEEDED",
      },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(Math.ceil(limit.resetInMs / 1000)),
        },
      }
    );
  }

  const { searchParams } = new URL(request.url);
  const rawQuery = {
    city: searchParams.get("city") ?? undefined,
    lat: searchParams.get("lat") ?? undefined,
    lon: searchParams.get("lon") ?? undefined,
  };

  const parsed = aqiQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid query parameters.",
        code: "VALIDATION_ERROR",
        details: parsed.error.flatten().fieldErrors,
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  let lat = parsed.data.lat;
  let lon = parsed.data.lon;
  let cityName = parsed.data.city ?? "Current Location";

  if (parsed.data.city) {
    const matched = findCityByIdOrName(parsed.data.city);
    if (matched) {
      cityName = matched.name;
      lat = lat ?? matched.lat;
      lon = lon ?? matched.lon;
    }
  }

  if (lat === undefined || lon === undefined) {
    return NextResponse.json(
      {
        error: `Unknown city "${parsed.data.city ?? ""}". Provide lat & lon coordinates or select one of: ${INDIAN_CITIES.map((c) => c.name).join(", ")}.`,
        code: "UNKNOWN_CITY",
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  // Round coordinates to 2 decimal places for 15-minute cache key
  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cached = aqiCache.get(cacheKey);
  if (cached) {
    const projectedCached: AqiApiResponse = {
      ...cached,
      city: cityName,
      ...(cached.sourceType === "fallback_model"
        ? { stationName: `${cityName} (Open-Meteo Air Quality Model)` }
        : {}),
    };
    return NextResponse.json(projectedCached, {
      status: 200,
      headers: { ...NO_STORE_HEADERS, "X-Cache": "HIT" },
    });
  }

  try {
    const [waqiResult, openMeteoResult] = await Promise.allSettled([
      fetchWaqiStation(lat, lon, process.env.WAQI_TOKEN),
      fetchOpenMeteoAirQuality(lat, lon),
    ]);

    const waqi =
      waqiResult.status === "fulfilled" ? waqiResult.value : null;
    const openMeteo =
      openMeteoResult.status === "fulfilled" ? openMeteoResult.value : null;

    if (!openMeteo && !waqi) {
      return NextResponse.json(
        {
          error:
            "Unable to fetch live air quality readings from CPCB/WAQI or Open-Meteo. Please retry shortly.",
          code: "AQI_SOURCES_UNAVAILABLE",
        },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    if (!openMeteo) {
      return NextResponse.json(
        {
          error:
            "Hourly forecast service (Open-Meteo) is temporarily unavailable. Please retry.",
          code: "FORECAST_UNAVAILABLE",
        },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    const usePrimary = waqi !== null;
    const pollutants = usePrimary
      ? {
          ...openMeteo.currentPollutants,
          ...waqi.pollutants,
        }
      : openMeteo.currentPollutants;

    const naqiOutcome = calculateNaqiSafe(pollutants);
    if (!naqiOutcome.ok) {
      return NextResponse.json(
        {
          error: naqiOutcome.error.message,
          code: naqiOutcome.error.code,
        },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    const naqi = naqiOutcome.result;
    const safeWindow = detectSafeWindow(openMeteo.hourly);

    const payload: AqiApiResponse = {
      city: cityName,
      lat: Math.round(lat * 10000) / 10000,
      lon: Math.round(lon * 10000) / 10000,
      stationName: usePrimary
        ? waqi.stationName
        : `${cityName} (Open-Meteo Air Quality Model)`,
      measuredAt: usePrimary ? waqi.measuredAt : openMeteo.measuredAt,
      sourceType: usePrimary ? "cpcb_waqi" : "fallback_model",
      sourceLabel: usePrimary
        ? "Live CPCB / WAQI Station"
        : "Fallback: Open-Meteo Model",
      pollutants,
      naqi,
      hourly: openMeteo.hourly,
      safeWindow,
    };

    aqiCache.set(cacheKey, payload);

    return NextResponse.json(payload, {
      status: 200,
      headers: { ...NO_STORE_HEADERS, "X-Cache": "MISS" },
    });
  } catch {
    return NextResponse.json(
      {
        error: "Unexpected error fetching live air quality data.",
        code: "AQI_INTERNAL_ERROR",
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
}
