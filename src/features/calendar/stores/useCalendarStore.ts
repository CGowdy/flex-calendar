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

  const adjuster = useScheduleAdjuster()

  function resetCalendarState(): void {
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
    if (target?.kind === 'exception' && chainBehavior === 'linked') {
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
    try {
      const updated = await backend.value.updateCalendarMeta(activeCalendarId.value, {
        layers: [{ key, color }],
      })
      activeCalendar.value = updated
      calendars.value = calendars.value.map((c) =>
        c.id === updated.id ? updated : c
      )
    } catch (error) {
      // revert local change if persisted call fails
      await loadCalendar(activeCalendarId.value, { force: true })
      throw error
    }
  }

  async function persistLayerChainBehavior(
    key: string,
    chainBehavior: 'linked' | 'independent'
  ): Promise<void> {
    if (!activeCalendar.value || !activeCalendarId.value) return
    const target = activeCalendar.value.layers.find((layer) => layer.key === key)
    if (target?.kind === 'exception' && chainBehavior === 'linked') {
      return
    }
    try {
      const updated = await backend.value.updateCalendarMeta(activeCalendarId.value, {
        layers: [{ key, chainBehavior }],
      })
      activeCalendar.value = updated
      calendars.value = calendars.value.map((c) =>
        c.id === updated.id ? updated : c
      )
    } catch (error) {
      await loadCalendar(activeCalendarId.value, { force: true })
      throw error
    }
  }

  const colorPersistTimers = new Map<string, number>()
  function schedulePersistLayerColor(key: string, color: string, waitMs = 1000) {
    const existing = colorPersistTimers.get(key)
    if (existing) {
      clearTimeout(existing)
    }
    const timer = window.setTimeout(() => {
      colorPersistTimers.delete(key)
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

  function generateLayerKey(name: string): string {
    const existing = new Set(
      activeCalendar.value?.layers.map((layer) => layer.key) ?? []
    )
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

    isLoading.value = true
    errorMessage.value = null
    try {
      calendars.value = await backend.value.fetchCalendars()
      calendarsLoaded.value = true
    } catch (error) {
      errorMessage.value =
        error instanceof Error ? error.message : 'Failed to load calendars'
      throw error
    } finally {
      isLoading.value = false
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

    isLoading.value = true
    errorMessage.value = null
    try {
      const calendar = await backend.value.fetchCalendarById(calendarId)
      activeCalendarId.value = calendarId
      activeCalendar.value = calendar
      if (!calendars.value.some((summary) => summary.id === calendarId)) {
        calendars.value = [...calendars.value, calendar]
      }
      return calendar
    } catch (error) {
      errorMessage.value =
        error instanceof Error ? error.message : 'Failed to load calendar'
      throw error
    } finally {
      isLoading.value = false
    }
  }

  async function createCalendarAndSelect(
    payload: CreateCalendarRequest
  ): Promise<Calendar> {
    isLoading.value = true
    errorMessage.value = null
    try {
      const calendar = await backend.value.createCalendar(payload)
      calendars.value = [...calendars.value, calendar]
      activeCalendarId.value = calendar.id
      activeCalendar.value = calendar
      return calendar
    } catch (error) {
      errorMessage.value =
        error instanceof Error ? error.message : 'Failed to create calendar'
      throw error
    } finally {
      isLoading.value = false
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

    const key = generateLayerKey(trimmedName)
    const updated = await backend.value.createLayer(activeCalendarId.value, {
      key,
      name: trimmedName,
      color: options.color ?? '#64748b',
      description: '',
      chainBehavior: options.chainBehavior ?? 'linked',
      kind: options.kind ?? 'standard',
    })
    activeCalendar.value = updated
    calendars.value = calendars.value.map((summary) =>
      summary.id === updated.id ? updated : summary
    )
    return updated
  }

  async function deleteLayerForActiveCalendar(layerKey: string): Promise<Calendar | null> {
    if (!activeCalendar.value || !activeCalendarId.value) {
      throw new Error('Select a calendar before deleting layers')
    }

    isLoading.value = true
    errorMessage.value = null
    try {
      const updated = await backend.value.deleteLayer(activeCalendarId.value, layerKey)
      activeCalendar.value = updated
      calendars.value = calendars.value.map((summary) =>
        summary.id === updated.id ? updated : summary
      )
      return updated
    } catch (error) {
      errorMessage.value =
        error instanceof Error ? error.message : 'Failed to delete layer'
      throw error
    } finally {
      isLoading.value = false
    }
  }

  function selectCalendar(calendarId: string | null) {
    activeCalendarId.value = calendarId
    if (calendarId === null) {
      activeCalendar.value = null
    }
  }

  async function shiftScheduledItem(
    payload: ShiftScheduledItemsRequest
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

    try {
      const updatedCalendar = await backend.value.shiftScheduledItems(
        activeCalendarId.value,
        shiftOptions
      )
      activeCalendar.value = updatedCalendar
      calendars.value = calendars.value.map((summary) =>
        summary.id === updatedCalendar.id ? updatedCalendar : summary
      )
      return updatedCalendar
    } catch (error) {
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
    isLoading.value = true
    errorMessage.value = null
    try {
      const updated = await backend.value.updateExceptions(activeCalendarId.value, payload)
      activeCalendar.value = updated
      calendars.value = calendars.value.map((summary) =>
        summary.id === updated.id ? updated : summary
      )
      return updated
    } catch (error) {
      errorMessage.value =
        error instanceof Error ? error.message : 'Failed to update exceptions'
      throw error
    } finally {
      isLoading.value = false
    }
  }

  async function splitScheduledItem(
    payload: SplitScheduledItemRequest
  ): Promise<Calendar | null> {
    if (!activeCalendar.value || !activeCalendarId.value) {
      return null
    }
    isLoading.value = true
    errorMessage.value = null
    try {
      const updated = await backend.value.splitScheduledItem(activeCalendarId.value, payload)
      activeCalendar.value = updated
      calendars.value = calendars.value.map((summary) =>
        summary.id === updated.id ? updated : summary
      )
      return updated
    } catch (error) {
      errorMessage.value =
        error instanceof Error ? error.message : 'Failed to split scheduled item'
      throw error
    } finally {
      isLoading.value = false
    }
  }

  async function addScheduledItem(
    payload: CreateScheduledItemRequest
  ): Promise<Calendar | null> {
    if (!activeCalendar.value || !activeCalendarId.value) {
      return null
    }
    isLoading.value = true
    errorMessage.value = null
    try {
      const updated = await backend.value.createScheduledItem(activeCalendarId.value, payload)
      activeCalendar.value = updated
      calendars.value = calendars.value.map((summary) =>
        summary.id === updated.id ? updated : summary
      )
      return updated
    } catch (error) {
      errorMessage.value =
        error instanceof Error ? error.message : 'Failed to add scheduled item'
      throw error
    } finally {
      isLoading.value = false
    }
  }

  async function unsplitScheduledItem(
    payload: UnsplitScheduledItemRequest
  ): Promise<Calendar | null> {
    if (!activeCalendar.value || !activeCalendarId.value) {
      return null
    }
    isLoading.value = true
    errorMessage.value = null
    try {
      const updated = await backend.value.unsplitScheduledItem(activeCalendarId.value, payload)
      activeCalendar.value = updated
      calendars.value = calendars.value.map((summary) =>
        summary.id === updated.id ? updated : summary
      )
      return updated
    } catch (error) {
      errorMessage.value =
        error instanceof Error ? error.message : 'Failed to merge split parts'
      throw error
    } finally {
      isLoading.value = false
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

