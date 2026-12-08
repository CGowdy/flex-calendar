import type {
  Calendar,
  CalendarLayer,
  OverlapResolution,
  ScheduledItem,
} from '@/features/calendar/types/calendar'
import { isExceptionLayer } from '@/features/calendar/utils/isExceptionLayer'
import { dayKey } from '@/features/calendar/composables/useDateUtils'
import { buildExceptionLookup } from '@/features/calendar/composables/useExceptionLookup'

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

function isWeekendUtc(date: Date): boolean {
  const day = date.getUTCDay()
  return day === 0 || day === 6
}

function addUtcDays(date: Date, days: number): Date {
  const next = new Date(date)
  next.setUTCDate(next.getUTCDate() + days)
  return next
}

function isDayBlockedForLayer(
  layer: CalendarLayer | undefined,
  date: Date,
  includeWeekends: boolean,
  lookup: ReturnType<typeof buildExceptionLookup>
): boolean {
  if (!includeWeekends && isWeekendUtc(date)) return true
  const iso = dayKey(date)
  if (lookup.perLayer[layer?.key ?? '']?.has(iso)) return true
  if ((layer?.respectsGlobalExceptions ?? true) && lookup.global.has(iso)) return true
  return false
}

/**
 * Days the item actually paints on (allowed days counted toward durationDays),
 * matching month-grid continuation rules (weekends/exceptions skipped as gaps).
 */
export function itemOccupiesDay(
  calendar: Pick<Calendar, 'layers' | 'scheduledItems' | 'includeWeekends' | 'includeExceptions'>,
  item: ScheduledItem,
  dropDate: Date
): boolean {
  const dropKey = dayKey(dropDate)
  const duration = Math.max(1, item.durationDays ?? 1)
  const includeWeekends = calendar.includeWeekends ?? true
  const layer = calendar.layers.find((entry) => entry.key === item.layerKey)
  const lookup =
    calendar.includeExceptions === false
      ? { global: new Set<string>(), perLayer: {} as Record<string, Set<string>> }
      : buildExceptionLookup(calendar as Calendar)

  let remaining = duration
  let cursor = new Date(item.date)
  let guard = 0
  while (remaining > 0 && guard < 2000) {
    guard += 1
    if (isDayBlockedForLayer(layer, cursor, includeWeekends, lookup)) {
      cursor = addUtcDays(cursor, 1)
      continue
    }
    if (dayKey(cursor) === dropKey) return true
    remaining -= 1
    cursor = addUtcDays(cursor, 1)
  }
  return false
}

/**
 * Dropping a later linked item onto a day that already holds an earlier
 * item on the same layer requires an explicit overlap choice.
 */
export function needsLinkedOverlapChooser(
  calendar: Pick<Calendar, 'layers' | 'scheduledItems' | 'includeWeekends' | 'includeExceptions'>,
  scheduledItemId: string,
  dropDate: Date
): boolean {
  const item = calendar.scheduledItems.find((entry) => entry.id === scheduledItemId)
  if (!item) return false
  if (!layerAllowsChain(calendar, item.layerKey)) return false

  const itemSequence = sequenceOf(item)

  return calendar.scheduledItems.some(
    (candidate) =>
      candidate.id !== item.id &&
      candidate.layerKey === item.layerKey &&
      sequenceOf(candidate) < itemSequence &&
      itemOccupiesDay(calendar, candidate, dropDate)
  )
}
