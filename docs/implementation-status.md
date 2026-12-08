# Flex Calendar - Implementation Status Report

Generated: 2026-12-08

> **ADR-lite (2026-12-08)**
> Context: PRs **#12–#16** landed after the prior status refresh: layer settings ownership, stronger calendar tests, exception displacement + browser-local `/demo`, plus polish for Collin’s demo bugs.
> Decision: Refresh this file to match current `main` demo reality (landing → local sandbox, Vercel, ADRs) without rewriting product history.
> Consequences: Status no longer lists fixed exception-chain / `+` demo bugs as open; points at ADRs for layer settings, test strategy, and local demo.

## Executive Summary

**Portfolio interactive demo is shipped on `main`.** A visitor opens the landing, clicks **View a demo**, and gets an isolated **browser-local** `/demo` sandbox (~one month of Mon–Fri items, max 3 layers, DnD + exception displace, layer create/delete + color/chain). No shared server demo DB; reload/reset starts fresh.

Hosted Vercel still runs the SPA + `/api` gateway. Server `DEMO_MODE` remains a write-guard backstop for direct API hits (shift/exceptions/layer CRUD/layer settings allowed; calendar wipe/create blocked). Real accounts / Atlas stay deferred.

Rough full-MVP completion remains ~55–65%; the **portfolio demo walkthrough** is complete pending ops polish.

## ✅ Portfolio demo (shipped on `main`)

| PR | What landed |
| --- | --- |
| **#7–#11** | Sample seed, `DEMO_MODE` write guard, Vercel SPA + `/api` gateway, landing + View a demo, multi-segment demo routes |
| **#12** | Status refresh for early portfolio demo |
| **#13** | Demo + control UX; exception-layer independent moves |
| **#14** | Layers own chain/color settings; remove Exceptions Manager chrome ([ADR 0001](./adr/0001-layer-settings-ownership.md)) |
| **#15** | Strengthen calendar tests; local e2e default, live demo optional ([ADR 0002](./adr/0002-calendar-test-strategy.md)) |
| **#16** | Exception displacement reflow + browser-local `/demo` sandbox, 3-layer cap ([ADR 0003](./adr/0003-exception-displacement-and-local-demo.md)) |
| **#17** *(open)* | Client exception parity (`kind` **or** `key === 'exceptions'`); DEMO_MODE allows layer settings PATCH but still blocks layer-create-via-PATCH + wipe/create |

**What works in the public demo:**
- [x] Landing at `/` — product pitch, GitHub link, **View a demo**, coming-soon account CTAs
- [x] `/demo` — browser-local sandbox (no server calendar calls); banner + Reset
- [x] Month DnD with chain reflow (weekends/exceptions); exception moves stay independent
- [x] Moving an exception onto a day **displaces** blocked items and reflows linked followers
- [x] Layer settings in the timeline (color + chain); exception layers locked independent
- [x] Layer create/delete capped at 3 in the demo sandbox
- [x] Same-origin SPA + `/api` on Vercel; `DEMO_MODE` write guard still blocks wipe/create on the API

**Public URLs (as of 2026-12-08):**
- Production team alias: `https://flex-calendar-collins-projects-1cbab5ee.vercel.app`
- Stable project alias: `https://flex-calendar-ecru.vercel.app`
- Do **not** treat `https://flex-calendar.vercel.app` as this app yet (still a different project)

### Deferred (demo ops / product — not blocking the walkthrough)

- [ ] **Real auth** — Sign in / Create account remain coming-soon
- [ ] **MongoDB Atlas** — public instance may still use in-memory Mongo; durable URI pending
- [ ] **Git-linked Vercel** — push-to-deploy from `CGowdy/flex-calendar` still needs Git link on the existing project
- [ ] **Reclaim `flex-calendar.vercel.app`** when ready
- [ ] **Protect main** recreate (needs GitHub Administration; coordinator-owned)

## ✅ Fully Implemented (product core)

