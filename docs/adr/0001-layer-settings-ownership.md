# ADR 0001: Layer settings ownership

## Context

Exception dates were managed through a separate **Manage Exceptions** chrome entry (`ExceptionsManager`), while layer color already lived on each layer in the sidebar. Collin wants layers to own their own settings—especially **chain vs independent** and **color**—and treats exception tracks as normal layers (default independent), not a special manager flow.

## Decision

- Remove the **Manage Exceptions** button and the dedicated Exceptions Manager UI.
- Each layer in the Layers panel owns:
  - `chainBehavior` (`linked` | `independent`)
  - `color`
- Exception-kind layers stay **independent** (UI locked; store/server refuse linked). They remain a normal layer with that default, not a separate settings surface.

## Consequences

- Users change chain/color where layers already live; no second chrome path for exception “settings.”
- Adding/removing blackout dates is no longer a modal flow; exception items are edited like other scheduled items (e.g. drag). A later Layers-panel CRUD for exception dates is optional follow-up.
- Demo copy points at the Layers panel for chain/color instead of Manage Exceptions.
