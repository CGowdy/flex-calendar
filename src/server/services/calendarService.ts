import { Types } from 'mongoose'

import {
  CalendarModel,
  type Calendar,
  type CalendarDocument,
  type CalendarLayer,
  type ScheduledItem,
} from '../models/calendarModel.js'
import type {
  CalendarDTO,
  CalendarLayerDTO,
  CalendarEventDTO,
  CalendarSummaryDTO,
} from '../types/calendar.js'
import type {
  AddScheduledItemInput,
  CreateCalendarInput,
  CreateLayerInput,
  ShiftScheduledItemsInput,
  SplitScheduledItemInput,
  UnsplitScheduledItemInput,
  UpdateCalendarInput,
  UpdateExceptionsInput,
} from '../schemas/calendarSchemas.js'
import {
  addDays,
  addValidSchoolDays,
  buildExceptionLookup,
  countValidDaySpan,
  generateValidSchoolDates,
  getBlockedDatesForLayer,
  nextSchoolDate,
  normalizeDate,
  normalizeDateInput,
  previousSchoolDate,
  subtractValidSchoolDays,
} from '../utils/dateUtils.js'
import { nanoid } from '../utils/id.js'

type ScheduledItemSubdocument = CalendarDocument['scheduledItems'][number]
type CalendarLayerSubdocument = CalendarDocument['layers'][number]

type LayerInput = {
  key: string
  name: string
  color?: string
  description?: string
  chainBehavior?: 'linked' | 'independent'
  autoShift?: boolean
  kind?: 'standard' | 'exception'
  respectsGlobalExceptions?: boolean
  titlePattern?: string
  templateConfig?: {
    mode?: 'generated' | 'manual'
    itemCount?: number
    titlePattern?: string
  }
}

const DEFAULT_LAYERS: Array<
  CalendarLayer & {
    templateConfig?: {
      mode: 'generated' | 'manual'
      itemCount?: number
      titlePattern?: string
    }
  }
> = [
  {
    key: 'reference',
    name: 'Reference Plan',
    color: '#2563eb',
    description: 'Template sequence used as the baseline plan.',
    autoShift: true,
    kind: 'standard',
    respectsGlobalExceptions: true,
    templateConfig: { mode: 'generated', itemCount: 170, titlePattern: 'Day {n}' },
  },
  {
    key: 'exceptions',
    name: 'Exceptions',
    color: '#f97316',
    description: 'Dates to skip (holidays, blackout days, pauses).',
    autoShift: false,
    kind: 'exception',
    respectsGlobalExceptions: false,
    templateConfig: { mode: 'manual' },
  },
]

/** Effective kind: legacy records keyed `exceptions` are exception layers even without `kind`. */
function isExceptionLayer(layer: { key: string; kind?: string } | undefined): boolean {
  return layer?.kind === 'exception' || layer?.key === 'exceptions'
}

function toLayerDTO(layer: CalendarLayer): CalendarLayerDTO {
  const kind: 'standard' | 'exception' = isExceptionLayer(layer) ? 'exception' : 'standard'

  return {
    key: layer.key,
    name: layer.name,
    color: layer.color ?? '',
    description: layer.description ?? '',
    chainBehavior: layer.autoShift ? 'linked' : 'independent',
    kind,
    respectsGlobalExceptions: layer.respectsGlobalExceptions ?? true,
  }
}

function toCalendarEventDTO(item: ScheduledItem): CalendarEventDTO {
  const enrichedItem = item as ScheduledItem & { id?: string }
  return {
    id: enrichedItem.id ?? enrichedItem._id,
    date: new Date(enrichedItem.date),
    layerKey: enrichedItem.layerKey,
    sequenceIndex: enrichedItem.sequenceIndex ?? enrichedItem.groupingSequence,
    title: enrichedItem.title,
    description: enrichedItem.description ?? '',
    notes: enrichedItem.notes ?? '',
    durationDays: enrichedItem.durationDays ?? 1,
    metadata: (enrichedItem.metadata ?? {}) as Record<string, unknown>,
    targetLayerKeys: enrichedItem.targetLayerKeys ?? undefined,
    splitGroupId: enrichedItem.splitGroupId,
    splitIndex: enrichedItem.splitIndex,
    splitTotal: enrichedItem.splitTotal,
  }
}

function toCalendarDTO(calendar: CalendarDocument): CalendarDTO {
  const json = calendar.toJSON() as unknown as Calendar & { id: string }

  return {
    id: json.id,
    name: json.name,
    presetKey: json.presetKey || json.source,
    startDate: json.startDate ? new Date(json.startDate) : null,
    includeWeekends: json.includeWeekends,
    includeExceptions:
      typeof json.includeExceptions === 'boolean'
        ? json.includeExceptions
        : Boolean(json.includeHolidays),
    layers: (json.layers ?? json.groupings ?? []).map((layer) =>
      toLayerDTO(layer as CalendarLayer)
    ),
    scheduledItems: (json.scheduledItems ?? json.days ?? []).map((item) =>
      toCalendarEventDTO(item as ScheduledItem)
    ),
  }
}

function toCalendarSummary(calendar: CalendarDocument): CalendarSummaryDTO {
  const dto = toCalendarDTO(calendar)
  return {
    id: dto.id,
    name: dto.name,
    presetKey: dto.presetKey,
    startDate: dto.startDate,
    layers: dto.layers,
  }
}

const DEFAULT_TEMPLATE_ITEM_COUNT = 170

function resolveChainBehavior(
  chainBehavior?: 'linked' | 'independent',
  autoShift?: boolean,
  kind: 'standard' | 'exception' = 'standard'
): boolean {
  // WHY: Exception layers are date blockers, never a chaining calendar.
  if (kind === 'exception') return false
  if (chainBehavior === 'linked') return true
  if (chainBehavior === 'independent') return false
  if (typeof autoShift === 'boolean') return autoShift
  return true
}

function layerAllowsChain(
  layer: CalendarLayerSubdocument | CalendarLayer | undefined
): boolean {
  if (!layer) return false
  if (isExceptionLayer(layer)) return false
  return Boolean(layer.autoShift)
}

type NormalizedLayer = {
  layer: CalendarLayer
  templateConfig?: {
    mode: 'generated' | 'manual'
    itemCount?: number
    titlePattern?: string
  }
}

