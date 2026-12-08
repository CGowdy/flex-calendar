import type {
  Calendar,
  ScheduledItem,
  CalendarLayer,
  ShiftScheduledItemsRequest,
} from '../types/calendar'
import { isExceptionLayer } from '../utils/isExceptionLayer'
import { buildExceptionLookup, type ExceptionLookup } from './useExceptionLookup'

function addDays(date: Date, days: number): Date {
  const result = new Date(date)
  result.setUTCDate(result.getUTCDate() + days)
  return result
}

function isWeekend(date: Date): boolean {
  const day = date.getUTCDay()
  return day === 0 || day === 6
}

function normalizeDate(date: Date): string {
  const d = new Date(date)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

function getBlockedDatesForLayer(
  layerKey: string,
  lookup: ExceptionLookup,
  respectsGlobal: boolean
): Set<string> | undefined {
  const perLayerSet = lookup.perLayer[layerKey]
  if (!respectsGlobal && !perLayerSet) {
    return undefined
  }
  if (!respectsGlobal) {
    return perLayerSet
  }

  if (lookup.global.size === 0 && !perLayerSet) {
    return undefined
  }

  const combined = new Set<string>()
  lookup.global.forEach((value) => combined.add(value))
  if (perLayerSet) {
    perLayerSet.forEach((value) => combined.add(value))
  }
  return combined
}

function countValidDaySpan(
  startDate: Date,
  endDate: Date,
  includeWeekends: boolean,
  holidayDates?: Set<string>
): number {
  const startTime = startDate.getTime()
  const endTime = endDate.getTime()

  if (startTime === endTime) {
    return 0
  }

  const [earlier, later] =
    startTime <= endTime ? [startDate, endDate] : [endDate, startDate]

  const targetKey = normalizeDate(later)
  if (normalizeDate(earlier) === targetKey) {
    return 0
  }

  let steps = 0
  let cursor = addDays(earlier, 1)
  let guard = 0

  while (guard < 2000) {
    const next = nextSchoolDate(cursor, includeWeekends, holidayDates)
    steps += 1
    // WHY: an endpoint on a blocked day (e.g. a stored weekend item) is never hit exactly;
    // stop at the first valid day on/after it instead of running to the guard.
    if (normalizeDate(next) >= targetKey) {
      return steps
    }
    cursor = addDays(next, 1)
    guard += 1
  }

  return steps
}

function addValidSchoolDays(
  date: Date,
  steps: number,
  includeWeekends: boolean,
  holidayDates?: Set<string>
): Date {
  if (steps <= 0) {
    return new Date(date)
  }

  let result = new Date(date)
  let cursor = addDays(result, 1)

  for (let i = 0; i < steps; i++) {
    result = nextSchoolDate(cursor, includeWeekends, holidayDates)
    cursor = addDays(result, 1)
  }

  return result
}

function nextSchoolDate(
  currentDate: Date,
  includeWeekends: boolean,
  holidayDates?: Set<string>
): Date {
  let candidate = new Date(currentDate)

  if (includeWeekends && (!holidayDates || holidayDates.size === 0)) {
    return candidate
  }

  while (true) {
    if (!includeWeekends && isWeekend(candidate)) {
      candidate = addDays(candidate, 1)
      continue
    }

    if (holidayDates && holidayDates.has(normalizeDate(candidate))) {
      candidate = addDays(candidate, 1)
      continue
    }

    break
  }

  return candidate
}

function previousSchoolDate(
  currentDate: Date,
  includeWeekends: boolean,
  holidayDates?: Set<string>
): Date {
  let candidate = addDays(currentDate, -1)
  let guard = 0
  while (guard < 2000) {
    if (!includeWeekends && isWeekend(candidate)) {
      candidate = addDays(candidate, -1)
      guard += 1
      continue
    }
    if (holidayDates && holidayDates.has(normalizeDate(candidate))) {
      candidate = addDays(candidate, -1)
      guard += 1
      continue
    }
    return candidate
  }
  return candidate
}

function subtractValidSchoolDays(
  date: Date,
  steps: number,
  includeWeekends: boolean,
  holidayDates?: Set<string>
): Date {
  if (steps <= 0) {
    return new Date(date)
  }

  let result = new Date(date)
  for (let i = 0; i < steps; i++) {
    result = previousSchoolDate(result, includeWeekends, holidayDates)
  }
  return result
}

function promoteMovedItemToChainHead(
  items: ScheduledItem[],
  layerKey: string,
  movedItemId: string
): ScheduledItem[] {
  const layerItems = items
    .filter((item) => item.layerKey === layerKey)
    .sort((a, b) => (a.sequenceIndex ?? 0) - (b.sequenceIndex ?? 0))
  const moved = layerItems.find((item) => item.id === movedItemId)
  if (!moved) return items

  const others = layerItems.filter((item) => item.id !== movedItemId)
  const reordered = [moved, ...others]
  const sequenceById = new Map<string, number>()
  reordered.forEach((item, index) => {
    sequenceById.set(item.id, index + 1)
  })

  return items.map((item) => {
    const nextSequence = sequenceById.get(item.id)
    if (nextSequence === undefined) return item
    return { ...item, sequenceIndex: nextSequence }
  })
}

function toEffectiveLayerKeys(
  calendar: Calendar,
  explicitKeys?: string[],
  targetLayerKey?: string
): Set<string> {
  if (explicitKeys && explicitKeys.length > 0) {
    return new Set(explicitKeys)
  }

  // Default to only the target item's layer (single-layer chaining)
  if (targetLayerKey) {
    return new Set([targetLayerKey])
  }

  // Fallback: if no target layer specified, return empty set (shouldn't happen in practice)
  return new Set()
}

function layerAllowsChain(layer: CalendarLayer | undefined): boolean {
  if (!layer) return false
  if (isExceptionLayer(layer)) return false
  return layer.chainBehavior === 'linked'
}

/**
 * Mirrors the server: after an exception lands on a new date, push items it now blocks
 * to the next available day. Linked layers chain-reflow followers (gaps measured before
 * the move); independent layers move only the bumped items. Returns new scheduled items.
 */
function displaceItemsBlockedByException(
  calendar: Calendar,
  exception: ScheduledItem,
  lookupBeforeMove: ExceptionLookup
): ScheduledItem[] {
  const exceptionDateKey = normalizeDate(new Date(exception.date))
  const lookupAfterMove = buildExceptionLookup(calendar)
  const targets =
    exception.targetLayerKeys && exception.targetLayerKeys.length > 0
      ? new Set(exception.targetLayerKeys)
      : null
  const nextDates = new Map<string, Date>()

  for (const layer of calendar.layers) {
    if (isExceptionLayer(layer)) continue
    const respectsGlobal = layer.respectsGlobalExceptions !== false
    const appliesToLayer = targets ? targets.has(layer.key) : respectsGlobal
    if (!appliesToLayer) continue

    const blockedAfter = getBlockedDatesForLayer(layer.key, lookupAfterMove, respectsGlobal)
    const layerItems = calendar.scheduledItems
      .filter((item) => item.layerKey === layer.key)
      .sort((a, b) => (a.sequenceIndex ?? 0) - (b.sequenceIndex ?? 0))
    const startIdx = layerItems.findIndex(
      (item) => normalizeDate(new Date(item.date)) === exceptionDateKey
    )
    if (startIdx === -1) continue

    if (!layerAllowsChain(layer)) {
      for (const item of layerItems) {
        if (normalizeDate(new Date(item.date)) !== exceptionDateKey) continue
        nextDates.set(
          item.id,
          nextSchoolDate(new Date(item.date), calendar.includeWeekends, blockedAfter)
        )
      }
      continue
    }

    const blockedBefore = getBlockedDatesForLayer(layer.key, lookupBeforeMove, respectsGlobal)
    const chain = layerItems.slice(startIdx)
    const gapSpans: number[] = []
    for (let i = 0; i < chain.length - 1; i++) {
      // WHY: a 0 span keeps stacked same-day items together after the bump.
      gapSpans.push(
        countValidDaySpan(
          new Date(chain[i]!.date),
          new Date(chain[i + 1]!.date),
          calendar.includeWeekends,
          blockedBefore
        )
      )
    }

    let previousDate = nextSchoolDate(
      new Date(chain[0]!.date),
      calendar.includeWeekends,
      blockedAfter
    )
    nextDates.set(chain[0]!.id, previousDate)
    for (let i = 1; i < chain.length; i++) {
      previousDate = addValidSchoolDays(
        previousDate,
        gapSpans[i - 1] ?? 0,
        calendar.includeWeekends,
        blockedAfter
      )
      nextDates.set(chain[i]!.id, previousDate)
    }
  }

  return calendar.scheduledItems.map((item) => {
    const nextDate = nextDates.get(item.id)
    return nextDate ? { ...item, date: nextDate.toISOString() } : item
  })
}

export function useScheduleAdjuster() {
  function shiftScheduledItemsLocally(
    calendar: Calendar,
    payload: ShiftScheduledItemsRequest
  ): Calendar {
    const workingCopy = JSON.parse(JSON.stringify(calendar)) as Calendar

    if (payload.shiftByDays === 0) {
      return workingCopy
    }

    const targetId = payload.scheduledItemId
    const targetItem = workingCopy.scheduledItems.find(
      (item) => item.id === targetId
    )
    if (!targetItem) {
      return workingCopy
    }

    const effectiveLayerKeys = toEffectiveLayerKeys(
      workingCopy,
      payload.layerKeys,
      targetItem.layerKey
    )

    const exceptionLookup = buildExceptionLookup(workingCopy)

    const targetLayer = workingCopy.layers.find((l) => l.key === targetItem.layerKey)
    const targetIsExceptionLayer = isExceptionLayer(targetLayer)
    const targetBlockedDates =
      !targetIsExceptionLayer && workingCopy.includeExceptions && targetLayer
        ? getBlockedDatesForLayer(
            targetItem.layerKey,
            exceptionLookup,
            targetLayer.respectsGlobalExceptions !== false
          )
        : !targetIsExceptionLayer && workingCopy.includeExceptions
          ? exceptionLookup.global
          : undefined

    const rawNewDate = addDays(new Date(targetItem.date), payload.shiftByDays)

    // WHY: Exception dates are absolute blockers — place them on the exact day requested.
    const newTargetDate = targetIsExceptionLayer
      ? rawNewDate
      : nextSchoolDate(
          rawNewDate,
          workingCopy.includeWeekends,
          targetBlockedDates
        )

    // Independent / exception layers move only the dragged item (no follower reflow).
    if (!layerAllowsChain(targetLayer)) {
      const movedTarget = { ...targetItem, date: newTargetDate.toISOString() }
      const updatedItems = workingCopy.scheduledItems.map((item) =>
        item.id === targetItem.id ? movedTarget : item
      )
      const moved = { ...workingCopy, scheduledItems: updatedItems }
      if (targetIsExceptionLayer && workingCopy.includeExceptions) {
        moved.scheduledItems = displaceItemsBlockedByException(
          moved,
          movedTarget,
          exceptionLookup
        )
      }
      return moved
    }

    const chainingLayerKeys = new Set(
      [...effectiveLayerKeys].filter((key) =>
        layerAllowsChain(workingCopy.layers.find((layer) => layer.key === key))
      )
    )

    const startingSequence = targetItem.sequenceIndex ?? 0
    const targetDateKey = normalizeDate(newTargetDate)
    const precedingItems = workingCopy.scheduledItems
      .filter(
        (item) =>
          chainingLayerKeys.has(item.layerKey) &&
          (item.sequenceIndex ?? 0) < startingSequence
      )
      .sort((a, b) => (a.sequenceIndex ?? 0) - (b.sequenceIndex ?? 0))
    const overlapsEarlier = precedingItems.some((item) => {
      const startKey = normalizeDate(new Date(item.date))
      const duration = Math.max(1, item.durationDays ?? 1)
      if (duration <= 1) return startKey === targetDateKey
      // WHY: multi-day items occupy continuation days on the grid too.
      const start = new Date(item.date)
      for (let offset = 0; offset < duration; offset++) {
        if (normalizeDate(addDays(start, offset)) === targetDateKey) return true
      }
      return false
    })
    // WHY: omit flag = legacy overlap without renumber; promote only on explicit choice.
    const overlapResolution = payload.overlapResolution
    const shouldPromoteHead =
      overlapsEarlier && overlapResolution === 'new-chain-head'

    const updatedItemsMap = new Map<string, ScheduledItem>()
    for (const item of workingCopy.scheduledItems) {
      updatedItemsMap.set(item.id, item)
    }

    // WHY: push preceding items back first so the drop day is free before suffix reflow.
    if (overlapResolution === 'push-preceding' && precedingItems.length > 0) {
      const precedingGaps: number[] = []
      for (let i = 0; i < precedingItems.length - 1; i++) {
        const current = new Date(precedingItems[i]!.date)
        const next = new Date(precedingItems[i + 1]!.date)
        const nextLayer = workingCopy.layers.find(
          (layer) => layer.key === precedingItems[i + 1]!.layerKey
        )
        const blockedDatesForNext =
          workingCopy.includeExceptions && nextLayer
            ? getBlockedDatesForLayer(
                nextLayer.key,
                exceptionLookup,
                nextLayer.respectsGlobalExceptions !== false
              )
            : workingCopy.includeExceptions
              ? exceptionLookup.global
              : undefined
        const span = countValidDaySpan(
          current,
          next,
          workingCopy.includeWeekends,
          blockedDatesForNext
        )
        // Preserve 0 for same-day stacks; clamp only absurd values.
        precedingGaps.push(span >= 0 && span < 1000 ? span : 1)
      }

      const lastPrecedingLayer = workingCopy.layers.find(
        (layer) => layer.key === precedingItems[precedingItems.length - 1]!.layerKey
      )
      const lastBlocked =
        workingCopy.includeExceptions && lastPrecedingLayer
          ? getBlockedDatesForLayer(
              lastPrecedingLayer.key,
              exceptionLookup,
              lastPrecedingLayer.respectsGlobalExceptions !== false
            )
          : workingCopy.includeExceptions
            ? exceptionLookup.global
            : undefined
      let cursor = previousSchoolDate(
        newTargetDate,
        workingCopy.includeWeekends,
        lastBlocked
      )
      const precedingDates = new Array<Date>(precedingItems.length)
      precedingDates[precedingItems.length - 1] = cursor

      for (let i = precedingItems.length - 2; i >= 0; i--) {
        const span = precedingGaps[i] ?? 1
        const itemLayer = workingCopy.layers.find(
          (layer) => layer.key === precedingItems[i]!.layerKey
        )
        const blockedDates =
          workingCopy.includeExceptions && itemLayer
            ? getBlockedDatesForLayer(
                itemLayer.key,
                exceptionLookup,
                itemLayer.respectsGlobalExceptions !== false
              )
            : workingCopy.includeExceptions
              ? exceptionLookup.global
              : undefined
        cursor = subtractValidSchoolDays(
          precedingDates[i + 1]!,
          span,
          workingCopy.includeWeekends,
          blockedDates
        )
        precedingDates[i] = cursor
      }

      for (let i = 0; i < precedingItems.length; i++) {
        const item = precedingItems[i]!
        updatedItemsMap.set(item.id, {
          ...item,
          date: precedingDates[i]!.toISOString(),
        })
      }
    }

    const itemsToReflow = [...updatedItemsMap.values()]
      .filter(
        (item) =>
          chainingLayerKeys.has(item.layerKey) &&
          (item.sequenceIndex ?? 0) >= startingSequence
      )
      .sort((a, b) => (a.sequenceIndex ?? 0) - (b.sequenceIndex ?? 0))

    if (itemsToReflow.length === 0) {
      updatedItemsMap.set(targetItem.id, {
        ...targetItem,
        date: newTargetDate.toISOString(),
      })
      let scheduledItems = Array.from(updatedItemsMap.values())
      if (shouldPromoteHead) {
        scheduledItems = promoteMovedItemToChainHead(
          scheduledItems,
          targetItem.layerKey,
          targetItem.id
        )
      }
      return { ...workingCopy, scheduledItems }
    }

    const targetIndex = itemsToReflow.findIndex((item) => item.id === targetItem.id)
    if (targetIndex === -1) {
      updatedItemsMap.set(targetItem.id, {
        ...targetItem,
        date: newTargetDate.toISOString(),
      })
      let scheduledItems = Array.from(updatedItemsMap.values())
      if (shouldPromoteHead) {
        scheduledItems = promoteMovedItemToChainHead(
          scheduledItems,
          targetItem.layerKey,
          targetItem.id
        )
      }
      return { ...workingCopy, scheduledItems }
    }
    if (targetIndex > 0) {
      const [targetInList] = itemsToReflow.splice(targetIndex, 1)
      if (targetInList) {
        itemsToReflow.unshift(targetInList)
      }
    }

    const gapSpans: number[] = []
    for (let i = 0; i < itemsToReflow.length - 1; i++) {
      const current = new Date(itemsToReflow[i]!.date)
      const next = new Date(itemsToReflow[i + 1]!.date)
      const nextLayer = workingCopy.layers.find((l) => l.key === itemsToReflow[i + 1]!.layerKey)
      const blockedDatesForNext =
        workingCopy.includeExceptions && nextLayer
          ? getBlockedDatesForLayer(
              nextLayer.key,
              exceptionLookup,
              nextLayer.respectsGlobalExceptions !== false
            )
          : workingCopy.includeExceptions
            ? exceptionLookup.global
            : undefined
      const span = countValidDaySpan(
        current,
        next,
        workingCopy.includeWeekends,
        blockedDatesForNext
      )
      // Guard against invalid spans (shouldn't exceed reasonable bounds)
      const safeSpan = span > 0 && span < 1000 ? span : 1
      gapSpans.push(safeSpan)
    }

    const firstItem = itemsToReflow[0]!
    updatedItemsMap.set(firstItem.id, {
      ...firstItem,
      date: newTargetDate.toISOString(),
    })

    const remainingItems = itemsToReflow.slice(1)
    let previousDate = newTargetDate
    for (let i = 0; i < remainingItems.length; i++) {
      const item = remainingItems[i]!
      const span = gapSpans[i] ?? 1
      const itemLayer = workingCopy.layers.find((l) => l.key === item.layerKey)
      const blockedDates =
        workingCopy.includeExceptions && itemLayer
          ? getBlockedDatesForLayer(
              itemLayer.key,
              exceptionLookup,
              itemLayer.respectsGlobalExceptions !== false
            )
          : workingCopy.includeExceptions
            ? exceptionLookup.global
            : undefined
      const nextDate = addValidSchoolDays(
        previousDate,
        span,
        workingCopy.includeWeekends,
        blockedDates
      )
      updatedItemsMap.set(item.id, {
        ...item,
        date: nextDate.toISOString(),
      })
      previousDate = nextDate
    }

    let scheduledItems = Array.from(updatedItemsMap.values())
    if (shouldPromoteHead) {
      scheduledItems = promoteMovedItemToChainHead(
        scheduledItems,
        targetItem.layerKey,
        targetItem.id
      )
    }

    return {
      ...workingCopy,
      scheduledItems,
    }
  }

  function layerOptions(calendar: Calendar): Array<{
    key: string
    label: string
    chainBehavior: string
  }> {
    return calendar.layers.map((layer: CalendarLayer) => ({
      key: layer.key,
      label: layer.name,
      chainBehavior: layer.chainBehavior,
    }))
  }

  return {
    shiftScheduledItemsLocally,
    layerOptions,
  }
}

