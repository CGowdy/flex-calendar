import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'

import {
  createCalendar,
  createLayer,
  fetchCalendarById,
  fetchCalendars,
  createScheduledItem,
  deleteLayer,
  shiftScheduledItems,
  updateCalendarMeta,
  updateExceptions,
  splitScheduledItem,
  unsplitScheduledItem,
} from '@api/calendarApi'
import type { CalendarBackend } from '@api/calendarBackend'
import {
  LOCAL_DEMO_CALENDAR_ID,
  LOCAL_DEMO_MAX_LAYERS,
  createLocalDemoBackend,
} from '../demo/localDemoBackend'
import { isExceptionLayer } from '../utils/isExceptionLayer'
import type {
  Calendar,
  ScheduledItem,
  CalendarSummary,
  CreateCalendarRequest,
  ShiftScheduledItemsRequest,
  UpdateExceptionsRequest,
  SplitScheduledItemRequest,
  CreateScheduledItemRequest,
  UnsplitScheduledItemRequest,
} from '@/features/calendar/types/calendar'
import { useScheduleAdjuster } from '../composables/useScheduleAdjuster'
import { ApiError } from '../../../lib/apiClient'

interface LoadOptions {
  force?: boolean
}

const remoteBackend: CalendarBackend = {
  fetchCalendars,
  fetchCalendarById,
  createCalendar,
  shiftScheduledItems,
  updateCalendarMeta,
  createLayer,
  deleteLayer,
  updateExceptions,
  splitScheduledItem,
  unsplitScheduledItem,
  createScheduledItem,
}