function normalizeLayers(layers: CreateCalendarInput['layers']): NormalizedLayer[] {
  if (!layers) {
    return DEFAULT_LAYERS.map((layer) => ({
      layer: {
        key: layer.key,
        name: layer.name,
        color: layer.color ?? '',
        description: layer.description ?? '',
        autoShift: layer.autoShift ?? true,
        kind: layer.kind ?? 'standard',
      } as CalendarLayer,
      templateConfig: layer.templateConfig,
    }))
  }

  const definedLayers = layers as LayerInput[]

  if (definedLayers.length === 0) {
    return []
  }

  return definedLayers.map((layer) => {
    const kind = isExceptionLayer(layer) ? 'exception' : 'standard'
    const providedTemplateConfig: NormalizedLayer['templateConfig'] | undefined =
      layer.templateConfig
        ? {
            mode: layer.templateConfig.mode ?? 'generated',
            itemCount: layer.templateConfig.itemCount,
            titlePattern: layer.templateConfig.titlePattern ?? layer.titlePattern,
          }
        : undefined

    const fallbackTemplateConfig: NormalizedLayer['templateConfig'] =
      kind === 'standard'
        ? {
            mode: 'generated' as const,
            itemCount:
              providedTemplateConfig?.itemCount ?? DEFAULT_TEMPLATE_ITEM_COUNT,
            titlePattern: providedTemplateConfig?.titlePattern ?? layer.titlePattern,
          }
        : { mode: 'manual' as const }

    const respectsGlobal =
      typeof layer.respectsGlobalExceptions === 'boolean'
        ? layer.respectsGlobalExceptions
        : true

    const normalized: NormalizedLayer = {
      layer: {
        key: layer.key,
        name: layer.name,
        color: layer.color ?? '',
        description: layer.description ?? '',
        autoShift: resolveChainBehavior(layer.chainBehavior, layer.autoShift, kind),
        kind,
        respectsGlobalExceptions:
          kind === 'exception' ? false : respectsGlobal,
      } as CalendarLayer,
      templateConfig: providedTemplateConfig ?? fallbackTemplateConfig,
    }

    if (layer.titlePattern && !normalized.templateConfig?.titlePattern) {
      normalized.templateConfig =
        normalized.templateConfig ?? { mode: 'generated' as const }
      normalized.templateConfig.titlePattern = layer.titlePattern
    }

    return normalized
  })
}

interface GenerateScheduledItemsParams {
  layerKey: string
  layerName: string
  itemCount: number
  startDate: Date
  includeWeekends: boolean
  titlePattern?: string
  templateItems: Array<{
    title: string
    description?: string
    durationDays?: number
  }>
}

function generateScheduledItemsForLayer({
  layerKey,
  layerName,
  itemCount,
  startDate,
  includeWeekends,
  titlePattern,
  templateItems,
  blockedDates,
}: GenerateScheduledItemsParams & { blockedDates?: Set<string> }): ScheduledItem[] {
  const scheduledItems: ScheduledItem[] = []

  // Generate all valid school dates upfront
  const validDates = generateValidSchoolDates(
    startDate,
    itemCount,
    includeWeekends,
    blockedDates
  )

  for (let index = 0; index < itemCount; index += 1) {
    const schoolDate = validDates[index]!
    const sequenceIndex = index + 1

    const templateEvent = templateItems[sequenceIndex - 1]
    const computedTitle =
      templateEvent?.title ??
      (titlePattern && titlePattern.includes('{n}')
        ? titlePattern.replace('{n}', String(sequenceIndex))
        : `${layerName} Item ${sequenceIndex}`)

    scheduledItems.push({
      _id: nanoid(),
      date: schoolDate,
      layerKey,
      sequenceIndex,
      title: computedTitle,
      description: templateEvent?.description ?? '',
      notes: '',
      durationDays: templateEvent?.durationDays ?? 1,
      metadata: {},
    })
  }

  return scheduledItems
}

export async function listCalendars(): Promise<CalendarSummaryDTO[]> {
  const calendars = await CalendarModel.find()
    .select(['name', 'startDate', 'layers'])
    .exec()

  return calendars.map((calendar: CalendarDocument) =>
    toCalendarSummary(calendar)
  )
}

export async function getCalendarById(
  calendarId: string
): Promise<CalendarDTO | null> {
  if (!Types.ObjectId.isValid(calendarId)) {
    return null
  }

  const calendar = await CalendarModel.findById(calendarId).exec()
  if (!calendar) {
    return null
  }

  return toCalendarDTO(calendar)
}

export class ExceptionLayerRequiredError extends Error {
  constructor(layerKey: string) {
    super(`Exception layer ${layerKey} does not exist`)
    this.name = 'ExceptionLayerRequiredError'
  }
}

