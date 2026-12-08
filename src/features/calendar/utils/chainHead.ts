import type { Calendar, ScheduledItem } from '@/features/calendar/types/calendar'
import { isExceptionLayer } from '@/features/calendar/utils/isExceptionLayer'

function sequenceOf(item: ScheduledItem): number {
  return item.sequenceIndex ?? 0
}

/** True when the item is the lowest-sequence event on a linked (chaining) layer. */
export function isChainHeadItem(
  item: ScheduledItem,
  calendar: Pick<Calendar, 'layers' | 'scheduledItems'>
): boolean {
  const layer = calendar.layers.find((entry) => entry.key === item.layerKey)
  if (!layer || isExceptionLayer(layer) || layer.chainBehavior !== 'linked') {
    return false
  }

  let minSequence = Number.POSITIVE_INFINITY
  for (const candidate of calendar.scheduledItems) {
    if (candidate.layerKey !== item.layerKey) continue
    minSequence = Math.min(minSequence, sequenceOf(candidate))
  }

  if (!Number.isFinite(minSequence)) return false
  return sequenceOf(item) === minSequence
}

/** Lowest-sequence item id per linked layer (for badge markers). */
export function chainHeadIdsByLayer(
  calendar: Pick<Calendar, 'layers' | 'scheduledItems'>
): Set<string> {
  const heads = new Set<string>()
  for (const layer of calendar.layers) {
    if (isExceptionLayer(layer) || layer.chainBehavior !== 'linked') continue
    let best: ScheduledItem | null = null
    for (const item of calendar.scheduledItems) {
      if (item.layerKey !== layer.key) continue
      if (!best || sequenceOf(item) < sequenceOf(best)) {
        best = item
      }
    }
    if (best) heads.add(best.id)
  }
  return heads
}
