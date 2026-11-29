# VayuPariwar — Technical Architecture

## 1. System Architecture Overview
VayuPariwar uses a **Hybrid Deterministic + GenAI Architecture**:
* **Deterministic TypeScript Engine (`src/lib/engine/`)** computes all safety-critical and quantitative values: Indian CPCB NAQI sub-indices, 3-hour waking-hours Safe-Window detection, and SmogShift PM2.5 inhalation reduction (%) & India CO2 avoided (kg/day). Zero LLM hallucinations on numbers.
* **Schema-Constrained GenAI Layer (`src/lib/ai/`, `gemini-3.1-flash-lite` default, configurable via `GEMINI_MODEL`)** synthesizes role-based family plans, Home Shield indoor hacks, English/Hindi WhatsApp briefings, and context-grounded Copilot answers using native Gemini `responseSchema` + runtime Zod verification.

```text
[Next.js 15 Client UI (React 19 + Tailwind CSS 4 + Recharts)]
        │
        ├── GET  /api/aqi?city=delhi&lat=...&lon=...
        │         └── Zod Validation + IP Rate Limiter (60 req/min)
        │         └── 15-min In-Memory TTL Cache (lat/lon rounded to 2 decimals)
        │              ├── Primary: WAQI (Live Indian CPCB Stations, 5s AbortController timeout)
        │              ├── Forecast & Automatic Fallback: Open-Meteo Air Quality API (5s timeout)
        │              └── Deterministic Engine: naqi.ts + safeWindow.ts
        │
        ├── Client-Side Instant Simulator (useMemo)
        │         └── smogShift.ts (Deterministic PM2.5 Reduction % & India CO2 kg/day)
        │
        ├── POST /api/plan
        │         └── Zod Validation + Shared AI IP Rate Limiter (20 req/min)
        │         └── 30-min Server Cache (normalized city + station + category + windows + profileHash)
        │         └── Gemini (gemini-3.1-flash-lite, 15s timeout, JSON responseSchema)
        │
        ├── POST /api/briefing
        │         └── Zod Validation + Shared AI IP Rate Limiter (20 req/min)
        │         └── Gemini (gemini-3.1-flash-lite, 15s timeout, EN / HI WhatsApp Text)
        │
        └── POST /api/chat
                  └── Zod Validation + Input Sanitization (<=300 chars) + Shared AI IP Rate Limiter (20 req/min)
                  └── Gemini (gemini-3.1-flash-lite, 15s timeout, Copilot & SmogShift Explainer)
```

---

## 2. Tech Stack
| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Framework** | **Next.js 15 (App Router, `output: "standalone"`) + React 19 + TypeScript (`strict: true`)** | Server-only API keys, sub-120 kB First Load JS (`114 kB`), clean Cloud Run containerization. |
| **Styling & Charts** | **Tailwind CSS 4 + Lucide Icons + Recharts** | WCAG 2.1 AA contrast, `prefers-reduced-motion` support, responsive 24-hour PM2.5 timeline. |
| **GenAI SDK** | **`@google/genai` (`gemini-3.1-flash-lite` default, `GEMINI_MODEL` override)** | Low latency, `systemInstruction` isolation, native `responseSchema` JSON enforcement. |
| **Validation & Limits** | **Zod + Sliding-Window `IpRateLimiter`** | Runtime validation on all queries, bodies, external APIs, and LLM responses; HTTP `429` + `Retry-After`. |
| **Testing & Audits** | **Vitest (V8 Coverage) + React Testing Library + `vitest-axe` + Playwright E2E** | Honest full-repo coverage (`src/**/*.{ts,tsx}`), automated WCAG checks, and production E2E verification. |
| **CI/CD & Hosting** | **GitHub Actions + Docker + Google Cloud Run (`asia-south1`)** | Automated lint, typecheck, coverage-gated Vitest, production build, Playwright E2E, and live smoke checks. |

---

## 3. Real-Time Data Layer & Truthful Fallback (`src/app/api/aqi/route.ts`)
All external air quality calls execute strictly on the server with a **5-second `AbortController` timeout** (`fetchWithTimeout.ts`):