export const useCalendarStore = defineStore('calendar', () => {
  const calendars = ref<CalendarSummary[]>([])
  const calendarsLoaded = ref(false)
  const activeCalendarId = ref<string | null>(null)
  const activeCalendar = ref<Calendar | null>(null)
  const isLoading = ref(false)
  const errorMessage = ref<string | null>(null)
  const backend = shallowRef<CalendarBackend>(remoteBackend)
  const isLocalDemo = ref(false)
  /** Max layers per calendar, or null when unlimited (set by the demo sandbox / DEMO_MODE). */
  const layerLimit = ref<number | null>(null)
  // WHY: bumped on every backend switch/reset so in-flight results from the old backend are dropped.
  let backendGeneration = 0
  const colorPersistTimers = new Map<string, number>()

  const adjuster = useScheduleAdjuster()

  /** Apply a backend result only if no backend switch/reset happened while it was in flight. */
  function commitCalendar(generation: number, updated: Calendar): boolean {
    if (generation !== backendGeneration) return false
    activeCalendar.value = updated
    calendars.value = calendars.value.map((summary) =>
      summary.id === updated.id ? updated : summary
    )
    return true
  }

  let inflightLoads = 0

  function beginLoad(): void {
    inflightLoads += 1
    isLoading.value = true
  }

  function endLoad(): void {
    inflightLoads = Math.max(0, inflightLoads - 1)
    isLoading.value = inflightLoads > 0
  }

  function reportError(generation: number, error: unknown, fallback: string): void {
    if (generation !== backendGeneration) return
    errorMessage.value = error instanceof Error ? error.message : fallback
  }

  function resetCalendarState(): void {
    backendGeneration += 1
    colorPersistTimers.forEach((timer) => clearTimeout(timer))
    colorPersistTimers.clear()
    calendars.value = []
    calendarsLoaded.value = false
    activeCalendarId.value = null
    activeCalendar.value = null
    hiddenLayerKeys.value = new Set()
    errorMessage.value = null
  }

  /** Swap in a fresh browser-memory sandbox (also used by Reset demo). */
  async function startLocalDemo(): Promise<Calendar> {
    backend.value = createLocalDemoBackend()
    isLocalDemo.value = true
    layerLimit.value = LOCAL_DEMO_MAX_LAYERS
    resetCalendarState()
    await loadCalendars({ force: true })
    return loadCalendar(LOCAL_DEMO_CALENDAR_ID, { force: true })
  }

  function switchToRemoteBackend(options: { layerLimit?: number | null } = {}): void {
    if (isLocalDemo.value) {
      backend.value = remoteBackend
      isLocalDemo.value = false
      resetCalendarState()
    }
    layerLimit.value = options.layerLimit ?? null
  }

  const linkedLayerKeys = computed(() =>
    activeCalendar.value
      ? activeCalendar.value.layers
          .filter((layer) => layer.chainBehavior === 'linked')
          .map((layer) => layer.key)
      : []
  )

  const hiddenLayerKeys = ref<Set<string>>(new Set())
  const visibleLayerKeys = computed<string[]>(() => {
    if (!activeCalendar.value) return []
    return activeCalendar.value.layers
      .map((layer) => layer.key)
      .filter((key) => !hiddenLayerKeys.value.has(key))
  })

  function setLayerVisibility(key: string, visible: boolean): void {
    const next = new Set(hiddenLayerKeys.value)
    if (visible) {
      next.delete(key)
    } else {
      next.add(key)
    }
    hiddenLayerKeys.value = next
  }

  function updateLayerColor(key: string, color: string): void {
    if (!activeCalendar.value) return
    const updated = {
      ...activeCalendar.value,
      layers: activeCalendar.value.layers.map((layer) =>
        layer.key === key ? { ...layer, color } : layer
      ),
    }
    activeCalendar.value = updated
    calendars.value = calendars.value.map((c) =>
      c.id === updated.id ? updated : c
    )
  }

  function updateLayerChainBehavior(
    key: string,
    chainBehavior: 'linked' | 'independent'
  ): void {
    if (!activeCalendar.value) return
    const target = activeCalendar.value.layers.find((layer) => layer.key === key)
    // WHY: Exception layers stay independent blockers — never a chaining calendar.
    if (isExceptionLayer(target) && chainBehavior === 'linked') {
      return
    }
    const updated = {
      ...activeCalendar.value,
      layers: activeCalendar.value.layers.map((layer) =>
        layer.key === key ? { ...layer, chainBehavior } : layer
      ),
    }
    activeCalendar.value = updated
    calendars.value = calendars.value.map((c) =>
      c.id === updated.id ? updated : c
    )
  }

  async function persistLayerColor(key: string, color: string): Promise<void> {
    if (!activeCalendar.value || !activeCalendarId.value) return
    const generation = backendGeneration
    const calendarId = activeCalendarId.value
    try {
      const updated = await backend.value.updateCalendarMeta(calendarId, {
        layers: [{ key, color }],
      })
      commitCalendar(generation, updated)
    } catch (error) {
      if (generation !== backendGeneration) return
      // revert local change if persisted call fails
      await loadCalendar(calendarId, { force: true })
      throw error
    }
  }

  async function persistLayerChainBehavior(
    key: string,
    chainBehavior: 'linked' | 'independent'
  ): Promise<void> {
    if (!activeCalendar.value || !activeCalendarId.value) return
    const target = activeCalendar.value.layers.find((layer) => layer.key === key)
    if (isExceptionLayer(target) && chainBehavior === 'linked') {
      return
    }
    const generation = backendGeneration
    const calendarId = activeCalendarId.value
    try {
      const updated = await backend.value.updateCalendarMeta(calendarId, {
        layers: [{ key, chainBehavior }],
      })
      commitCalendar(generation, updated)
    } catch (error) {
      if (generation !== backendGeneration) return
      await loadCalendar(calendarId, { force: true })
      throw error
    }
  }

  function schedulePersistLayerColor(key: string, color: string, waitMs = 1000) {
    const existing = colorPersistTimers.get(key)
    if (existing) {
      clearTimeout(existing)
    }
    const generation = backendGeneration
    const calendarId = activeCalendarId.value
    const timer = window.setTimeout(() => {
      colorPersistTimers.delete(key)
      if (generation !== backendGeneration || activeCalendarId.value !== calendarId) return
      void persistLayerColor(key, color)
    }, waitMs)
    colorPersistTimers.set(key, timer)
  }

  const scheduledItemsByLayer = computed<Record<string, ScheduledItem[]>>(() => {
    if (!activeCalendar.value) {
      return {}
    }

    return activeCalendar.value.scheduledItems.reduce<
      Record<string, ScheduledItem[]>
    >((acc, item) => {
      if (!acc[item.layerKey]) {
        acc[item.layerKey] = []
      }
      acc[item.layerKey]!.push(item)
        return acc
    }, {})
  })

  function slugify(value: string): string {
    return value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
  }

  function generateLayerKey(name: string, kind: 'standard' | 'exception'): string {
    const existing = new Set(
      activeCalendar.value?.layers.map((layer) => layer.key) ?? []
    )
    // WHY: the server treats a layer keyed `exceptions` as an exception layer.
    if (kind !== 'exception') existing.add('exceptions')
    const base = slugify(name) || 'layer'
    let candidate = base
    let suffix = 1
    while (existing.has(candidate)) {
      candidate = `${base}-${suffix}`
      suffix += 1
    }
    return candidate
  }

  async function loadCalendars(options: LoadOptions = {}): Promise<void> {
    if (calendarsLoaded.value && !options.force) {
      return
    }

    beginLoad()
    errorMessage.value = null
    const generation = backendGeneration
    try {
      const list = await backend.value.fetchCalendars()
      if (generation !== backendGeneration) return
      calendars.value = list
      calendarsLoaded.value = true
    } catch (error) {
      reportError(generation, error, 'Failed to load calendars')
      throw error
    } finally {
      endLoad()
    }
  }

  async function loadCalendar(
    calendarId: string,
    options: LoadOptions = {}
  ): Promise<Calendar> {
    if (
      activeCalendar.value &&
      activeCalendar.value.id === calendarId &&
      !options.force
    ) {
      return activeCalendar.value
    }

    beginLoad()
    errorMessage.value = null
    const generation = backendGeneration
    try {
      const calendar = await backend.value.fetchCalendarById(calendarId)
      if (generation !== backendGeneration) return calendar
      activeCalendarId.value = calendarId
      activeCalendar.value = calendar
      if (!calendars.value.some((summary) => summary.id === calendarId)) {
        calendars.value = [...calendars.value, calendar]
      }
      return calendar
    } catch (error) {
      reportError(generation, error, 'Failed to load calendar')
      throw error
    } finally {
      endLoad()
    }
  }

  async function createCalendarAndSelect(
    payload: CreateCalendarRequest
  ): Promise<Calendar> {
    beginLoad()
    errorMessage.value = null
    const generation = backendGeneration
    try {
      const calendar = await backend.value.createCalendar(payload)
      if (generation !== backendGeneration) return calendar
      calendars.value = [...calendars.value, calendar]
      activeCalendarId.value = calendar.id
      activeCalendar.value = calendar
      return calendar
    } catch (error) {
      reportError(generation, error, 'Failed to create calendar')
      throw error
    } finally {
      endLoad()
    }
  }

  async function createLayerForActiveCalendar(options: {
    name: string
    color?: string
    chainBehavior?: 'linked' | 'independent'
    kind?: 'standard' | 'exception'
  }): Promise<Calendar | null> {
    if (!activeCalendar.value || !activeCalendarId.value) {
      throw new Error('Select a calendar before adding layers')
    }

    const trimmedName = options.name.trim()
    if (!trimmedName) {
      throw new Error('Layer name is required')
    }

    if (layerLimit.value !== null && activeCalendar.value.layers.length >= layerLimit.value) {
      throw new Error(
        `This demo is limited to ${layerLimit.value} layers. Delete a layer to add another.`
      )
    }

    const kind = options.kind ?? 'standard'
    const key = generateLayerKey(trimmedName, kind)
    const generation = backendGeneration
    const calendarId = activeCalendarId.value
    try {
      const updated = await backend.value.createLayer(calendarId, {
        key,
        name: trimmedName,
        color: options.color ?? '#64748b',
        description: '',
        chainBehavior: options.chainBehavior ?? 'linked',
        kind,
      })
      commitCalendar(generation, updated)
      return updated
    } catch (error) {
      // WHY: a stale layer count let the user try; refresh so the inline cap message shows.
      if (
        error instanceof ApiError &&
        (error.details as { code?: string } | undefined)?.code === 'demo_layer_limit_reached' &&
        generation === backendGeneration
      ) {
        await loadCalendar(calendarId, { force: true })
      }
      throw error
    }
  }

  async function deleteLayerForActiveCalendar(layerKey: string): Promise<Calendar | null> {
    if (!activeCalendar.value || !activeCalendarId.value) {
      throw new Error('Select a calendar before deleting layers')
    }

    beginLoad()
    errorMessage.value = null
    const generation = backendGeneration
    try {
      const updated = await backend.value.deleteLayer(activeCalendarId.value, layerKey)
      commitCalendar(generation, updated)
      return updated
    } catch (error) {
      reportError(generation, error, 'Failed to delete layer')
      throw error
    } finally {
      endLoad()
    }
  }

  function selectCalendar(calendarId: string | null) {
    activeCalendarId.value = calendarId
    if (calendarId === null) {
      activeCalendar.value = null
    }
  }

  async function shiftScheduledItem(
    payload: ShiftScheduledItemsRequest,
    hooks?: { afterOptimistic?: () => void | Promise<void> }
  ): Promise<Calendar | null> {
    if (!activeCalendar.value || !activeCalendarId.value) {
      return null
    }

    const targetItem = activeCalendar.value.scheduledItems.find(
      (item) => item.id === payload.scheduledItemId
    )
    // WHY: Default to the target's own layer (matches server). Multi-layer shifts stay explicit.
    const defaultLayerKeys = targetItem
      ? [targetItem.layerKey]
      : linkedLayerKeys.value
    const shiftOptions: ShiftScheduledItemsRequest = {
      ...payload,
      layerKeys:
        payload.layerKeys && payload.layerKeys.length > 0
          ? payload.layerKeys
          : defaultLayerKeys,
    }

    const originalSnapshot = activeCalendar.value
    activeCalendar.value = adjuster.shiftScheduledItemsLocally(
      activeCalendar.value,
      shiftOptions
    )
    // WHY: let UI FLIP-animate from the optimistic layout before the network round-trip.
    if (hooks?.afterOptimistic) {
      await hooks.afterOptimistic()
    }

    const generation = backendGeneration
    try {
      const updatedCalendar = await backend.value.shiftScheduledItems(
        activeCalendarId.value,
        shiftOptions
      )
      commitCalendar(generation, updatedCalendar)
      return updatedCalendar
    } catch (error) {
      if (generation !== backendGeneration) throw error
      activeCalendar.value = originalSnapshot
      errorMessage.value =
        error instanceof Error ? error.message : 'Failed to shift scheduled item'
      throw error
    }
  }

  async function updateExceptions(
    payload: UpdateExceptionsRequest
  ): Promise<Calendar | null> {
    if (!activeCalendar.value || !activeCalendarId.value) {
      return null
    }
    beginLoad()
    errorMessage.value = null
    const generation = backendGeneration
    try {
      const updated = await backend.value.updateExceptions(activeCalendarId.value, payload)
      commitCalendar(generation, updated)
      return updated
    } catch (error) {
      reportError(generation, error, 'Failed to update exceptions')
      throw error
    } finally {
      endLoad()
    }
  }

  async function splitScheduledItem(
    payload: SplitScheduledItemRequest
  ): Promise<Calendar | null> {
    if (!activeCalendar.value || !activeCalendarId.value) {
      return null
    }
    beginLoad()
    errorMessage.value = null
    const generation = backendGeneration
    try {
      const updated = await backend.value.splitScheduledItem(activeCalendarId.value, payload)
      commitCalendar(generation, updated)
      return updated
    } catch (error) {
      reportError(generation, error, 'Failed to split scheduled item')
      throw error
    } finally {
      endLoad()
    }
  }

  async function addScheduledItem(
    payload: CreateScheduledItemRequest
  ): Promise<Calendar | null> {
    if (!activeCalendar.value || !activeCalendarId.value) {
      return null
    }
    beginLoad()
    errorMessage.value = null
    const generation = backendGeneration
    try {
      const updated = await backend.value.createScheduledItem(activeCalendarId.value, payload)
      commitCalendar(generation, updated)
      return updated
    } catch (error) {
      reportError(generation, error, 'Failed to add scheduled item')
      throw error
    } finally {
      endLoad()
    }
  }

  async function unsplitScheduledItem(
    payload: UnsplitScheduledItemRequest
  ): Promise<Calendar | null> {
    if (!activeCalendar.value || !activeCalendarId.value) {
      return null
    }
    beginLoad()
    errorMessage.value = null
    const generation = backendGeneration
    try {
      const updated = await backend.value.unsplitScheduledItem(activeCalendarId.value, payload)
      commitCalendar(generation, updated)
      return updated
    } catch (error) {
      reportError(generation, error, 'Failed to merge split parts')
      throw error
    } finally {
      endLoad()
    }
  }

  return {
    calendars,
    calendarsLoaded,
    activeCalendarId,
    activeCalendar,
    isLoading,
    errorMessage,
    isLocalDemo,
    layerLimit,
    startLocalDemo,
    switchToRemoteBackend,
    linkedLayerKeys,
    visibleLayerKeys,
    scheduledItemsByLayer,
    loadCalendars,
    loadCalendar,
    createCalendarAndSelect,
    selectCalendar,
    shiftScheduledItem,
    setLayerVisibility,
    updateLayerColor,
    updateLayerChainBehavior,
    persistLayerColor,
    persistLayerChainBehavior,
    schedulePersistLayerColor,
    createLayerForActiveCalendar,
    deleteLayerForActiveCalendar,
    updateExceptions,
    splitScheduledItem,
    addScheduledItem,
    unsplitScheduledItem,
  }
})

