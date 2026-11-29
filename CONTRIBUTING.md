# Contributing to VayuPariwar

Thank you for contributing to **VayuPariwar**.

## Development Workflow
1. Copy `.env.example` to `.env.local` and configure `GEMINI_API_KEY` (optionally `GEMINI_MODEL`, defaulting to `gemini-3.1-flash-lite`, and `WAQI_TOKEN`). Never commit `.env` or `.env.local`.
2. Keep deterministic math pure inside `src/lib/engine/`, external API clients inside `src/lib/aqi/`, Gemini orchestration inside `src/lib/ai/`, client UI helpers inside `src/lib/ui/`, and Zod schemas/rate limiting inside `src/lib/validation/`.
3. Maintain TypeScript `strict: true` with zero `any`, zero `as unknown as`, zero `eslint-disable`, zero `@ts-ignore`/`@ts-expect-error`, zero `console.*`, and leading `/** ... */` JSDoc headers on every `src/` file.
4. Run all verification gates before opening a pull request:
   ```bash
   npm run lint
   npx tsc --noEmit
   npm test -- --coverage
   npm run build
   npx playwright test
   ```