export async function updateExceptions(
  calendarId: string,
  payload: UpdateExceptionsInput,
  options: { requireExistingLayer?: boolean } = {}
): Promise<CalendarDTO | null> {
  if (!Types.ObjectId.isValid(calendarId)) {
    return null
  }

  const calendar = await CalendarModel.findById(calendarId).exec()
  if (!calendar) return null

  // Ensure exceptions layer exists
  const exceptionsKey = payload.layerKey ?? 'exceptions'
  let exceptionsLayer = calendar.layers.find((l) => l.key === exceptionsKey)
  if (options.requireExistingLayer && !isExceptionLayer(exceptionsLayer)) {
    throw new ExceptionLayerRequiredError(exceptionsKey)
  }
  let layersChanged = false
  if (!exceptionsLayer) {
    exceptionsLayer = {
      key: exceptionsKey,
      name: 'Exceptions',
      color: '#f97316',
      description: 'Blocked/unavailable dates',
      autoShift: false,
      kind: 'exception',
    } as CalendarLayerSubdocument
    calendar.layers.push(exceptionsLayer)
    layersChanged = true
  } else if (exceptionsLayer.kind !== 'exception' || exceptionsLayer.autoShift) {
    // Ensure it's treated as exception
    exceptionsLayer.kind = 'exception'
    exceptionsLayer.autoShift = false
    layersChanged = true
  }

  const addEntries = payload.addEntries ?? []
  const removeDates = new Set((payload.removeDates ?? []).map(normalizeDateInput))
  const removeEntryIds = new Set(payload.removeEntryIds ?? [])

  // Remove requested exception events
  const removedDateKeys: string[] = []
  if (removeDates.size > 0 || removeEntryIds.size > 0) {
    calendar.scheduledItems = calendar.scheduledItems.filter((item) => {
      if (item.layerKey !== exceptionsKey) {
        return true
      }

      const dateKey = normalizeDateInput(String(item.date))
      const shouldRemoveByDate = removeDates.has(dateKey)
      const shouldRemoveById =
        removeEntryIds.size > 0 &&
        (removeEntryIds.has(item._id) ||
          removeEntryIds.has(
            (item as ScheduledItemSubdocument & { id?: string }).id ?? ''
          ))

      if (shouldRemoveByDate || shouldRemoveById) {
        removedDateKeys.push(dateKey)
        return false
      }

      return true
    }) as unknown as typeof calendar.scheduledItems
  }

  // Determine existing exception scopes to avoid duplicates
  const existingExceptionScopes = new Set(
    calendar.scheduledItems
      .filter((i) => i.layerKey === exceptionsKey)
      .map((i) => {
        const key = normalizeDateInput(String(i.date))
        const scope =
          i.targetLayerKeys && i.targetLayerKeys.length > 0
            ? [...i.targetLayerKeys].sort().join('|')
            : '*'
        return `${key}|${scope}`
      })
  )

  // Compute next sequence index for exceptions
  const currentMaxSeq = Math.max(
    0,
    ...calendar.scheduledItems
      .filter((i) => i.layerKey === exceptionsKey)
      .map((i) => i.sequenceIndex ?? i.groupingSequence ?? 0)
  )
  let nextSeq = currentMaxSeq + 1

  // Add requested exception events
  const addedDateKeys: string[] = []
  for (const entry of addEntries) {
    const iso = normalizeDateInput(entry.date)
    const sortedTargets =
      entry.targetLayerKeys && entry.targetLayerKeys.length > 0
        ? [...entry.targetLayerKeys].sort()
        : undefined
    const scopeKey = sortedTargets ? sortedTargets.join('|') : '*'
    const dedupeKey = `${iso}|${scopeKey}`
    if (existingExceptionScopes.has(dedupeKey)) continue
    existingExceptionScopes.add(dedupeKey)
    addedDateKeys.push(iso)

    calendar.scheduledItems.push({
      _id: nanoid(),
      date: new Date(iso),
      layerKey: exceptionsKey,
      sequenceIndex: nextSeq++,
      title: entry.title?.trim() || 'Exception',
      description: '',
      notes: '',
      durationDays: 1,
      metadata: {},
      targetLayerKeys: sortedTargets,
    } as unknown as ScheduledItemSubdocument)
  }

  // Reflow linked layers from the earliest affected date
  const changedDates = [
    ...addedDateKeys,
    ...removedDateKeys,
    ...Array.from(removeDates.values()),
  ]
  if (changedDates.length > 0 && calendar.includeExceptions) {
    const minChangedDate = new Date(
      changedDates.sort()[0] as string
    )

    const layerByKey = new Map(
      calendar.layers.map((layer: CalendarLayerSubdocument) => [layer.key, layer])
    )
    const exceptionLayerKeys = new Set(
      calendar.layers
        .filter((layer) => isExceptionLayer(layer))
        .map((layer) => layer.key)
    )
    const exceptionLookup = buildExceptionLookup({
      items: calendar.scheduledItems,
      exceptionLayerKeys,
    })
    const includeExceptions = calendar.includeExceptions

    const linkedLayerKeys = calendar.layers
      .filter((layer) => layer.autoShift)
      .map((layer) => layer.key)

    for (const layerKey of linkedLayerKeys) {
      const items = calendar.scheduledItems
        .filter((i) => i.layerKey === layerKey)
        .sort(
          (a, b) =>
            (a.sequenceIndex ?? a.groupingSequence) -
            (b.sequenceIndex ?? b.groupingSequence)
        )

      if (items.length === 0) continue

      // Find first item on/after the changed date
      const startIdx = items.findIndex(
        (i) => new Date(i.date).getTime() >= minChangedDate.getTime()
      )
      if (startIdx === -1) continue

      // Compute original gaps (in valid-day steps) between consecutive items from startIdx
      const gapSpans: number[] = []
      for (let i = startIdx; i < items.length - 1; i++) {
        const current = new Date(items[i]!.date)
        const next = new Date(items[i + 1]!.date)
        const nextLayer = layerByKey.get(items[i + 1]!.layerKey)
        const blockedDatesForNext =
          includeExceptions && nextLayer
            ? getBlockedDatesForLayer(
                nextLayer.key,
                exceptionLookup,
                nextLayer.respectsGlobalExceptions !== false
              )
            : includeExceptions
              ? exceptionLookup.global
              : undefined

        const span = countValidDaySpan(
          current,
          next,
          calendar.includeWeekends,
          blockedDatesForNext
        )
        gapSpans.push(span > 0 ? span : 1)
      }

      // Adjust the first affected item to a valid date (no weekend/exception)
      const first = items[startIdx]!
      const firstLayer = layerByKey.get(first.layerKey)
      const firstBlockedDates =
        includeExceptions && firstLayer
          ? getBlockedDatesForLayer(
              firstLayer.key,
              exceptionLookup,
              firstLayer.respectsGlobalExceptions !== false
            )
          : includeExceptions
            ? exceptionLookup.global
            : undefined
      const adjustedFirstDate = nextSchoolDate(
        new Date(first.date),
        calendar.includeWeekends,
        firstBlockedDates
      )
      first.date = adjustedFirstDate

      // Re-assign subsequent items preserving valid-day gaps
      let prev = adjustedFirstDate
      for (let i = startIdx + 1; i < items.length; i++) {
        const gap = gapSpans[i - (startIdx + 1)] ?? 1
        const nextLayer = layerByKey.get(items[i]!.layerKey)
        const blockedDates =
          includeExceptions && nextLayer
            ? getBlockedDatesForLayer(
                nextLayer.key,
                exceptionLookup,
                nextLayer.respectsGlobalExceptions !== false
              )
            : includeExceptions
              ? exceptionLookup.global
              : undefined
        const nextDate = addValidSchoolDays(
          prev,
          gap,
          calendar.includeWeekends,
          blockedDates
        )
        items[i]!.date = nextDate
        prev = nextDate
      }
    }
  }

  if (layersChanged) {
    calendar.markModified('layers')
  }
  calendar.markModified('scheduledItems')
  await calendar.save()
  return toCalendarDTO(calendar)
}

