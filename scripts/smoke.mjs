/**
 * Live deployment / local production smoke test for VayuPariwar.
 * Verifies security headers on GET /, truthful live AQI payload on GET /api/aqi?city=Pune,
 * and strict 400 validation on GET /api/aqi?city=.
 */

const DEFAULT_SMOKE_URL = "https://vayupariwar-65216244490.asia-south1.run.app";
const BASE_URL = (process.env.SMOKE_URL || DEFAULT_SMOKE_URL).replace(/\/+$/, "");
const TIMEOUT_MS = 10_000;

async function fetchWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: { accept: "application/json, text/html;q=0.9" },
    });
  } finally {
    clearTimeout(timer);
  }
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function runSmokeTests() {
  process.stdout.write(`[smoke] Target URL: ${BASE_URL}\n`);

  // 1. GET / — HTTP 200 + security headers + no x-powered-by
  const rootRes = await fetchWithTimeout(`${BASE_URL}/`);
  assert(
    rootRes.status === 200,
    `GET / expected status 200, got ${rootRes.status}`
  );

  const xContentType = rootRes.headers.get("x-content-type-options") || "";
  assert(
    xContentType.toLowerCase() === "nosniff",
    `GET / expected x-content-type-options: nosniff, got "${xContentType}"`
  );

  const xFrame = rootRes.headers.get("x-frame-options") || "";
  assert(
    xFrame.toUpperCase() === "DENY",
    `GET / expected x-frame-options: DENY, got "${xFrame}"`
  );

  assert(
    Boolean(rootRes.headers.get("referrer-policy")),
    "GET / missing referrer-policy header"
  );
  assert(
    Boolean(rootRes.headers.get("content-security-policy")),
    "GET / missing content-security-policy header"
  );
  assert(
    Boolean(rootRes.headers.get("strict-transport-security")),
    "GET / missing strict-transport-security header"
  );
  assert(
    Boolean(rootRes.headers.get("permissions-policy")),
    "GET / missing permissions-policy header"
  );
  assert(
    !rootRes.headers.has("x-powered-by"),
    `GET / must not expose x-powered-by header (got "${rootRes.headers.get("x-powered-by")}")`
  );
  process.stdout.write("[smoke] PASS 1/3: GET / security headers verified\n");

  // 2. GET /api/aqi?city=Pune — HTTP 200 + cache-control: no-store + valid JSON payload
  const aqiRes = await fetchWithTimeout(`${BASE_URL}/api/aqi?city=Pune`);
  assert(
    aqiRes.status === 200,
    `GET /api/aqi?city=Pune expected status 200, got ${aqiRes.status}`
  );

  const cacheControl = aqiRes.headers.get("cache-control") || "";
  assert(
    cacheControl.toLowerCase().includes("no-store"),
    `GET /api/aqi?city=Pune expected cache-control to contain "no-store", got "${cacheControl}"`
  );

  const aqiData = await aqiRes.json();
  const hasNaqi =
    typeof aqiData?.naqi === "number" ||
    typeof aqiData?.naqi?.aqi === "number";
  const category = aqiData?.category ?? aqiData?.naqi?.category;
  const stationName = aqiData?.stationName;
  const hourlyForecast = aqiData?.hourlyForecast ?? aqiData?.hourly;

  assert(hasNaqi, "GET /api/aqi?city=Pune missing numeric naqi field");
  assert(
    typeof category === "string" && category.length > 0,
    "GET /api/aqi?city=Pune missing category field"
  );
  assert(
    typeof stationName === "string" && stationName.length > 0,
    "GET /api/aqi?city=Pune missing stationName field"
  );
  assert(
    Array.isArray(hourlyForecast) && hourlyForecast.length > 0,
    "GET /api/aqi?city=Pune missing hourlyForecast / hourly array"
  );
  process.stdout.write("[smoke] PASS 2/3: GET /api/aqi?city=Pune payload verified\n");

  // 3. GET /api/aqi?city= — HTTP 400 validation error
  const invalidRes = await fetchWithTimeout(`${BASE_URL}/api/aqi?city=`);
  assert(
    invalidRes.status === 400,
    `GET /api/aqi?city= expected status 400, got ${invalidRes.status}`
  );
  process.stdout.write("[smoke] PASS 3/3: GET /api/aqi?city= validation 400 verified\n");

  process.stdout.write("[smoke] All smoke checks passed.\n");
}

runSmokeTests().catch((err) => {
  process.stderr.write(
    `[smoke] FAILED: ${err instanceof Error ? err.message : String(err)}\n`
  );
  process.exit(1);
});
