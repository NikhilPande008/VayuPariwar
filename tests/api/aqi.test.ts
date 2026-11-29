import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/aqi/route";
import { aqiCache, TtlCache } from "@/lib/aqi/cache";
import {
  EXTERNAL_FETCH_TIMEOUT_MS,
  fetchWithTimeout,
} from "@/lib/aqi/fetchWithTimeout";
import { fetchOpenMeteoAirQuality } from "@/lib/aqi/openMeteoClient";
import {
  fetchWaqiStation,
  usAqiToPm10UgM3,
  usAqiToPm25UgM3,
} from "@/lib/aqi/waqiClient";
import {
  aqiRateLimiter,
  getClientIp,
  IpRateLimiter,
} from "@/lib/validation/rateLimit";

function makeOpenMeteoPayload() {
  const times = Array.from(
    { length: 24 },
    (_, h) => `2026-11-22T${String(h).padStart(2, "0")}:00`
  );
  const pm25 = [
    180, 175, 170, 165, 190, 220, 240, 230, 190, 150, 125, 105, 92, 85, 78, 80,
    88, 110, 140, 165, 185, 195, 200, 190,
  ];
  const pm10 = pm25.map((v) => v * 1.4);

  return {
    current: {
      time: "2026-11-22T12:00",
      pm2_5: 145,
      pm10: 210,
      nitrogen_dioxide: 42,
      ozone: 35,
      carbon_monoxide: 1500, // 1500 ug/m3 -> 1.5 mg/m3
    },
    hourly: {
      time: times,
      pm2_5: pm25,
      pm10,
    },
  };
}

function makeFreshWaqiPayload() {
  return {
    status: "ok",
    data: {
      city: { name: "Anand Vihar, Delhi, India (CPCB)" },
      time: { iso: new Date(Date.now() - 15 * 60 * 1000).toISOString() },
      iaqi: {
        pm25: { v: 260 },
        pm10: { v: 180 },
        no2: { v: 55 },
      },
    },
  };
}

