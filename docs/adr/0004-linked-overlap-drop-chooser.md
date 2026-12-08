# ADR 0004: Linked overlap drop chooser

## Context

Dragging a **later** item on a **linked** layer onto a day that already holds an **earlier** item used to always allow the overlap: the moved item and its followers reflowed from the drop day while preceding items stayed put. Collin wants an explicit choice at drop time, plus a visible **chain head** marker so users can see which item anchors the linked sequence.

Independent layers (and exception layers) keep today’s move-only / bump behavior and do not open the chooser.

## Decision

- When a linked drop would land on a day occupied by an earlier-sequence item on the same layer, show a chooser before committing:
  - **New chain head** (`overlapResolution: 'new-chain-head'`): allow the overlap; reflow the moved item + followers from the drop day; renumber the layer so the moved item becomes sequence `1` (the chain head).
  - **Push preceding back** (`overlapResolution: 'push-preceding'`): move earlier items backward (preserving valid-day gaps among them) so the last preceding item sits on the school day before the drop, then reflow the moved item + followers onto the drop day.
- Persist `overlapResolution` on `ShiftScheduledItemsRequest` and keep server `shiftScheduledItems` in sync with the client adjuster (same as other reflow rules).
- Render a head icon on the lowest-sequence item of each linked layer.
- After a confirmed drop, FLIP-animate badge positions so followers slide from old → new cells instead of teleporting.

## Consequences

- Drop on an overlapping linked day is no longer silent; cancel leaves the calendar unchanged.
- Sequence order can diverge from calendar order after **New chain head** (preceding items keep earlier dates but higher sequences). Titles are unchanged.
- Client and server both must honor `overlapResolution`. **Omitting the flag keeps legacy overlap without renumbering** (drawer / ±1 board shifts). Promotion to chain head happens only when the UI sends `new-chain-head`.
- Independent-layer drops stay chooser-free.
