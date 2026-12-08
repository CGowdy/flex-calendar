# ADR 0002: Calendar test strategy

## Context

Demo interaction bugs (broken `+`, exception reflow, layer settings) kept resurfacing after redeploys. Collin wants stronger automated coverage focused on chain reflow, exception independence, layer settings, and demo entry—without chasing coverage percentages or making CI depend on production.

## Decision

- Prefer co-located **Vitest + Vue Testing Library** for calendar behavior (unit/component first).
- Keep **Playwright e2e local-by-default** against the local Vite + in-memory API stack (`bun run test:e2e`).
- Treat a **live demo smoke** (`tests/e2e/live-demo.spec.ts` via `E2E_LIVE_DEMO` / `test:e2e:live`) as optional/extra. CI must not require production unless env explicitly opts in.

## Consequences

- Regressions on reflow, exception independence, layer chain/color, and landing→demo entry are caught in unit/component suites before redeploy.
- Local e2e stays the fastest Playwright path; optional live smokes can validate the public host without blocking default CI.
