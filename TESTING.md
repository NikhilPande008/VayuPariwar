# Testing Guide

VayuPariwar enforces a 3-layer automated verification strategy combining **Vitest** (unit, hook, API, and `vitest-axe` WCAG accessibility tests with full-repo V8 coverage), **Playwright** (deterministic E2E automation against the production build), and **Live Cloud Run Smoke Checks**.

## Running Tests
```bash
npm test -- --coverage   # Run all 9 Vitest suites (68 tests) with full-repo V8 coverage
npm run test:watch       # Interactive Vitest watch mode
npm run build && npx playwright test  # Run Playwright E2E suite against production server
npm run smoke            # Run live HTTP/header/schema smoke check against Cloud Run
```

## Layer 1 — Vitest Unit, Hook, API & Accessibility Suites (`9` files, `68` tests)
Coverage is measured across all `src/**/*.{ts,tsx}` (excluding only `src/types/**` and `src/app/layout.tsx`), achieving **`98.63%` lines, `97.41%` statements, `99.47%` functions, and `93.48%` branches** against enforced thresholds in `vitest.config.ts` (`lines: 95`, `statements: 95`, `functions: 95`, `branches: 90`):
- `tests/engine/naqi.test.ts` — All 6 CPCB NAQI categories, continuous decimal boundaries, CO `µg/m³ → mg/m³` conversion, Severe 500 cap, sensor sanitization, and particulate-aware `dataCompleteness`.
- `tests/engine/safeWindow.test.ts` — 3-hour waking-hours sliding window (`06:00–21:00`), flat curves, incomplete arrays, and invalid slot handling.
- `tests/engine/smogShift.test.ts` — Zero-toggle & zero-PM2.5 baselines, India CO2 emission factors, monotonicity, 0–95% bounds, and `RangeError` guards.
- `tests/api/aqi.test.ts` — Typed `VALIDATION_ERROR` / `UNKNOWN_CITY` 400 rejections, 5s `AbortController` timeout, 15-min coordinate-rounded caching with caller city projection, Open-Meteo fallback, `FORECAST_UNAVAILABLE` / `NO_VALID_POLLUTANTS` / `AQI_SOURCES_UNAVAILABLE` 503s, `TtlCache` eviction, rightmost `X-Forwarded-For` extraction, and `60 req/min` IP rate limiting.
- `tests/api/aiRoutes.test.ts` — Zod `VALIDATION_ERROR` & `INVALID_JSON` 400s, `16 KB` `PAYLOAD_TOO_LARGE` 413 guard, context-field & chat prompt-injection sanitization, normalized 30-min `/api/plan` caching, EN/HI briefings, 503 `AI_NOT_CONFIGURED` truthful errors, and `20 req/min` HTTP 429 + `Retry-After` rate limiting across `/api/plan`, `/api/briefing`, and `/api/chat`.
- `tests/ai/gemini.test.ts` — `GeminiConfigError`, `classifyGeminiError`, `withTimeout`, `parseJsonSafely`, `<verified_context>` & `<user_query>` prompt sandboxing, SDK response schema validation, and safe `toAiErrorResponse` masking.
- `tests/hooks/useVayuPariwar.test.ts` — Initial city load, `AbortController` race-condition cancellation on rapid city and profile switching, 503 error + Retry recovery, geolocation (success, unsupported, denial, and manual-switch race cancellation), non-JSON gateway fallback, and keyboard tab navigation.
- `tests/components/ui.test.tsx` — Truthful AQI/primary pollutant badges, household profile pills, instant SmogShift meters + AI explainer, Family Air Copilot Q&A, clipboard fallback + `aria-live`, and `vitest-axe` (`toHaveNoViolations()`) WCAG 2.1 AA audits across all tabs.
- `tests/components/controlsAndStates.test.tsx` — All 6 CPCB NAQI severity badges (`Good` through `Severe`) with `vitest-axe` audits, grouped `HouseholdProfileEditor` & `SmogShiftTogglesPanel` controls, `SafeWindowChart` tooltip formatters, direct & fallback clipboard paths, loading/error states, starter question chips, and Copilot input focus restoration.

## Layer 2 — Playwright End-to-End Automation (`tests/e2e/app.spec.ts` — `3` flows)
Runs Chromium against the standalone production server (`.next/standalone/server.js`) with deterministic API route interception:
1. Zero browser console errors, zero uncaught page errors, and zero CSP violations (`securitypolicyviolation`), plus production security header verification.
2. Live AQI badge rendering with station name, NAQI score, and severity label.
3. City switching (`Delhi` $\rightarrow$ `Pune`) updating the top context bar and plan cleanly.
4. Household profile pill toggling updating the Safe-Window Family Plan.
5. 3-tab navigation via both pointer clicks and keyboard arrows (`ArrowRight` / `ArrowLeft`).
6. Instant deterministic SmogShift PM2.5 (%) and CO2 (kg/day) recalculation on grouped toggle clicks.
7. Hindi WhatsApp briefing generation (`lang="hi"`) and clipboard copy status announcement.
8. Simulated `/api/aqi` HTTP `503` truthful error banner (zero dummy AQI values) and working `Retry Live Fetch` recovery.
9. Open-Meteo `Fallback: Open-Meteo Model` badge verification and partial `/api/plan` `503` recovery via `Retry Plan` while preserving the live 24-hour Safe-Window chart.

## Layer 3 — Live Deployment Smoke Test (`scripts/smoke.mjs`)
Verifies `GET /` security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Strict-Transport-Security`, `Permissions-Policy`, `Content-Security-Policy`, and absence of `X-Powered-By`), `GET /api/aqi?city=Pune` (`Cache-Control: no-store` + valid live NAQI/station/hourly payload), and `GET /api/aqi?city=` (`HTTP 400`).
