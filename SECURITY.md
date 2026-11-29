# Security Policy

## Secret Management
- `GEMINI_API_KEY` and `WAQI_TOKEN` are strictly server-side environment variables accessed only inside Next.js Route Handlers and server modules (`src/app/api/**`, `src/lib/ai/gemini.ts`).
- Zero API keys use `NEXT_PUBLIC_*` prefixes, and `.env` / `.env*.local` files are gitignored.

## Defenses Implemented
- **Input Validation:** Strict Zod schemas on `GET /api/aqi`, `POST /api/plan`, `POST /api/briefing`, and `POST /api/chat`, returning HTTP `400` on malformed query parameters or JSON payloads.
- **Rate Limiting:** Bounded (`maxTrackedIps = 1000`) in-memory sliding-window IP rate limiters (`60 req/min` on `/api/aqi`, `20 req/min` shared across `/api/plan`, `/api/briefing`, and `/api/chat`) returning HTTP `429` with `Retry-After` and bounded 64-character IP header extraction.
- **Prompt Injection Defense:** Chat input sanitization (`sanitizeUserText`, raw cap `<= 1000` chars and post-sanitization cap `<= 300` chars, stripping ASCII control characters, zero-width & Unicode bidi-override tokens, `<|...|>` delimiters, role-spoofing XML tags, and code fences), `<user_query>` untrusted-input sandboxing, and strict separation of system guardrails via Gemini's `systemInstruction` parameter.
- **HTTP Security Headers & Error Masking:** Configured in `next.config.ts` (`poweredByHeader: false`, `Strict-Transport-Security`, `Permissions-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Content-Security-Policy` including `object-src 'none'` and `frame-ancestors 'none'`, and `Cache-Control: no-store, max-age=0` on `/api/*`); route error handlers never echo raw internal exception strings.
- **Dependency Hygiene:** Weekly automated Dependabot updates (`.github/dependabot.yml`), GitHub Actions `npm audit --omit=dev` gate, and `npm audit` enforced at 0 vulnerabilities across production and development dependencies.

## Reporting a Vulnerability
Please open a private security advisory on GitHub or contact the repository maintainers directly rather than filing a public issue with exploit details.