export async function addScheduledItem(
  calendarId: string,
  payload: AddScheduledItemInput
): Promise<CalendarDTO | null> {
  if (!Types.ObjectId.isValid(calendarId)) {
    return null
  }

  const calendar = await CalendarModel.findById(calendarId).exec()
  if (!calendar) {
    return null
  }

  const layer = calendar.layers.find(
    (entry: CalendarLayerSubdocument) => entry.key === payload.layerKey
  )
  if (!layer) {
    throw new Error('Layer not found')
  }

  const normalizedDate = new Date(payload.date)
  if (Number.isNaN(normalizedDate.getTime())) {
    throw new Error('Invalid date')
  }
  normalizedDate.setHours(0, 0, 0, 0)

  const newItem: ScheduledItemSubdocument = {
    _id: nanoid(),
    date: normalizedDate,
    layerKey: payload.layerKey,
    sequenceIndex: 1,
    title: payload.title.trim(),
    description: payload.description ?? '',
    notes: payload.notes ?? '',
    durationDays: payload.durationDays ?? 1,
    metadata: {},
  }

  calendar.scheduledItems.push(newItem)

  const layerItems = calendar.scheduledItems
    .filter((item: ScheduledItemSubdocument) => item.layerKey === payload.layerKey)
    .sort(
      (a: ScheduledItemSubdocument, b: ScheduledItemSubdocument) =>
        new Date(a.date).getTime() - new Date(b.date).getTime()
    )

  layerItems.forEach((item, index) => {
    item.sequenceIndex = index + 1
  })

  calendar.markModified('scheduledItems')
  await calendar.save()
  return toCalendarDTO(calendar)
}

export async function splitScheduledItem(
  calendarId: string,
  payload: SplitScheduledItemInput
): Promise<CalendarDTO | null> {
  if (!Types.ObjectId.isValid(calendarId)) {
    return null
  }

  const parts = Math.max(2, Math.min(payload.parts ?? 2, 6))
  const calendar = await CalendarModel.findById(calendarId).exec()
  if (!calendar) return null

  const targetItem = calendar.scheduledItems.find(
    (item: ScheduledItemSubdocument) => item._id === payload.scheduledItemId
  )
  if (!targetItem) {
    return null
  }

  if (targetItem.splitTotal && (targetItem.splitTotal ?? 1) > 1) {
    throw new Error('This event has already been split.')
  }

  const layer = calendar.layers.find((layer) => layer.key === targetItem.layerKey)
  if (!layer) {
    return null
  }

  const layerItems = calendar.scheduledItems
    .filter((item: ScheduledItemSubdocument) => item.layerKey === targetItem.layerKey)
    .sort(
      (a: ScheduledItemSubdocument, b: ScheduledItemSubdocument) =>
        (a.sequenceIndex ?? a.groupingSequence) - (b.sequenceIndex ?? b.groupingSequence)
    )
  const targetIdx = layerItems.findIndex((item) => item._id === targetItem._id)
  if (targetIdx === -1) {
    return null
  }

  const originalDates = new Map(
    layerItems.map((item) => [item._id, new Date(item.date)])
  )

  const exceptionLayerKeys = new Set(
    calendar.layers.filter((l) => isExceptionLayer(l)).map((l) => l.key)
  )
  const exceptionLookup = buildExceptionLookup({
    items: calendar.scheduledItems,
    exceptionLayerKeys,
  })
  const includeExceptions = calendar.includeExceptions
  const blockedDatesForLayer =
    includeExceptions
      ? getBlockedDatesForLayer(
          layer.key,
          exceptionLookup,
          layer.respectsGlobalExceptions !== false
        )
      : undefined

  const includeWeekends = calendar.includeWeekends
  const splitGroupId = nanoid()
  const baseTitle =
    targetItem.title.replace(/\s+\(Part\s+\d+\/\d+\)$/i, '').trim() || targetItem.title

  targetItem.splitGroupId = splitGroupId
  targetItem.splitIndex = 1
  targetItem.splitTotal = parts
  targetItem.title = `${baseTitle} (Part 1/${parts})`

  let previousDate = new Date(targetItem.date)

  for (let idx = 2; idx <= parts; idx += 1) {
    const nextDate = addValidSchoolDays(
      previousDate,
      1,
      includeWeekends,
      blockedDatesForLayer
    )
    const metadataCopy =
      targetItem.metadata && typeof targetItem.metadata === 'object'
        ? { ...targetItem.metadata }
        : {}

    const newPart: ScheduledItemSubdocument = {
      _id: nanoid(),
      date: nextDate,
      layerKey: targetItem.layerKey,
      sequenceIndex: 0,
      title: `${baseTitle} (Part ${idx}/${parts})`,
      description: targetItem.description,
      notes: targetItem.notes,
      durationDays: targetItem.durationDays,
      metadata: metadataCopy,
      targetLayerKeys: targetItem.targetLayerKeys
        ? [...targetItem.targetLayerKeys]
        : undefined,
      splitGroupId,
      splitIndex: idx,
      splitTotal: parts,
    }

    calendar.scheduledItems.push(newPart as ScheduledItemSubdocument)
    const createdPart = calendar.scheduledItems[
      calendar.scheduledItems.length - 1
    ] as ScheduledItemSubdocument
    layerItems.splice(
      targetIdx + idx - 1,
      0,
      createdPart as ScheduledItemSubdocument
    )
    previousDate = new Date(createdPart.date)
  }

  layerItems.forEach((item, index) => {
    item.sequenceIndex = index + 1
  })

  if (parts > 1) {
    for (let i = targetIdx + parts; i < layerItems.length; i += 1) {
      const item = layerItems[i]!
      const originalDate = originalDates.get(item._id)
      if (!originalDate) {
        continue
      }
      item.date = addValidSchoolDays(
        originalDate,
        parts - 1,
        includeWeekends,
        blockedDatesForLayer
      )
    }
  }

  calendar.markModified('scheduledItems')
  await calendar.save()
  return toCalendarDTO(calendar)
}

