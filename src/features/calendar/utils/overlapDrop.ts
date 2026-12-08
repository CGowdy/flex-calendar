import type {
  Calendar,
  OverlapResolution,
  ScheduledItem,
} from '@/features/calendar/types/calendar'
import { isExceptionLayer } from '@/features/calendar/utils/isExceptionLayer'
import { dayKey } from '@/features/calendar/composables/useDateUtils'

export type { OverlapResolution }

function sequenceOf(item: ScheduledItem): number {
  return item.sequenceIndex ?? 0
}

function layerAllowsChain(
  calendar: Pick<Calendar, 'layers'>,
  layerKey: string
): boolean {
  const layer = calendar.layers.find((entry) => entry.key === layerKey)
  if (!layer || isExceptionLayer(layer)) return false
  return layer.chainBehavior === 'linked'
}

function itemOccupiesDay(item: ScheduledItem, dropKey: string): boolean {
  const startKey = dayKey(item.date)
  const duration = Math.max(1, item.durationDays ?? 1)
  if (duration <= 1) return startKey === dropKey
  const start = new Date(item.date)
  for (let offset = 0; offset < duration; offset++) {
    const cursor = new Date(start)
    cursor.setUTCDate(cursor.getUTCDate() + offset)
    if (dayKey(cursor) === dropKey) return true
  }
  return false
}

/**
 * Dropping a later linked item onto a day that already holds an earlier
 * item on the same layer requires an explicit overlap choice.
 */
export function needsLinkedOverlapChooser(
  calendar: Pick<Calendar, 'layers' | 'scheduledItems' | 'includeWeekends'>,
  scheduledItemId: string,
  dropDate: Date
): boolean {
  const item = calendar.scheduledItems.find((entry) => entry.id === scheduledItemId)
  if (!item) return false
  if (!layerAllowsChain(calendar, item.layerKey)) return false

  const dropKey = dayKey(dropDate)
  const itemSequence = sequenceOf(item)

  return calendar.scheduledItems.some(
    (candidate) =>
      candidate.id !== item.id &&
      candidate.layerKey === item.layerKey &&
      sequenceOf(candidate) < itemSequence &&
      itemOccupiesDay(candidate, dropKey)
  )
}
