# Flex Calendar - Implementation Status Report

Generated: 2026-12-07

> **ADR-lite (2026-12-07)**
> Context: Portfolio demo work landed on `main` via PRs **#7–#11** (sample seed, DEMO_MODE write guard, Vercel SPA + `/api` gateway, landing + View a demo).
> Decision: Refresh this status file to match shipped `main`, mark the portfolio demo **shipped**, and list deferred ops + Collin’s fresh UI bugs as open (docs-only; no code fixes in the refresh PR).
> Consequences: Status is no longer stuck on the 2025-11 “exception CRUD is the gate” framing; demo hosting is live, with known follow-ups outside the demo spine.

> **ADR-lite (2025-11-15)**
> Context: Front-end calendar components were a mix of bespoke CSS blocks and utility classes.
> Decision: Migrate `src/features/calendar/components` to Tailwind-only utility styling and document patterns in `docs/HowTo.md`.
> Consequences: UI work shares a consistent token vocabulary; style tweaks hot-reload without scoped CSS archaeology.

## Executive Summary

**Portfolio interactive demo is shipped on `main`.** A visitor can open the public landing, click **View a demo**, land on the seeded Portfolio Sample (~30 Mon–Fri items, visible exceptions, chain on), drag to reflow, and reset—without signing in. Public mutations are soft-guarded under `DEMO_MODE`.

Core product spine remains strong: calendar CRUD, layered plans, month DnD, smart chain reflow (weekends/exceptions), exception manager, Tailwind calendar UI. Broader MVP leftovers (catch-up planner, ICS, reference deltas, real auth) stay out of scope for the demo.

Rough product completion toward the **full** MVP is still ~55–65%; the **portfolio demo walkthrough** is complete pending ops polish and two open UI bugs (below).

## ✅ Portfolio demo (shipped on `main`)

Merged PRs that define the live demo:

| PR | What landed |
| --- | --- |
| **#7** | Portfolio sample seed (~30 items), boot seed + `POST /api/demo/reset` paths |
| **#8** *(commit on main)* | `DEMO_MODE` public write guard + rate limits (allow shift/exceptions/reset; block wipe/create spam) |
| **#9** | Vercel SPA hosting wiring (`vercel.json`, serverless `/api`) |
| **#10** | Product landing, **View a demo** → `/demo`, demo guide banner, empty-state polish |
| **#11** | Multi-segment `/api/demo/*` routes via `api/gateway.ts` rewrite |

**What works in the public demo:**
- [x] Landing at `/` with product pitch, GitHub link, primary **View a demo**, coming-soon account CTAs
- [x] `/demo` auto-selects Portfolio Sample; demo banner (DnD / exceptions / Reset)
- [x] Same-origin SPA + `/api` on Vercel (gateway rewrite for multi-segment demo routes)
- [x] `DEMO_MODE` seed-on-boot, reset endpoint, write guard for destructive routes
- [x] Month drag-and-drop + chain reflow that skips weekends/exception dates (standard linked layer)

**Public URLs (as of 2026-12-07):**
- Production team alias: `https://flex-calendar-collins-projects-1cbab5ee.vercel.app`
- Stable project alias: `https://flex-calendar-ecru.vercel.app`
- Do **not** treat `https://flex-calendar.vercel.app` as this app yet (still points at a different project)

### Deferred (demo ops / product — not blocking the walkthrough)

- [ ] **Real auth** — accounts / Sign in / Create account remain coming-soon; API stays demo-guarded, not user-scoped
- [ ] **MongoDB Atlas** — public instance currently uses in-memory Mongo (`MONGODB_URI=memory`); durable Atlas URI still pending
- [ ] **Git-linked Vercel** — project exists and deploys via MCP/dashboard; push-to-deploy from `CGowdy/flex-calendar` still needs Git link on the existing project (do not create a second Hobby project)
- [ ] **Reclaim `flex-calendar.vercel.app`** — platform subdomain currently serves a different app; reassign when ready

## 🐛 Open bugs (reported by Collin — not fixed in the status-refresh PR)

1. **`+` control does nothing in demo/UI** — the add/`+` affordance in the calendar UI is a no-op (or appears broken) during the demo walkthrough; needs investigation (demo write-guard hiding create flows vs. unbound handler).
2. **Moving an exception day reflows later days** — dragging/moving an item on the **exception** layer currently chains/reflows followers. Exception layers should stay **independent** (no chain). Standard linked layers should keep reflowing; exception layer moves must not.

## ✅ Fully Implemented (product core)

### Infrastructure & Core
- [x] **Bun-first dev workflow and Docker Compose**
- [x] **Workflow / HowTo / Product Spec documentation**
- [x] **Fastify API** with `/api/calendars` (+ `/api/demo` under DEMO_MODE)
- [x] **MongoDB persistence** with Mongoose (local Docker, memory, or Atlas-ready URI)
- [x] **Vue 3 + TypeScript** frontend (Composition API, Pinia, TanStack Query)
- [x] **Zod validation** schemas
- [x] **Tailwind-first styling** for calendar feature components
- [x] **CI** — lint, type-check, unit + server tests, build (`.github/workflows/ci.yml`)

### Basic Calendar Management
- [x] **Setup Wizard UI** — create calendars with layers, weekdays, exception seeding
- [x] **Multiple calendar support**
- [x] **Layer system** — standard / exception kinds, visibility, colors, chain behavior
- [x] **Patterned labeling** — `{n}` token in `titlePattern`
- [x] **Basic event generation** — sequential numbered items
- [x] **Exception manager** — dashboard drawer + `PATCH /api/calendars/:id/exceptions`
- [x] **Layer deletion** — implemented (blocked under DEMO_MODE write guard)