export async function unsplitScheduledItem(
  calendarId: string,
  payload: UnsplitScheduledItemInput
): Promise<CalendarDTO | null> {
  if (!Types.ObjectId.isValid(calendarId)) {
    return null
  }

  let calendar = await CalendarModel.findById(calendarId).exec()
  if (!calendar) {
    return null
  }

  let splitGroupId = payload.splitGroupId

  if (!splitGroupId) {
    const anchor = calendar.scheduledItems.find(
      (item: ScheduledItemSubdocument) => item._id === payload.scheduledItemId
    )
    if (!anchor?.splitGroupId) {
      return toCalendarDTO(calendar)
    }
    splitGroupId = anchor.splitGroupId
  }

  let groupParts = calendar.scheduledItems
    .filter((item: ScheduledItemSubdocument) => item.splitGroupId === splitGroupId)
    .sort(
      (a: ScheduledItemSubdocument, b: ScheduledItemSubdocument) =>
        (a.splitIndex ?? 0) - (b.splitIndex ?? 0)
    )

  if (groupParts.length < 2) {
    return toCalendarDTO(calendar)
  }

  const layerKey = groupParts[0]!.layerKey
  const gapDays = groupParts.length - 1

  if (gapDays > 0) {
    const lastPart = groupParts[groupParts.length - 1]!
    await shiftScheduledItems(calendarId, {
      scheduledItemId: lastPart._id,
      shiftByDays: -gapDays,
      layerKeys: [layerKey],
    })
    const refreshed = await CalendarModel.findById(calendarId).exec()
    if (!refreshed) {
      return null
    }
    calendar = refreshed
    groupParts = calendar.scheduledItems
      .filter((item: ScheduledItemSubdocument) => item.splitGroupId === splitGroupId)
      .sort(
        (a: ScheduledItemSubdocument, b: ScheduledItemSubdocument) =>
          (a.splitIndex ?? 0) - (b.splitIndex ?? 0)
      )
  }

  const [firstPart, ...restParts] = groupParts
  const baseTitle =
    firstPart!.title.replace(/\s+\(Part\s+\d+\/\d+\)$/i, '').trim() || firstPart!.title

  firstPart!.splitGroupId = undefined
  firstPart!.splitIndex = undefined
  firstPart!.splitTotal = undefined
  firstPart!.title = baseTitle

  if (restParts.length > 0) {
    const removalIds = new Set(restParts.map((item) => item._id))
    calendar.scheduledItems = calendar.scheduledItems.filter(
      (item: ScheduledItemSubdocument) => !removalIds.has(item._id)
    ) as typeof calendar.scheduledItems
  }

  calendar.markModified('scheduledItems')
  await calendar.save()
  return toCalendarDTO(calendar)
}

export async function createCalendar(
  payload: CreateCalendarInput
): Promise<CalendarDTO> {
  const includeWeekends = payload.includeWeekends ?? false
  const includeExceptions = payload.includeExceptions ?? false
  const startDate = payload.startDate ? new Date(payload.startDate) : null
  const normalizedLayers = normalizeLayers(payload.layers)
  const templateItemsByLayer = new Map(
    Object.entries(payload.templateItemsByLayer ?? {})
  )

  const layerKeySet = new Set(normalizedLayers.map(({ layer }) => layer.key))
  const standardLayerKeys = new Set(
    normalizedLayers
      .filter(({ layer }) => !isExceptionLayer(layer))
      .map(({ layer }) => layer.key)
  )

  function ensureExceptionLayer(layerKey?: string): string {
    const desiredKey = layerKey ?? 'exceptions'
    if (!layerKeySet.has(desiredKey)) {
      normalizedLayers.push({
        layer: {
          key: desiredKey,
          name: 'Exceptions',
          color: '#f97316',
          description: 'Blocked/unavailable dates',
          autoShift: false,
          kind: 'exception',
          respectsGlobalExceptions: false,
        } as CalendarLayer,
        templateConfig: { mode: 'manual' as const },
      })
      layerKeySet.add(desiredKey)
    }
    return desiredKey
  }

  const exceptionSequences = new Map<string, number>()
  const initialExceptionItems: ScheduledItem[] = []
  const dedupeKeys = new Set<string>()

  for (const entry of payload.initialExceptions ?? []) {
    if (!entry?.date) continue
    const normalizedDate = normalizeDateInput(entry.date)
    const exceptionLayerKey = ensureExceptionLayer(entry.layerKey)
    const allowedTargets =
      entry.targetLayerKeys?.filter((key) => standardLayerKeys.has(key)) ?? []
    const scopeKey =
      allowedTargets.length > 0
        ? allowedTargets.slice().sort().join('|')
        : 'global'
    const dedupeKey = `${exceptionLayerKey}|${normalizedDate}|${scopeKey}`
    if (dedupeKeys.has(dedupeKey)) {
      continue
    }
    dedupeKeys.add(dedupeKey)

    const sequenceIndex = (exceptionSequences.get(exceptionLayerKey) ?? 0) + 1
    exceptionSequences.set(exceptionLayerKey, sequenceIndex)

    initialExceptionItems.push({
      _id: nanoid(),
      date: new Date(normalizedDate),
      layerKey: exceptionLayerKey,
      sequenceIndex,
      title: entry.title?.trim() || 'Exception',
      description: '',
      notes: '',
      durationDays: 1,
      metadata: {},
      targetLayerKeys: allowedTargets.length > 0 ? allowedTargets : undefined,
    })
  }

  const exceptionLayerKeys = new Set(
    normalizedLayers
      .filter(({ layer }) => isExceptionLayer(layer))
      .map(({ layer }) => layer.key)
  )

  const exceptionLookup =
    includeExceptions && initialExceptionItems.length > 0
      ? buildExceptionLookup({
          items: initialExceptionItems,
          exceptionLayerKeys,
        })
      : null

  const scheduledItemsFromLayers =
    startDate === null
      ? []
      : normalizedLayers.flatMap(({ layer, templateConfig }) => {
          if (isExceptionLayer(layer) || templateConfig?.mode === 'manual') {
            return []
          }

          const itemCount =
            templateConfig?.itemCount ?? DEFAULT_TEMPLATE_ITEM_COUNT

          const blockedDates =
            includeExceptions && exceptionLookup
              ? getBlockedDatesForLayer(
                  layer.key,
                  exceptionLookup,
                  layer.respectsGlobalExceptions !== false
                )
              : undefined

          return generateScheduledItemsForLayer({
            layerKey: layer.key,
            layerName: layer.name,
            includeWeekends,
            startDate,
            itemCount,
            titlePattern: templateConfig?.titlePattern,
            templateItems: templateItemsByLayer.get(layer.key) ?? [],
            blockedDates,
          })
        })

  const scheduledItems = [...scheduledItemsFromLayers, ...initialExceptionItems]

  const calendar = await CalendarModel.create({
    name: payload.name,
    presetKey: payload.presetKey ?? payload.source ?? 'custom',
    startDate,
    includeWeekends,
    includeExceptions,
    layers: normalizedLayers.map(({ layer }) => layer),
    scheduledItems,
  })

  return toCalendarDTO(calendar)
}

