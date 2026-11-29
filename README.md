# VayuPariwar — GenAI Urban Air Quality Assistant for Indian Families

**VayuPariwar** is a Next.js 15 + TypeScript + Gemini (`gemini-3.1-flash-lite`) application built for **PromptWars Virtual Challenge 06**. It combines **real-time Indian air quality data**, a **pure deterministic exposure & emission engine**, and **schema-constrained GenAI guidance** so multi-generational Indian households know *when* to step out, *what* daily choices matter most, and *how* to protect their home and family.

---

## Chosen Vertical

**PromptWars Virtual Challenge 06: Urban Air Quality Assistant** (*Urban Air Quality, Low-Emission Daily Routines & Sustainable Family Living*).
VayuPariwar addresses everyday urban smog exposure and household emissions for Indian families across 8 major cities (Delhi, Pune, Mumbai, Bengaluru, Kolkata, Lucknow, Gurugram, Noida) plus browser geolocation—translating raw station readings into safe outdoor timing, low-emission commute habits, budget-aware indoor air protection, and shareable English/Hindi family guidance.

---

## Approach & Prompt-Flow Logic

VayuPariwar uses a **Hybrid Deterministic + GenAI Architecture** — zero LLM hallucinations on safety-critical numbers:

```text
[Next.js 15 Client UI (React 19 + Tailwind CSS 4 + Recharts)]
        │
        ├── GET  /api/aqi?city=delhi&lat=...&lon=...
        │         └── Zod Validation + IP Rate Limiter (60 req/min) + 15-min TTL Cache (rounded lat/lon)
        │              ├── Primary: WAQI (Live CPCB Ground Stations, 5s AbortController timeout)
        │              ├── Forecast & Automatic Fallback: Open-Meteo Air Quality API (5s timeout)
        │              └── Pure Deterministic Engine:
        │                   ├── naqi.ts (Official CPCB NAQI Breakpoints)
        │                   └── safeWindow.ts (3-Hour Waking-Hours Sliding Window)
        │
        ├── Client-Side Instant Simulator (useMemo)
        │         └── smogShift.ts (Deterministic PM2.5 Reduction % & India CO2 kg/day)
        │
        ├── POST /api/plan
        │         └── Zod Validation + Shared AI IP Rate Limiter (20 req/min)
        │         └── 30-min Server Cache (normalized city + station + category + windows + profileHash)
        │         └── Gemini (gemini-3.1-flash-lite, 15s timeout, Strict JSON responseSchema)
        │
        ├── POST /api/briefing
        │         └── Zod Validation + Shared AI IP Rate Limiter (20 req/min)
        │         └── Gemini (gemini-3.1-flash-lite, 15s timeout, English / Hindi WhatsApp Briefing)
        │
        └── POST /api/chat
                  └── Zod Validation + Input Sanitization (<=300 chars) + Shared AI IP Rate Limiter (20 req/min)
                  └── Gemini (gemini-3.1-flash-lite, 15s timeout, Grounded Copilot & SmogShift Explainer)
```

1. **Deterministic First:** Before any prompt reaches Gemini, `src/lib/engine/` computes exact CPCB NAQI scores, primary pollutant, 3-hour Safe Window (`06:00–21:00`), peak inversion hours, and SmogShift PM2.5/CO2 impacts.
2. **Strict Grounding & Safety Guardrails:** System instructions (`src/lib/ai/prompts.ts`) are isolated via `@google/genai`'s `systemInstruction` parameter and strictly prohibit fabricating AQI values or giving medical prescriptions.
3. **Guaranteed JSON Structure:** `/api/plan`, `/api/briefing`, and `/api/chat` enforce `responseMimeType: "application/json"` with explicit `responseSchema` definitions, followed by runtime Zod verification.
4. **Prompt Injection Defense:** All untrusted client strings (`aqiContext` labels/station names and `/api/chat` free-text messages) are sanitized (`sanitizeUserText`) to strip control tokens, bidi overrides, role tags, and injection delimiters; context JSON is isolated inside `<verified_context>` tags and free-text chat (`<= 300` chars) is isolated inside `<user_query>` tags.

---

## How the Solution Works