### Infrastructure & Core
- [x] Bun-first + Docker Compose; Fastify `/api/calendars` (+ `/api/demo` under DEMO_MODE)
- [x] MongoDB (local Docker, memory, or Atlas-ready URI)
- [x] Vue 3 + TypeScript (Composition API, Pinia, TanStack Query) + Zod
- [x] Tailwind-first calendar UI; CI lint / type-check / unit+server / build
- [x] ADRs under `docs/adr/` for layer settings, test strategy, local demo + displace

### Calendar product spine
- [x] Setup Wizard, multi-calendar, layers (standard/exception), patterned `{n}` labels
- [x] Month DnD + chain reflow; exception displace; week view present
- [x] Layer settings ownership (chain/color in timeline — no separate Exceptions Manager chrome)
- [x] Exception edits + API PATCH; layer create/delete (demo-capped)
- [x] Fractional split (partial); LandingView + DemoGuideBanner

## ⚠️ Partially Implemented

1. **Setup Wizard generate plan** (~80%) — ICS/bulk import still missing
2. **Chain move + displace** (~90%) — date-picker edit path + collision warnings open
3. **Patterned labeling** (~80%) — richer tokens / regenerate-after-edit open
4. **Exceptions CRUD** (~85%) — ICS/bulk upload + drag-onto-exception grid hint open
5. **Layered calendars** (~90%) — no reference-vs-progress delta UI (cancelled for generic calendar)
6. **Split** (~60%) — unsplit polish / custom durations open

## ❌ Not Implemented (broader MVP — out of portfolio-demo scope)

- Catch-up Planner; ICS export/subscribe; real multi-user auth/roles
- Sick/blocked-day flows beyond exception layers
- Timeline reference deltas (cancelled for generic-calendar direction)

## Critical Gaps (current)

1. **Ops durability** — Atlas + Git-linked Vercel + reclaim platform subdomain + Protect main
2. **Auth** — required before personal calendars / non-demo tenants
3. **Catch-up / ICS / bulk exception import** — long-tail MVP

## Recommended Next Steps

### Priority 0: Demo ops hardening
1. Point `MONGODB_URI` at Atlas when durable hosting is needed
2. Link GitHub on the existing Vercel `flex-calendar` project
3. Recreate Protect main once Administration is available

### Priority 1: Productization
- Real auth + per-user calendars
- Setup wizard bulk exception import; date-picker edit path
- Catch-up planner only after Plan → Adjust feels solid for signed-in users

## Testing Status

**Present (see [ADR 0002](./adr/0002-calendar-test-strategy.md)):**
- Unit/component coverage for schedule adjuster (weekend/exception skip, independent exception moves, displace)
- Demo seed + write-guard unit/route tests (including layer settings PATCH under DEMO_MODE)
- Local demo backend tests; landing / banner / portfolio sample tests
- Selective Playwright e2e (local default; live demo optional)
- CI: lint, type-check, unit + server tests, build

**Gaps:** broader e2e in CI; catch-up / ICS / auth suites (features absent)

## Architecture Notes

- FE feature folder + Fastify services; DEMO_MODE policy in `writeGuardPolicy` + plugin
- `/demo` uses `createLocalDemoBackend()` (client adjuster); server seed/reset is backstop only
- Client + server both treat `kind === 'exception'` **or** `key === 'exceptions'` as exception layers
- Hosted DEMO_MODE allows layer color/chain PATCH for existing layers only; layer create still goes through capped `POST .../layers`
- Do not create a second Vercel project named `flex-calendar`

## Conclusion

As of **2026-12-08**, `main` through PR **#16** ships the portfolio demo (landing → isolated browser-local sandbox, exception displace, layer settings ownership, test/ADR coverage). PR **#17** (open) tightens client/server exception parity and DEMO_MODE layer-settings writes. Remaining work is ops durability (Atlas, Git-linked Vercel, Protect main) and deferred productization (auth, catch-up, ICS).
