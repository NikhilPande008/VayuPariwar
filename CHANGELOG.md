# Changelog

All notable changes to **VayuPariwar** are documented in this file.

## [1.1.0] - 2026-11-29
### Added
- Dedicated `useVayuPariwar` orchestration hook (`src/hooks/useVayuPariwar.ts`), pure client & clipboard helper modules (`src/lib/ui/vayuClient.ts`, `src/lib/ui/clipboard.ts`), modular subcomponents (`HomeShieldSection.tsx`, `TabNavigation.tsx` keeping all UI components `< 220` lines), shared AI HTTP guard (`src/lib/ai/httpError.ts` with `16 KB` payload cap and typed error `code`s), and OpenAPI 3.1 contract (`docs/openapi.yaml`).
- Automated WCAG 2.1 AA `vitest-axe` (`toHaveNoViolations()`) accessibility audits across all UI tabs, all 6 CPCB NAQI severity badges, ARIA `role="group"` toggle clusters, non-conflicting `role="alert"` / `aria-live="polite"` announcements, Retry focus restoration, and Hindi (`lang="hi"`) WhatsApp briefings.
- Deterministic Playwright E2E suite (`tests/e2e/app.spec.ts`, `3` flows + `playwright.config.ts`) wired into GitHub Actions CI (`.github/workflows/ci.yml`), plus live Cloud Run smoke script (`scripts/smoke.mjs`).
- Full-repo V8 coverage enforcement (`src/**/*.{ts,tsx}` with `>=95%` line/statement/function and `>=90%` branch thresholds), repo-wide `eslint . --max-warnings 0` (`no-console: error`), `<verified_context>` & `<user_query>` prompt-injection sandboxing, and hardened security headers (`poweredByHeader: false`, `Strict-Transport-Security`, `Permissions-Policy`, `object-src 'none'`).

## [1.0.0] - 2026-11-22
### Added
- Live Indian air quality data pipeline (`GET /api/aqi`) with WAQI (CPCB) primary source, Open-Meteo 24h forecast & automatic fallback, 15-minute coordinate-rounded TTL cache, 5-second `AbortController` timeout, and bounded IP rate limiting (`60 req/min`).
- Pure deterministic engines (`src/lib/engine/`): CPCB NAQI calculator (`naqi.ts`), 3-hour waking-hours Safe-Window detector (`safeWindow.ts`), and SmogShift PM2.5/CO2 simulator (`smogShift.ts`).
- Schema-constrained Gemini (`gemini-3.1-flash-lite`) routes (`POST /api/plan`, `POST /api/briefing`, `POST /api/chat`) with Zod validation, 30-minute normalized plan cache, EN/HI WhatsApp briefings, and bounded IP rate limiting (`20 req/min`).
- WCAG 2.1 AA accessible 3-tab UI with skip-to-content link, keyboard tablist navigation, color+icon+text severity badges, `aria-live="polite"` announcements, and `prefers-reduced-motion` support.