1. **Real-Time Data (Zero Dummy Data):** Persistent Top Context Bar with 8 major Indian cities + browser geolocation, displaying the live CPCB/WAQI station name, Indian NAQI score, severity category (color + icon + text), primary pollutant (with matching `µg/m³` or `mg/m³` unit), measurement timestamp, and an explicit `Fallback: Open-Meteo Model` badge whenever ground stations are unavailable.
2. **Low-Emission Daily Routines:** 24-hour Recharts hourly PM2.5 Safe-Window timeline highlighting the cleanest 3-hour waking window (`06:00–21:00`) vs. peak smog hours, paired with timing-aware commute/errand swaps and role-based Morning/Afternoon/Evening action cards.
3. **Indoor Air Quality Hacks (Home Shield):** Budget-aware indoor air protection cards (`Zero-Cost`, `Low-Cost`, `Device`) tailored to whether the household owns a HEPA purifier, their kitchen setup (`Gas (No Chimney)`, `Gas + Chimney`, `Induction`), and flat exposure (`Roadside / Low` vs. `High-Rise`).
4. **Personalization & Direct Impact:** Multi-generational household profiles (`Daily Commuter`, `Young Children`, `Senior Citizens`, `Respiratory Sensitivity`), instant client-side **SmogShift** PM2.5 inhalation reduction (%) & India-specific CO2 avoided (kg/day) meters with grounded AI explanations, and one-click English / Hindi (`lang="hi"` Devanagari) WhatsApp family briefings + Family Air Copilot.

---

## Assumptions Made

- **CPCB NAQI Breakpoints:** Implemented as continuous linear interpolation across official CPCB bands (`0–50` Good, `51–100` Satisfactory, `101–200` Moderate, `201–300` Poor, `301–400` Very Poor, `401–500` Severe) with no decimal gaps and a hard cap at `500` for extreme winter smog.
- **Pollutant Unit Normalization:** WAQI PM2.5/PM10 US-EPA sub-indices are converted to `µg/m³` mass concentrations; Open-Meteo CO (`µg/m³`) is divided by `1000` to `mg/m³`. Gaseous pollutants (`NO2`, `O3`, `CO`) rely on Open-Meteo mass concentrations to avoid unit mixing.
- **India Transport Emission Factors:** SmogShift uses MoEFCC / India GHG Program urban benchmarks (`solo_car: 0.17`, `carpool: 0.06`, `two_wheeler: 0.05`, `metro_bus: 0.02`, `wfh: 0.00` kg CO2/passenger-km) and caps combined PM2.5 inhalation reduction at `95%`.
- **Truthful Fallback & Degradation:** When WAQI is missing, stale (`>3h`), or errors, `/api/aqi` falls back to Open-Meteo and badges `Fallback: Open-Meteo Model`. When both fail, `/api/aqi` returns HTTP `503` with a Retry UI—never fabricated AQI values.
- **Non-Medical Guidance:** Gemini system instructions strictly prohibit medical diagnoses or prescriptions.

---

## Live Deployment

- **Live Deployed URL:** https://vayupariwar-65216244490.asia-south1.run.app/ (Google Cloud Run — `asia-south1`)
- **OpenAPI 3.1 Specification:** [docs/openapi.yaml](docs/openapi.yaml)

---

## Documentation

- [Product Architecture](PRODUCT_ARCHITECTURE.md)
- [Technical Architecture](TECHNICAL_ARCHITECTURE.md)
- [OpenAPI 3.1 Contract](docs/openapi.yaml)
- [Testing Guide](TESTING.md)
- [Security Policy](SECURITY.md)
- [Contributing Guidelines](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Changelog](CHANGELOG.md)
- [MIT License](LICENSE)

---

## Tech Stack

- **Framework & Language:** Next.js 15 (App Router, standalone build), React 19, TypeScript (`strict: true`)
- **Styling & Visualization:** Tailwind CSS 4, Recharts, Lucide Icons
- **GenAI & Validation:** `@google/genai` (`gemini-3.1-flash-lite` default, configurable via `GEMINI_MODEL`, with `responseSchema` & `systemInstruction`), Zod
- **Live Data Sources:** WAQI (Indian CPCB ground stations) + Open-Meteo Air Quality API (24h forecast & automatic fallback)
- **Testing & CI:** Vitest (`9` test files, `68` tests; full-repo V8 coverage: `98.63%` lines, `97.41%` statements, `99.47%` functions, `93.48%` branches), React Testing Library, `vitest-axe` automated WCAG audits, Playwright E2E suite (`1` spec file, `3` end-to-end flows in `tests/e2e/app.spec.ts`), GitHub Actions CI, and live Cloud Run smoke script (`npm run smoke`)

