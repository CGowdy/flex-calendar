# ADR 0003: Exception displacement and the browser-local demo

## Context

- Moving an **exception** onto a day that already held a scheduled item left both on the same day. Collin expects the item to be bumped to the next available day and its chain to reflow, while the exception itself still moves on its own (exception layers never chain).
- The public demo ran against one shared Mongo calendar behind a `DEMO_MODE` write guard. Every visitor saw everyone else's edits, and useful actions (adding/removing layers) were blocked to keep that shared state safe. Collin prefers each visitor to get an isolated sandbox.

## Decision

- **Exception displacement** (server `shiftScheduledItems` and client `useScheduleAdjuster`, kept in sync):
  - The dragged exception moves to the exact requested day; no follower exceptions move.
  - When the calendar respects exceptions, every non-exception layer the exception applies to (its `targetLayerKeys`, or all layers that respect global exceptions) is checked for items on the new date.
  - **Linked** layers: the first item on that date (by sequence) moves to the next open day and all later items in the layer reflow, keeping the valid-day gaps they had *before* the move (stacked same-day items stay stacked).
  - **Independent** layers: only the items on that date move to the next open day.
  - Days freed by the exception's old date are not back-filled (same as removing an exception today).
- **Browser-local demo**: `/demo` swaps the store's `CalendarBackend` for `createLocalDemoBackend()`, an in-memory sandbox seeded with ~one month of Mon–Fri items plus three exceptions. Drag-and-drop (including displacement), layer create/delete (max **3 layers**), and layer chain/color settings run locally through the same client adjuster. Reset or reload starts fresh. The demo route makes no server calls.
- **Server `DEMO_MODE`** stays as a backstop for anyone hitting the API directly: a dedicated `POST /api/calendars/:id/layers` endpoint (create-only) and layer `DELETE` are allowed but rate-limited, layer create is atomically capped at 3 layers (`403 demo_layer_limit_reached`), and calendar create/delete plus other wipe-style writes stay forbidden.

## Consequences

- Visitors can't affect each other; the demo no longer depends on the API being up.
- The scheduling rules exist twice (server service + client adjuster). Paired unit tests cover the same displacement cases on both sides; changes to reflow rules must update both.
- Demo sandbox refuses writes it does not model (add event, split/merge, bulk exception edits) with a clear error; those controls stay hidden or inert in the demo as before.
- The server demo seed/reset path (`/api/demo/*`, seed-on-boot) is no longer used by the client and can be retired in a follow-up once hosting no longer needs it.