### UI Components
- [x] **LandingView** — portfolio entry
- [x] **CalendarDashboard** — main dashboard (+ demo entry path)
- [x] **CalendarTimeline** — sidebar stats / upcoming
- [x] **MonthCalendar** — month view with drag-and-drop
- [x] **WeekCalendar** — week view (present; not required for demo script)
- [x] **DayCalendar** — day view (stub/minimal — avoid in demo)
- [x] **DraggableCalendarGrid** — board view with shift buttons
- [x] **SetupWizard** / **ExceptionsManager** / **DemoGuideBanner**

## ⚠️ Partially Implemented

### 1. Setup Wizard: generate plan
**Status: ~80%**

**Works:** start date, total days, weekday toggle, layers, `{n}` labels, exception seeding into create.

**Missing:** ICS URL / bulk import (future).

### 2. Chain move with reflow
**Status: ~85%** (with known exception-layer bug above)

**Works:** DnD + button shifting; smart reflow via `generateValidSchoolDates()`; layer-scoped reflow; unit coverage in `useScheduleAdjuster.spec.ts`.

**Missing / broken:**
- Date picker / direct date entry
- Collision warnings on overlap
- **Bug:** exception-layer moves incorrectly reflow later days (see Open bugs)

### 3. Patterned labeling
**Status: ~80%** — `{n}` works; richer tokens + regenerate-after-edit still open.

### 4. Exceptions: add/remove and reflow
**Status: ~75%**

**Works:** exception layers, wizard seeding, Exceptions Manager CRUD, API PATCH, reflow skip for standard linked layers, Playwright smoke historically covered exception skip.

**Missing:** ICS/bulk upload; grid hint when a drag lands on an exception.

**Regression / bug:** exception **items** themselves should not chain (Open bugs #2). Docs previously claimed exception layers were fully independent of chain logic; treat that as **intended**, not fully true in current UI until fixed.

### 5. Layered calendars
**Status: ~90%** — multi-layer, visibility, colors, stacked entries. No reference-vs-progress delta UI (cancelled for generic calendar direction; see below).

### 6. Fractional items via split
**Status: ~60%** — `POST .../split` + day-drawer control + metadata in UI; missing unsplit polish, custom durations, animations.

## ❌ Not Implemented (broader MVP — out of portfolio-demo scope)

- **Catch-up Planner** (rules, forecast, apply) — 0%
- **Sick/blocked-day flows** beyond exception manager — not started as a distinct feature
- **Timeline reference deltas / parity forecasts** — cancelled for generic-calendar direction; basic timeline stats remain
- **ICS export / subscribe** — 0% (v1.2+)
- **Real multi-user auth/roles** — non-goal historically; still deferred for public productization

## Critical Gaps (current)

1. **Open demo UI bugs** — `+` no-op; exception-layer chaining (see above).
2. **Ops durability** — Atlas + Git-linked Vercel + reclaim platform subdomain.
3. **Auth** — required before personal calendars / non-demo tenants.
4. **Catch-up / ICS / bulk exception import** — still the long-tail MVP items.

## Recommended Next Steps

### Priority 0: Fix Collin’s demo bugs
1. Wire or correctly hide the `+` / add control under demo guards so it is not a dead click.
2. Ensure exception-layer moves do **not** invoke chain reflow (only linked standard layers).

### Priority 1: Demo ops hardening
1. Point `MONGODB_URI` at Atlas (replace memory).
2. Link GitHub repo on the **existing** Vercel `flex-calendar` project for push-to-deploy.
3. Reclaim or stop advertising `flex-calendar.vercel.app` until it serves this app.

### Priority 2: Productization
- Real auth + per-user calendars when demo → product.
- Setup wizard bulk exception import; date-picker edit path.
- Catch-up planner only after the Plan → Adjust loop feels solid for signed-in users.

## Testing Status

**Present:**
- Calendar service / composable / component tests (including schedule adjuster weekend/exception skip)
- Demo seed + write-guard unit/route tests
- Landing / DemoGuideBanner / pickPortfolioSample tests
- CI runs lint, type-check, unit + server tests, build

**Gaps:**
- Targeted regression for “exception layer must not chain”
- Broader e2e in CI (Playwright CT exists locally; not the primary CI gate)
- Catch-up / ICS / auth suites (features absent)

## Architecture Notes

### Strengths
- Clear FE feature folder + Fastify services
- Type-safe TS + Zod
- DEMO_MODE policy centralized (`writeGuardPolicy` + plugin)
- Vercel SPA + `api/gateway.ts` keeps same-origin `/api` simple for the demo

### Watch-outs
- Reflow helpers still need care so **exception kind** never participates in chain moves
- Serverless + in-memory Mongo is fine for ASAP demo, not for durable multi-visitor state
- Do not create a second Vercel project named `flex-calendar`

## Conclusion

As of **2026-12-07** on `main` (through PR **#11**), Flex Calendar has a **shipped portfolio demo**: seeded sample, write-guarded public API, Vercel SPA + gateway, and a landing → View a demo path. Remaining work is (1) Collin’s two UI bugs, (2) deferred hosting/auth durability, and (3) the long-standing non-demo MVP items (catch-up, ICS, etc.).

**Recommendation:** Keep this file as the source of truth for “what’s on main”; fix the exception-layer chaining and `+` control next; then harden Atlas + Git-linked deploy before expanding product scope.
