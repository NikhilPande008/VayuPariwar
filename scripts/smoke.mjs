/**
 * Live deployment / local production smoke test for VayuPariwar.
 * Verifies security headers on GET /, truthful live AqiApiResponse schema on GET /api/aqi?city=Pune,
 * and typed HTTP 400 VALIDATION_ERROR envelope on GET /api/aqi?city=.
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

  for (const headerName of [
    "referrer-policy",
    "content-security-policy",
    "strict-transport-security",
    "permissions-policy",
  ]) {
    assert(
      Boolean(rootRes.headers.get(headerName)),
      `GET / missing ${headerName} header`
    );
  }
  assert(
    !rootRes.headers.has("x-powered-by"),
    `GET / must not expose x-powered-by header (got "${rootRes.headers.get("x-powered-by")}")`
  );
  process.stdout.write("[smoke] PASS 1/3: GET / security headers verified\n");

  // 2. GET /api/aqi?city=Pune — HTTP 200 + cache-control: no-store + strict AqiApiResponse contract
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
  assert(
    typeof aqiData?.naqi?.aqi === "number",
    "GET /api/aqi?city=Pune missing numeric naqi.aqi field"
  );
  assert(
    typeof aqiData?.naqi?.category === "string" &&
      aqiData.naqi.category.length > 0,
    "GET /api/aqi?city=Pune missing naqi.category field"
  );
  assert(
    typeof aqiData?.stationName === "string" && aqiData.stationName.length > 0,
    "GET /api/aqi?city=Pune missing stationName field"
  );
  assert(
    Array.isArray(aqiData?.hourly) && aqiData.hourly.length > 0,
    "GET /api/aqi?city=Pune missing hourly forecast array"
  );
  process.stdout.write("[smoke] PASS 2/3: GET /api/aqi?city=Pune contract verified\n");

  // 3. GET /api/aqi?city= — HTTP 400 validation error
  const invalidRes = await fetchWithTimeout(`${BASE_URL}/api/aqi?city=`);
  assert(
    invalidRes.status === 400,
    `GET /api/aqi?city= expected status 400, got ${invalidRes.status}`
  );
  const invalidBody = await invalidRes.json();
  assert(
    typeof invalidBody?.error === "string" && invalidBody.error.length > 0,
    "GET /api/aqi?city= expected structured error message"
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