1. **Primary Source (`waqiClient.ts`):** Queries WAQI for the nearest CPCB station. Converts US-EPA PM2.5/PM10 sub-indices into `µg/m³` mass concentrations and rejects readings older than **3 hours**. Gaseous pollutants (`NO2`, `O3`, `CO`) are sourced from Open-Meteo mass concentrations (`CO` converted `µg/m³` $\rightarrow$ `mg/m³`) to prevent unit mixing.
2. **24h Forecast & Automatic Fallback (`openMeteoClient.ts`):** Supplies the 24-hour `Asia/Kolkata` hourly PM2.5/PM10 series. When WAQI is unconfigured, times out, or returns stale data, `/api/aqi` falls back to Open-Meteo current readings with `sourceType: "fallback_model"` and `sourceLabel: "Fallback: Open-Meteo Model"`.
3. **Total Failure Truthfulness:** If both WAQI and Open-Meteo fail, `/api/aqi` returns HTTP `503` (`AQI_SOURCES_UNAVAILABLE`)—never hardcoded or synthetic AQI numbers.
4. **Bounded Caching (`cache.ts`):** Valid responses are cached in a bounded (`maxEntries = 200`) in-memory TTL cache for **15 minutes** keyed by `${lat.toFixed(2)},${lon.toFixed(2)}` (with caller-resolved `city` projected on cache hits so geolocation and named-city lookups never leak labels).

---

## 4. Deterministic Calculation Engine (`src/lib/engine/`)
* **`naqi.ts`:** Official CPCB linear interpolation across all 6 categories (`Good` `0–50`, `Satisfactory` `51–100`, `Moderate` `101–200`, `Poor` `201–300`, `Very Poor` `301–400`, `Severe` `401–500`, capped at `500`) for `pm25`, `pm10`, `no2`, `o3`, and `co`, reporting `primaryPollutant` and `dataCompleteness` (`"complete"` when $\ge 3$ pollutants incl. PM2.5 or PM10, else `"partial"`).
* **`safeWindow.ts`:** 3-hour rolling window scan identifying `bestWindow` within waking hours (`06:00–21:00`, start hours `6..18`) and `peakWindow` across all 24 hours, plus `reductionPercent`.
* **`smogShift.ts`:** Weighted daily dose model (`0.35` outdoor + `0.25` commute + `0.40` indoor) with multiplicative protective reductions combining safe-window timing, N95 + draft sealing, clean indoor habits, and commute mode exposure factors (capped at `95%`), paired with MoEFCC / India GHG passenger emission factors (`solo_car: 0.17`, `carpool: 0.06`, `two_wheeler: 0.05`, `metro_bus: 0.02`, `wfh: 0.00` kg CO2/km).

---

## 5. GenAI Orchestration & Security (`src/lib/ai/`, `src/lib/validation/`)
* **System Guardrails (`prompts.ts`):** Passed via `@google/genai`'s `systemInstruction` parameter; forbids inventing AQI values or issuing medical prescriptions, wraps context JSON inside `<verified_context>` tags, and isolates free-text questions inside `<user_query>` tags.
* **Structured Schemas & OpenAPI Contract (`ai/schemas.ts`, `validation/schemas.ts`, `docs/openapi.yaml`):** Enforces `responseMimeType: "application/json"` + `responseSchema`, followed by Zod `safeParse` validation, standardized `{ error, code, details? }` envelopes across all `400`/`413`/`429`/`5xx` statuses (`parseAiJsonRequest` in `httpError.ts` with a `16 KB` body limit), and a **15-second timeout** (`withTimeout`).
* **Normalized Plan Cache:** `/api/plan` caches validated plans for **30 minutes** keyed by normalized city, station name, NAQI category, safe/peak window hours, and canonical household profile hash (`X-Cache: HIT | MISS`).
* **Input Sanitization & Rate Limiting:** `sanitizeUserText` strips ASCII control characters, zero-width & bidi-override tokens, `<|...|>` delimiters, role/context tags, and triple backticks across both `aqiContext` string fields and `/api/chat` (`<= 300` chars). `aqiRateLimiter` enforces `60 req/min/IP`; `aiRateLimiter` enforces `20 req/min/IP` across `/api/plan`, `/api/briefing`, and `/api/chat` (`maxTrackedIps = 1000`, rightmost proxy-appended `X-Forwarded-For` extraction, `HTTP 429` + `Retry-After`).
* **HTTP Security Headers & Error Masking (`next.config.ts`, `httpError.ts`):** `poweredByHeader: false`, `Strict-Transport-Security`, `Permissions-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Content-Security-Policy` (including `object-src 'none'`), `Cache-Control: no-store, max-age=0` on `/api/*`, and masked 502/503 error envelopes.