describe("GET /api/aqi — Live Data Layer & Resilience", () => {
  const originalToken = process.env.WAQI_TOKEN;

  beforeEach(() => {
    aqiCache.clear();
    aqiRateLimiter.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env.WAQI_TOKEN = originalToken;
    vi.unstubAllGlobals();
  });

  it("returns 400 when neither city nor lat/lon are provided, or coordinates are out of range", async () => {
    const res1 = await GET(new NextRequest("http://localhost:3000/api/aqi"));
    expect(res1.status).toBe(400);
    expect((await res1.json()).code).toBe("VALIDATION_ERROR");

    const res2 = await GET(
      new NextRequest("http://localhost:3000/api/aqi?lat=120&lon=77.2")
    );
    expect(res2.status).toBe(400);

    const res3 = await GET(
      new NextRequest("http://localhost:3000/api/aqi?lat=28.6&lon=-200")
    );
    expect(res3.status).toBe(400);
  });

  it("enforces AbortController timeout on slow external fetches", async () => {
    const slowFetch = vi.fn(
      (_url: string | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("Aborted");
            err.name = "AbortError";
            reject(err);
          });
        })
    );
    vi.stubGlobal("fetch", slowFetch);

    await expect(
      fetchWithTimeout("https://example.com/slow", 25)
    ).rejects.toThrow("Aborted");

    const waqiRes = await fetchWaqiStation(
      28.6,
      77.2,
      "valid-token",
      Date.now(),
      25
    );
    expect(waqiRes).toBeNull();
  });

  it("uses primary WAQI CPCB station when fresh and caches for 15 min", async () => {
    process.env.WAQI_TOKEN = "test-waqi-token";

    const fetchMock = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.includes("api.waqi.info")) {
        return new Response(JSON.stringify(makeFreshWaqiPayload()), {
          status: 200,
        });
      }
      return new Response(JSON.stringify(makeOpenMeteoPayload()), {
        status: 200,
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const res1 = await GET(
      new NextRequest("http://localhost:3000/api/aqi?city=delhi")
    );
    expect(res1.status).toBe(200);
    expect(res1.headers.get("X-Cache")).toBe("MISS");

    const data1 = await res1.json();
    expect(data1.sourceType).toBe("cpcb_waqi");
    expect(data1.stationName).toBe("Anand Vihar, Delhi, India (CPCB)");
    expect(data1.naqi.aqi).toBeGreaterThan(300);
    expect(data1.safeWindow.bestWindow.startHour).toBe(13);
    expect(data1.pollutants.co).toBe(1.5); // Converted from 1500 ug/m3
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const res2 = await GET(
      new NextRequest("http://localhost:3000/api/aqi?city=delhi")
    );
    expect(res2.status).toBe(200);
    expect(res2.headers.get("X-Cache")).toBe("HIT");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("falls back truthfully to Open-Meteo on WAQI HTTP 429, 500, empty pollutants, or stale timestamp (>3h)", async () => {
    process.env.WAQI_TOKEN = "test-waqi-token";

    const scenarios: { name: string; city: string; waqiResponse: () => Response }[] = [
      {
        name: "HTTP 429",
        city: "pune",
        waqiResponse: () => new Response("Too Many Requests", { status: 429 }),
      },
      {
        name: "HTTP 500",
        city: "mumbai",
        waqiResponse: () => new Response("Server Error", { status: 500 }),
      },
      {
        name: "Empty pollutants",
        city: "kolkata",
        waqiResponse: () =>
          new Response(
            JSON.stringify({
              status: "ok",
              data: {
                city: { name: "Empty Station" },
                time: { iso: new Date().toISOString() },
                iaqi: {},
              },
            }),
            { status: 200 }
          ),
      },
      {
        name: "Stale >3h",
        city: "lucknow",
        waqiResponse: () =>
          new Response(
            JSON.stringify({
              status: "ok",
              data: {
                city: { name: "Stale Station" },
                time: {
                  iso: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString(),
                },
                iaqi: { pm25: { v: 150 } },
              },
            }),
            { status: 200 }
          ),
      },
    ];

    for (const scenario of scenarios) {
      const fetchMock = vi.fn(async (input: string | URL) => {
        const url = String(input);
        if (url.includes("api.waqi.info")) {
          return scenario.waqiResponse();
        }
        return new Response(JSON.stringify(makeOpenMeteoPayload()), {
          status: 200,
        });
      });
      vi.stubGlobal("fetch", fetchMock);

      const res = await GET(
        new NextRequest(`http://localhost:3000/api/aqi?city=${scenario.city}`)
      );
      expect(res.status, scenario.name).toBe(200);
      const data = await res.json();
      expect(data.sourceType, scenario.name).toBe("fallback_model");
      expect(data.sourceLabel, scenario.name).toBe("Fallback: Open-Meteo Model");
      expect(data.pollutants.co, scenario.name).toBe(1.5);
    }
  });

  it("returns HTTP 503 with structured error when BOTH primary and fallback fail (zero fake AQI)", async () => {
    process.env.WAQI_TOKEN = "test-waqi-token";

    const fetchMock = vi.fn(async () => {
      throw new Error("Network unreachable");
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await GET(
      new NextRequest("http://localhost:3000/api/aqi?city=bengaluru")
    );
    expect(res.status).toBe(503);

    const data = await res.json();
    expect(data.code).toBe("AQI_SOURCES_UNAVAILABLE");
    expect(data.naqi).toBeUndefined();
  });

  it("bounds IpRateLimiter memory growth and enforces 429 on /api/aqi abuse", async () => {
    const bounded = new IpRateLimiter(5, 60_000, 3);
    bounded.check("10.0.0.1", 1000);
    bounded.check("10.0.0.2", 1000);
    bounded.check("10.0.0.3", 1000);
    bounded.check("10.0.0.4", 1000);
    expect(bounded.size()).toBeLessThanOrEqual(3);

    const ip = "203.0.113.55";
    for (let i = 0; i < 60; i += 1) {
      aqiRateLimiter.check(ip);
    }
    const res429 = await GET(
      new NextRequest("http://localhost:3000/api/aqi?city=delhi", {
        headers: { "x-forwarded-for": ip },
      })
    );
    expect(res429.status).toBe(429);
    expect(res429.headers.get("Retry-After")).toBeTruthy();
  });

  it("covers TtlCache expiry/eviction, IpRateLimiter window pruning, client IP headers, and WAQI/Open-Meteo edge cases", async () => {
    expect(EXTERNAL_FETCH_TIMEOUT_MS).toBe(5000);
    expect(usAqiToPm25UgM3(25)).toBe(6);
    expect(usAqiToPm25UgM3(450)).toBeGreaterThan(350);
    expect(usAqiToPm10UgM3(40)).toBe(43.2);
    expect(usAqiToPm10UgM3(450)).toBeGreaterThan(505);

    // TtlCache expiry, eviction, and size()
    const miniCache = new TtlCache<string>(1000, 2);
    miniCache.set("k1", "v1", 1000, 100);
    miniCache.set("k2", "v2", 1000, 200);
    expect(miniCache.size()).toBe(2);
    miniCache.set("k3", "v3", 1000, 300);
    expect(miniCache.size()).toBe(2);
    expect(miniCache.get("k1", 350)).toBeUndefined();
    expect(miniCache.get("k2", 1500)).toBeUndefined(); // expired

    // IpRateLimiter expired key pruning and getClientIp fallbacks
    const prunable = new IpRateLimiter(3, 1000, 2);
    prunable.check("1.1.1.1", 100);
    prunable.check("2.2.2.2", 200);
    prunable.check("3.3.3.3", 2000); // prunes expired 1.1.1.1 & 2.2.2.2
    expect(prunable.size()).toBe(1);

    const spoofedFwdReq = new NextRequest("http://localhost:3000/api/aqi", {
      headers: { "x-forwarded-for": "10.9.9.9, 203.0.113.88" },
    });
    expect(getClientIp(spoofedFwdReq)).toBe("203.0.113.88");

    const realIpReq = new NextRequest("http://localhost:3000/api/aqi", {
      headers: { "x-real-ip": " 198.51.100.9 " },
    });
    expect(getClientIp(realIpReq)).toBe("198.51.100.9");
    expect(getClientIp(new NextRequest("http://localhost:3000/api/aqi"))).toBe(
      "local"
    );

    // Unknown city without coordinates -> 400 UNKNOWN_CITY
    const unknownCityRes = await GET(
      new NextRequest("http://localhost:3000/api/aqi?city=Atlantis")
    );
    expect(unknownCityRes.status).toBe(400);
    expect((await unknownCityRes.json()).code).toBe("UNKNOWN_CITY");

    // WAQI missing token returns null immediately
    expect(await fetchWaqiStation(28.6, 77.2, "")).toBeNull();

    // WAQI status !== "ok" returns null
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ status: "error" }), { status: 200 }))
    );
    expect(await fetchWaqiStation(28.6, 77.2, "token")).toBeNull();

    // Open-Meteo HTTP 500, malformed schema, and all-null hourly array throw cleanly
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("Error", { status: 502 }))
    );
    await expect(fetchOpenMeteoAirQuality(28.6, 77.2)).rejects.toThrow(/HTTP 502/);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ bad: true }), { status: 200 }))
    );
    await expect(fetchOpenMeteoAirQuality(28.6, 77.2)).rejects.toThrow(/schema/);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            current: { time: "2026-11-22T12:00Z", pm2_5: 50 },
            hourly: { time: ["2026-11-22T00:00"], pm2_5: [null] },
          }),
          { status: 200 }
        )
      )
    );
    await expect(fetchOpenMeteoAirQuality(28.6, 77.2)).rejects.toThrow(
      /no valid hourly/
    );
  });

  it("handles FORECAST_UNAVAILABLE (503), NO_VALID_POLLUTANTS (503), and preserves caller city label on coordinate cache HIT", async () => {
    process.env.WAQI_TOKEN = "test-waqi-token";

    // 1. WAQI succeeds but Open-Meteo fails -> 503 FORECAST_UNAVAILABLE
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        if (String(input).includes("api.waqi.info")) {
          return new Response(JSON.stringify(makeFreshWaqiPayload()), {
            status: 200,
          });
        }
        return new Response("Down", { status: 503 });
      })
    );
    const forecastDown = await GET(
      new NextRequest("http://localhost:3000/api/aqi?city=gurugram")
    );
    expect(forecastDown.status).toBe(503);
    expect((await forecastDown.json()).code).toBe("FORECAST_UNAVAILABLE");

    // 2. WAQI disabled + Open-Meteo current pollutants all null -> 503 NO_VALID_POLLUTANTS
    process.env.WAQI_TOKEN = "";
    const nullCurrentPayload = {
      ...makeOpenMeteoPayload(),
      current: {
        time: "2026-11-22T12:00",
        pm2_5: null,
        pm10: null,
        nitrogen_dioxide: null,
        ozone: null,
        carbon_monoxide: null,
      },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(nullCurrentPayload), { status: 200 }))
    );
    const noPollutants = await GET(
      new NextRequest("http://localhost:3000/api/aqi?city=noida")
    );
    expect(noPollutants.status).toBe(503);
    expect((await noPollutants.json()).code).toBe("NO_VALID_POLLUTANTS");

    // 3. Cross-caller coordinate cache HIT projects caller's city name (never leaks Current Location into Delhi)
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(makeOpenMeteoPayload()), { status: 200 }))
    );
    const geoRes = await GET(
      new NextRequest(
        "http://localhost:3000/api/aqi?lat=28.6139&lon=77.209&city=Current%20Location"
      )
    );
    expect(geoRes.status).toBe(200);
    expect((await geoRes.json()).city).toBe("Current Location");

    const delhiHit = await GET(
      new NextRequest("http://localhost:3000/api/aqi?city=delhi")
    );
    expect(delhiHit.headers.get("X-Cache")).toBe("HIT");
    const delhiBody = await delhiHit.json();
    expect(delhiBody.city).toBe("Delhi");
    expect(delhiBody.stationName).toBe("Delhi (Open-Meteo Air Quality Model)");
  });
});
