## Summary
- Briefly describe what changed and why.

## Verification Checklist
- [ ] `npm run lint` passes with 0 errors and 0 warnings
- [ ] `npx tsc --noEmit` passes with 0 errors
- [ ] `npm test -- --coverage` passes full-repo V8 coverage thresholds
- [ ] `npm run build` succeeds with `/` First Load JS <= 120 kB
- [ ] `npx playwright test` passes against production build
- [ ] Zero `any`, `eslint-disable`, `@ts-`, `as unknown as`, `console.*`, or committed secrets