/**
 * After an exception lands on a new date, push items that the exception now blocks
 * to the next available day. Linked layers chain-reflow followers (preserving the
 * valid-day gaps measured before the move); independent layers move only the
 * bumped items. The exception itself is never shifted here.
 */
function displaceItemsBlockedByException({
  calendar,
  exception,
  exceptionLayerKeys,
  lookupBeforeMove,
}: {
  calendar: CalendarDocument
  exception: ScheduledItemSubdocument
  exceptionLayerKeys: Set<string>
  lookupBeforeMove: ReturnType<typeof buildExceptionLookup>
}): void {
  const exceptionDateKey = normalizeDateInput(exception.date)
  const lookupAfterMove = buildExceptionLookup({
    items: calendar.scheduledItems,
    exceptionLayerKeys,
  })
  const targets =
    exception.targetLayerKeys && exception.targetLayerKeys.length > 0
      ? new Set(exception.targetLayerKeys)
      : null

  for (const layer of calendar.layers) {
    if (isExceptionLayer(layer)) continue
    const respectsGlobal = layer.respectsGlobalExceptions !== false
    const appliesToLayer = targets ? targets.has(layer.key) : respectsGlobal
    if (!appliesToLayer) continue

    const blockedAfter = getBlockedDatesForLayer(layer.key, lookupAfterMove, respectsGlobal)
    const layerItems = calendar.scheduledItems
      .filter((item) => item.layerKey === layer.key)
      .sort(
        (a, b) =>
          (a.sequenceIndex ?? a.groupingSequence) - (b.sequenceIndex ?? b.groupingSequence)
      )
    const startIdx = layerItems.findIndex(
      (item) => normalizeDateInput(item.date) === exceptionDateKey
    )
    if (startIdx === -1) continue

    if (!layerAllowsChain(layer)) {
      for (const item of layerItems) {
        if (normalizeDateInput(item.date) !== exceptionDateKey) continue
        item.date = nextSchoolDate(new Date(item.date), calendar.includeWeekends, blockedAfter)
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
    chain[0]!.date = previousDate
    for (let i = 1; i < chain.length; i++) {
      previousDate = addValidSchoolDays(
        previousDate,
        gapSpans[i - 1] ?? 0,
        calendar.includeWeekends,
        blockedAfter
      )
      chain[i]!.date = previousDate
    }
  }
}

export async function shiftScheduledItems(
  calendarId: string,
  payload: ShiftScheduledItemsInput
): Promise<CalendarDTO | null> {
  if (!Types.ObjectId.isValid(calendarId)) {
    return null
  }

  const delta = payload.shiftByDays
  if (delta === 0) {
    return getCalendarById(calendarId)
  }

  const calendar = await CalendarModel.findById(calendarId).exec()
  if (!calendar) {
    return null
  }

  const scheduledItemId = payload.scheduledItemId ?? payload.dayId
  const targetItem = calendar.scheduledItems.find(
    (item: ScheduledItemSubdocument) => item._id === scheduledItemId
  )
  if (!targetItem) {
    return null
  }

  // Default to only the target item's layer (single-layer chaining)
  const layerKeys =
    payload.layerKeys && payload.layerKeys.length > 0
      ? payload.layerKeys
      : [targetItem.layerKey]

  const layerByKey = new Map(
    calendar.layers.map((layer: CalendarLayerSubdocument) => [layer.key, layer])
  )
  const exceptionLayerKeys = new Set(
    calendar.layers
      .filter((layer: CalendarLayerSubdocument) => isExceptionLayer(layer))
      .map((layer) => layer.key)
  )
  const exceptionLookup = buildExceptionLookup({
    items: calendar.scheduledItems,
    exceptionLayerKeys,
  })
  const includeExceptions = calendar.includeExceptions

  // Calculate new date for target day (raw delta shift)
  const rawNewDate = addDays(targetItem.date, delta)

  // Validate and adjust target date to next valid school date if needed
  // This ensures the target day doesn't land on a weekend/holiday (unless weekends are included)
  const targetLayer = layerByKey.get(targetItem.layerKey)
  const targetIsExceptionLayer = isExceptionLayer(targetLayer)
  const targetBlockedDates =
    !targetIsExceptionLayer && includeExceptions && targetLayer
      ? getBlockedDatesForLayer(
          targetItem.layerKey,
          exceptionLookup,
          targetLayer.respectsGlobalExceptions !== false
        )
      : !targetIsExceptionLayer && includeExceptions
        ? exceptionLookup.global
        : undefined

  // WHY: Exception dates are absolute blockers — place them on the exact day requested.
  const newTargetDate = targetIsExceptionLayer
    ? rawNewDate
    : nextSchoolDate(rawNewDate, calendar.includeWeekends, targetBlockedDates)

  // Independent / exception layers move only the dragged item (no follower reflow).
  if (!layerAllowsChain(targetLayer)) {
    targetItem.date = newTargetDate
    if (targetIsExceptionLayer && includeExceptions) {
      displaceItemsBlockedByException({
        calendar,
        exception: targetItem,
        exceptionLayerKeys,
        lookupBeforeMove: exceptionLookup,
      })
    }
    calendar.markModified('scheduledItems')
    await calendar.save()
    return toCalendarDTO(calendar)
  }

  const chainingLayerKeys = layerKeys.filter((key) =>
    layerAllowsChain(layerByKey.get(key))
  )

  // Find the starting sequence for reflow
  const startingSequence =
    targetItem.sequenceIndex ?? targetItem.groupingSequence
  const targetDateKey = normalizeDate(newTargetDate)
  const precedingItems = calendar.scheduledItems
    .filter(
      (item: ScheduledItemSubdocument) =>
        chainingLayerKeys.includes(item.layerKey) &&
        (item.sequenceIndex ?? item.groupingSequence) < startingSequence
    )
    .sort(
      (a: ScheduledItemSubdocument, b: ScheduledItemSubdocument) =>
        (a.sequenceIndex ?? a.groupingSequence) -
        (b.sequenceIndex ?? b.groupingSequence)
    )
  const overlapsEarlier = precedingItems.some((item: ScheduledItemSubdocument) => {
    const duration = Math.max(1, item.durationDays ?? 1)
    const itemLayer = layerByKey.get(item.layerKey)
    const blocked =
      includeExceptions && itemLayer
        ? getBlockedDatesForLayer(
            itemLayer.key,
            exceptionLookup,
            itemLayer.respectsGlobalExceptions !== false
          )
        : includeExceptions
          ? exceptionLookup.global
          : undefined
    let remaining = duration
    let cursor = new Date(item.date)
    let guard = 0
    while (remaining > 0 && guard < 2000) {
      guard += 1
      cursor = nextSchoolDate(cursor, calendar.includeWeekends, blocked)
      if (normalizeDate(cursor) === targetDateKey) return true
      remaining -= 1
      cursor = addDays(cursor, 1)
    }
    return false
  })
  // WHY: omit flag = legacy overlap without renumber; promote only on explicit choice.
  const overlapResolution = payload.overlapResolution
  const shouldPromoteHead =
    overlapsEarlier && overlapResolution === 'new-chain-head'

  // WHY: push preceding items back first so the drop day is free before suffix reflow.
  if (overlapResolution === 'push-preceding' && precedingItems.length > 0) {
    const precedingGaps: number[] = []
    for (let i = 0; i < precedingItems.length - 1; i++) {
      const current = new Date(precedingItems[i]!.date)
      const next = new Date(precedingItems[i + 1]!.date)
      const nextLayer = layerByKey.get(precedingItems[i + 1]!.layerKey)
      const blockedDatesForNext =
        includeExceptions && nextLayer
          ? getBlockedDatesForLayer(
              nextLayer.key,
              exceptionLookup,
              nextLayer.respectsGlobalExceptions !== false
            )
          : includeExceptions
            ? exceptionLookup.global
            : undefined
      const span = countValidDaySpan(
        current,
        next,
        calendar.includeWeekends,
        blockedDatesForNext
      )
      // Preserve 0 for same-day stacks; clamp only absurd values.
      precedingGaps.push(span >= 0 && span < 1000 ? span : 1)
    }

    const lastPreceding = precedingItems[precedingItems.length - 1]!
    const lastLayer = layerByKey.get(lastPreceding.layerKey)
    const lastBlocked =
      includeExceptions && lastLayer
        ? getBlockedDatesForLayer(
            lastLayer.key,
            exceptionLookup,
            lastLayer.respectsGlobalExceptions !== false
          )
        : includeExceptions
          ? exceptionLookup.global
          : undefined
    let cursor = previousSchoolDate(
      newTargetDate,
      calendar.includeWeekends,
      lastBlocked
    )
    const precedingDates = new Array<Date>(precedingItems.length)
    precedingDates[precedingItems.length - 1] = cursor

    for (let i = precedingItems.length - 2; i >= 0; i--) {
      const span = precedingGaps[i] ?? 1
      const itemLayer = layerByKey.get(precedingItems[i]!.layerKey)
      const blockedDates =
        includeExceptions && itemLayer
          ? getBlockedDatesForLayer(
              itemLayer.key,
              exceptionLookup,
              itemLayer.respectsGlobalExceptions !== false
            )
          : includeExceptions
            ? exceptionLookup.global
            : undefined
      cursor = subtractValidSchoolDays(
        precedingDates[i + 1]!,
        span,
        calendar.includeWeekends,
        blockedDates
      )
      precedingDates[i] = cursor
    }

    for (let i = 0; i < precedingItems.length; i++) {
      precedingItems[i]!.date = precedingDates[i]!
    }
  }

  // Get all days that need to be reflowed, sorted by sequence
  const itemsToReflow = calendar.scheduledItems
    .filter(
      (item: ScheduledItemSubdocument) =>
        chainingLayerKeys.includes(item.layerKey) &&
        (item.sequenceIndex ?? item.groupingSequence) >= startingSequence
    )
    .sort(
      (a: ScheduledItemSubdocument, b: ScheduledItemSubdocument) =>
        (a.sequenceIndex ?? a.groupingSequence) -
        (b.sequenceIndex ?? b.groupingSequence)
    )

  if (itemsToReflow.length === 0) {
    // No items to reflow, just update target item
    targetItem.date = newTargetDate
  } else {
    // Ensure target day is first (sequence ties)
    const targetIndex = itemsToReflow.findIndex(
      (item: ScheduledItemSubdocument) => item._id === targetItem._id
    )
    if (targetIndex === -1) {
      targetItem.date = newTargetDate
    } else {
      if (targetIndex > 0) {
        const [targetInList] = itemsToReflow.splice(targetIndex, 1)
        if (targetInList) {
          itemsToReflow.unshift(targetInList)
        }
      }

      // Capture valid-day gaps between consecutive days
      const gapSpans: number[] = []
      for (let i = 0; i < itemsToReflow.length - 1; i++) {
        const current = new Date(itemsToReflow[i]!.date)
        const next = new Date(itemsToReflow[i + 1]!.date)
        const nextLayer = layerByKey.get(itemsToReflow[i + 1]!.layerKey)
        const blockedDatesForNext =
          includeExceptions && nextLayer
            ? getBlockedDatesForLayer(
                nextLayer.key,
                exceptionLookup,
                nextLayer.respectsGlobalExceptions !== false
              )
            : includeExceptions
              ? exceptionLookup.global
              : undefined
        const span = countValidDaySpan(
          current,
          next,
          calendar.includeWeekends,
          blockedDatesForNext
        )
        gapSpans.push(span > 0 ? span : 1)
      }

      // Set the target day's new date (it's the first in the reflow list)
      const firstItem = itemsToReflow[0]!
      firstItem.date = newTargetDate

      const remainingItems = itemsToReflow.slice(1)

      if (remainingItems.length > 0) {
        let previousDate = newTargetDate
        for (let i = 0; i < remainingItems.length; i++) {
          const span = gapSpans[i] ?? 1
          const itemLayer = layerByKey.get(remainingItems[i]!.layerKey)
          const blockedDates =
            includeExceptions && itemLayer
              ? getBlockedDatesForLayer(
                  itemLayer.key,
                  exceptionLookup,
                  itemLayer.respectsGlobalExceptions !== false
                )
              : includeExceptions
                ? exceptionLookup.global
                : undefined

          const nextDate = addValidSchoolDays(
            previousDate,
            span,
            calendar.includeWeekends,
            blockedDates
          )
          remainingItems[i]!.date = nextDate
          previousDate = nextDate
        }
      }
    }
  }

  if (shouldPromoteHead) {
    const layerItems = calendar.scheduledItems
      .filter((item: ScheduledItemSubdocument) => item.layerKey === targetItem.layerKey)
      .sort(
        (a: ScheduledItemSubdocument, b: ScheduledItemSubdocument) =>
          (a.sequenceIndex ?? a.groupingSequence) -
          (b.sequenceIndex ?? b.groupingSequence)
      )
    const moved = layerItems.find(
      (item: ScheduledItemSubdocument) => item._id === targetItem._id
    )
    if (moved) {
      const others = layerItems.filter(
        (item: ScheduledItemSubdocument) => item._id !== targetItem._id
      )
      ;[moved, ...others].forEach((item, index) => {
        item.sequenceIndex = index + 1
        if ('groupingSequence' in item) {
          item.groupingSequence = index + 1
        }
      })
    }
  }

  calendar.markModified('scheduledItems')
  await calendar.save()

  return toCalendarDTO(calendar)
}

export class LayerCreateViaUpdateForbiddenError extends Error {
  constructor(public readonly layerKey: string) {
    super(
      `Creating layer "${layerKey}" via calendar PATCH is not allowed in this mode`
    )
    this.name = 'LayerCreateViaUpdateForbiddenError'
  }
}

export async function updateCalendar(
  calendarId: string,
  payload: UpdateCalendarInput,
  options: { allowCreateLayers?: boolean } = {}
): Promise<CalendarDTO | null> {
  if (!Types.ObjectId.isValid(calendarId)) {
    return null
  }

  const calendar = await CalendarModel.findById(calendarId).exec()
  if (!calendar) return null

  const allowCreateLayers = options.allowCreateLayers !== false
  let modified = false

  if (payload.layers && payload.layers.length > 0) {
    const byKey = new Map(calendar.layers.map((layer) => [layer.key, layer]))
    for (const patch of payload.layers) {
      const target = byKey.get(patch.key)
      if (!target) {
        if (!allowCreateLayers) {
          throw new LayerCreateViaUpdateForbiddenError(patch.key)
        }
        if (!patch.name) {
          throw new Error(`Layer ${patch.key} requires a name when creating`)
        }
        const newLayer = buildNewLayer({ ...patch, name: patch.name })
        calendar.layers.push(newLayer)
        byKey.set(newLayer.key, newLayer)
        modified = true
        continue
      }
      if (typeof patch.name === 'string') target.name = patch.name
      if (typeof patch.color === 'string') target.color = patch.color
      if (typeof patch.description === 'string') target.description = patch.description
      if (typeof patch.chainBehavior === 'string') {
        // WHY: key `exceptions` is an exception layer even when stored kind is stale.
        target.autoShift = isExceptionLayer({
          key: target.key,
          kind: patch.kind ?? target.kind,
        })
          ? false
          : resolveChainBehavior(
              patch.chainBehavior,
              patch.autoShift,
              patch.kind ?? target.kind ?? 'standard'
            )
      } else if (typeof patch.autoShift === 'boolean') {
        target.autoShift = isExceptionLayer(target) ? false : patch.autoShift
      }
      if (typeof patch.kind === 'string') {
        target.kind = patch.kind
      }
      modified = true
    }
  }

  if (typeof payload.includeWeekends === 'boolean') {
    calendar.includeWeekends = payload.includeWeekends
    modified = true
  }
  if (typeof payload.includeExceptions === 'boolean') {
    calendar.includeExceptions = payload.includeExceptions
    modified = true
  }

  if (modified) {
    calendar.markModified('layers')
    await calendar.save()
  }

  return toCalendarDTO(calendar)
}

function buildNewLayer(input: {
  key: string
  name: string
  color?: string
  description?: string
  chainBehavior?: 'linked' | 'independent'
  autoShift?: boolean
  kind?: 'standard' | 'exception'
  respectsGlobalExceptions?: boolean
}): CalendarLayerSubdocument {
  const kind = isExceptionLayer(input) ? 'exception' : 'standard'
  return {
    key: input.key,
    name: input.name,
    color: input.color ?? '',
    description: input.description ?? '',
    autoShift: resolveChainBehavior(input.chainBehavior, input.autoShift, kind),
    kind,
    respectsGlobalExceptions:
      kind === 'exception' ? false : (input.respectsGlobalExceptions ?? true),
  }
}

export type CreateLayerResult =
  | { status: 'created'; calendar: CalendarDTO }
  | { status: 'notFound' }
  | { status: 'duplicateKey' }
  | { status: 'layerLimit'; maxLayers: number }

export async function createLayer(
  calendarId: string,
  input: CreateLayerInput,
  options: { maxLayers?: number } = {}
): Promise<CreateLayerResult> {
  if (!Types.ObjectId.isValid(calendarId)) {
    return { status: 'notFound' }
  }

  const filter: Record<string, unknown> = {
    _id: calendarId,
    'layers.key': { $ne: input.key },
  }
  if (options.maxLayers !== undefined) {
    // WHY: atomic cap — the push only matches while index maxLayers-1 is still empty.
    filter[`layers.${options.maxLayers - 1}`] = { $exists: false }
  }

  const updated = await CalendarModel.findOneAndUpdate(
    filter,
    { $push: { layers: buildNewLayer(input) } },
    { new: true }
  ).exec()
  if (updated) {
    return { status: 'created', calendar: toCalendarDTO(updated) }
  }

  const existing = await CalendarModel.findById(calendarId).exec()
  if (!existing) {
    return { status: 'notFound' }
  }
  if (existing.layers.some((layer) => layer.key === input.key)) {
    return { status: 'duplicateKey' }
  }
  return { status: 'layerLimit', maxLayers: options.maxLayers ?? existing.layers.length }
}

export async function deleteLayer(
  calendarId: string,
  layerKey: string
): Promise<CalendarDTO | null> {
  if (!Types.ObjectId.isValid(calendarId)) {
    return null
  }

  // WHY: one atomic $pull, so a delete never writes back a stale copy over a concurrent create.
  const updated = await CalendarModel.findOneAndUpdate(
    { _id: calendarId, 'layers.key': layerKey },
    { $pull: { layers: { key: layerKey }, scheduledItems: { layerKey } } },
    { new: true }
  ).exec()

  return updated ? toCalendarDTO(updated) : null
}