---

## 6. Repository Structure
```text
vayupariwar/
├── .github/
│   ├── ISSUE_TEMPLATE/                # Bug report & feature request templates
│   ├── workflows/ci.yml               # Lint, tsc, Vitest coverage, build & Playwright E2E
│   ├── dependabot.yml                 # Weekly npm & GitHub Actions dependency checks
│   └── pull_request_template.md
├── docs/
│   └── openapi.yaml                   # OpenAPI 3.1 HTTP & error envelope contract
├── scripts/
│   └── smoke.mjs                      # Live Cloud Run / production HTTP smoke test
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── aqi/route.ts           # Live CPCB/WAQI + Open-Meteo fallback (60 req/min)
│   │   │   ├── plan/route.ts          # Cached Gemini Safe-Window Family Plan (20 req/min)
│   │   │   ├── briefing/route.ts      # EN/HI WhatsApp briefing generator (20 req/min)
│   │   │   └── chat/route.ts          # Sanitized Copilot & SmogShift explainer (20 req/min)
│   │   ├── globals.css                # Tailwind CSS 4 + prefers-reduced-motion rules
│   │   ├── layout.tsx                 # Root HTML metadata & layout
│   │   └── page.tsx                   # Accessible 3-tab client shell & dynamic imports
│   ├── components/
│   │   ├── AqiStatusPill.tsx          # Color + icon + text NAQI pill & station timestamp
│   │   ├── BriefingChatTab.tsx        # Tab 3 container with memoized grounding context
│   │   ├── FamilyCopilotCard.tsx      # Grounded Q&A chat card (<=300 chars)
│   │   ├── FamilyPlanTab.tsx          # Tab 1 role action cards & plan error recovery
│   │   ├── HomeShieldSection.tsx      # Budget-tiered Home Shield indoor air cards
│   │   ├── HouseholdProfileEditor.tsx # Grouped multi-generational household toggle pills
│   │   ├── SafeWindowChart.tsx        # Recharts 24-hour PM2.5 timeline
│   │   ├── SmogShiftMeters.tsx        # Instant PM2.5 (%) & CO2 (kg/day) meters
│   │   ├── SmogShiftTab.tsx           # Tab 2 simulator + AI impact explainer
│   │   ├── SmogShiftTogglesPanel.tsx  # Grouped commute, timing, indoor & N95 controls
│   │   ├── TabNavigation.tsx          # Accessible 3-tab navigation bar
│   │   ├── TopContextBar.tsx          # Header, city selector, geolocation & profile bar
│   │   └── WhatsAppBriefingCard.tsx   # EN/HI WhatsApp generator (lang="hi") & copy
│   ├── hooks/
│   │   └── useVayuPariwar.ts          # Client state, AbortController orchestration & tab keys
│   ├── lib/
│   │   ├── ai/                        # gemini.ts, httpError.ts, prompts.ts, schemas.ts
│   │   ├── aqi/                       # cache.ts, cities.ts, fetchWithTimeout.ts, openMeteoClient.ts, waqiClient.ts
│   │   ├── engine/                    # naqi.ts, safeWindow.ts, smogShift.ts
│   │   ├── ui/                        # clipboard.ts, severity.ts, smogShiftContext.ts, vayuClient.ts
│   │   └── validation/                # rateLimit.ts, schemas.ts
│   └── types/
│       └── index.ts                   # Shared strict TypeScript domain types
├── tests/
│   ├── ai/gemini.test.ts              # Gemini error classification, timeouts & JSON parsing
│   ├── api/                           # aqi.test.ts & aiRoutes.test.ts (400/413/429/503/cache)
│   ├── components/                    # ui.test.tsx & controlsAndStates.test.tsx (+ vitest-axe)
│   ├── e2e/app.spec.ts                # Playwright E2E suite (3 production flows)
│   ├── engine/                        # naqi.test.ts, safeWindow.test.ts, smogShift.test.ts
│   ├── hooks/useVayuPariwar.test.ts   # Hook load, AbortController race, profile & retry tests
│   └── setup.ts                       # Vitest + jest-dom + vitest-axe test setup
├── Dockerfile                         # Multi-stage Node 22 Alpine standalone container
├── next.config.ts                     # Security headers & standalone build config
├── playwright.config.ts               # Deterministic Chromium E2E configuration
├── vitest.config.ts                   # Full-repo V8 coverage & threshold config
└── README.md
```