---

## Repository Structure

```text
vayupariwar/
├── .github/                  # CI workflow, Dependabot, PR & Issue templates
├── docs/openapi.yaml         # OpenAPI 3.1 HTTP & typed error envelope specification
├── scripts/smoke.mjs         # Live Cloud Run HTTP/security-header smoke test
├── src/
│   ├── app/
│   │   ├── api/aqi/route.ts      # GET live CPCB/WAQI + Open-Meteo fallback (60 req/min)
│   │   ├── api/plan/route.ts     # POST cached Gemini Family Plan (20 req/min shared)
│   │   ├── api/briefing/route.ts # POST EN/HI WhatsApp briefing (20 req/min shared)
│   │   ├── api/chat/route.ts     # POST sanitized Copilot & explainer (20 req/min shared)
│   │   ├── globals.css           # Tailwind CSS 4 + prefers-reduced-motion rules
│   │   ├── layout.tsx            # Root metadata & HTML shell
│   │   └── page.tsx              # Accessible 3-tab client shell & dynamic imports
│   ├── components/           # 13 focused WCAG 2.1 AA UI components (<220 lines each)
│   ├── hooks/useVayuPariwar.ts   # Client state & AbortController orchestration hook
│   ├── lib/
│   │   ├── ai/                   # gemini.ts, httpError.ts, prompts.ts, schemas.ts
│   │   ├── aqi/                  # cache.ts, cities.ts, fetchWithTimeout.ts, openMeteoClient.ts, waqiClient.ts
│   │   ├── engine/               # Pure CPCB NAQI, Safe-Window & SmogShift math
│   │   ├── ui/                   # clipboard.ts, severity.ts, smogShiftContext.ts & vayuClient.ts
│   │   └── validation/           # IpRateLimiter (rateLimit.ts) & Zod schemas (schemas.ts)
│   └── types/index.ts        # Strict shared TypeScript domain contracts
├── tests/                    # 9 Vitest suites (68 tests) + Playwright E2E (tests/e2e/)
├── .env.example              # Server-only GEMINI_API_KEY, GEMINI_MODEL & WAQI_TOKEN template
├── Dockerfile                # Multi-stage Node 22 Alpine standalone container
├── next.config.ts            # Standalone build, CSP/HSTS/Permissions-Policy & no-store headers
├── playwright.config.ts      # Standalone production server E2E configuration
└── vitest.config.ts          # Full-repo V8 coverage & threshold configuration
```

---

## Security & Accessibility Standards

- **Zero Client-Side Secrets:** `GEMINI_API_KEY` and `WAQI_TOKEN` are accessed strictly inside server-side Next.js Route Handlers.
- **Security Headers:** Configured in `next.config.ts` (`poweredByHeader: false`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security`, `Permissions-Policy`, `Content-Security-Policy`, and `Cache-Control: no-store, max-age=0` on `/api/*`).
- **Rate Limiting & Validation:** Zod validation on every `GET` query and `POST` body; bounded in-memory IP rate limiting (`60 req/min` on `/api/aqi`, `20 req/min` shared across all GenAI routes) returning HTTP `429` + `Retry-After`.
- **WCAG 2.1 AA:** Semantic landmarks (`<header>`, `<nav>`, `<main>`, `<section>`), skip-to-content link, logical heading hierarchy (`h1` → `h2` → `h3`), color + icon + text severity labels, native `<button>` controls with `aria-pressed` / `aria-expanded` / `focus-visible:ring`, full keyboard `role="tab"` navigation, `lang="hi"` on Hindi briefings, `prefers-reduced-motion` support, and `aria-live="polite"` dynamic regions.

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   ```bash
   cp .env.example .env.local
   ```
   Fill in `GEMINI_API_KEY` (from Google AI Studio), optionally override `GEMINI_MODEL` (defaults to `gemini-3.1-flash-lite`), and optionally set `WAQI_TOKEN` (from aqicn.org; if omitted, `/api/aqi` automatically falls back to Open-Meteo with a truthful fallback badge).

3. **Run the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

4. **Verify lint, typecheck, coverage, production build, Playwright E2E, and live smoke checks:**
   ```bash
   npm run lint
   npx tsc --noEmit
   npm test -- --coverage
   npm run build
   npx playwright test
   npm run smoke
   ```
