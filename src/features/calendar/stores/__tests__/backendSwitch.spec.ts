import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@api/calendarApi', () => ({
  createCalendar: vi.fn(),
  createLayer: vi.fn(),
  fetchCalendarById: vi.fn(),
  fetchCalendars: vi.fn(),
  createScheduledItem: vi.fn(),
  deleteLayer: vi.fn(),
  shiftScheduledItems: vi.fn(),
  updateCalendarMeta: vi.fn(),
  updateExceptions: vi.fn(),
  splitScheduledItem: vi.fn(),
  unsplitScheduledItem: vi.fn(),
}))

import {
  createLayer,
  fetchCalendarById,
  fetchCalendars,
  updateCalendarMeta,
} from '@api/calendarApi'
import { ApiError } from '../../../../lib/apiClient'
import { LOCAL_DEMO_CALENDAR_ID } from '../../demo/localDemoBackend'
import { useCalendarStore } from '../useCalendarStore'
import type { Calendar } from '../../types/calendar'

const remoteCalendar: Calendar = {
  id: 'remote-1',
  name: 'Remote',
  startDate: '2026-03-02T00:00:00.000Z',
  includeWeekends: false,
  includeExceptions: true,
  layers: [
    { key: 'plan', name: 'Plan', color: '#2563eb', description: '', chainBehavior: 'linked', kind: 'standard' },
  ],
  scheduledItems: [],
}

function selectRemote(store: ReturnType<typeof useCalendarStore>) {
  store.activeCalendar = structuredClone(remoteCalendar)
  store.activeCalendarId = remoteCalendar.id
}

describe('useCalendarStore backend switching', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(fetchCalendars).mockReset()
    vi.mocked(fetchCalendarById).mockReset()
    vi.mocked(updateCalendarMeta).mockReset()
    vi.mocked(createLayer).mockReset()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('drops a remote failure that lands after switching to the local demo', async () => {
    const store = useCalendarStore()
    vi.mocked(fetchCalendars).mockRejectedValue(new Error('remote down'))

    const remoteLoad = store.loadCalendars({ force: true })
    const localLoad = store.startLocalDemo()

    await expect(remoteLoad).rejects.toThrow('remote down')
    await localLoad

    expect(store.errorMessage).toBeNull()
    expect(store.isLoading).toBe(false)
    expect(store.isLocalDemo).toBe(true)
    expect(store.activeCalendarId).toBe(LOCAL_DEMO_CALENDAR_ID)
  })

  it('drops a remote response that lands after switching to the local demo', async () => {
    const store = useCalendarStore()
    let resolveRemote: (list: Calendar[]) => void = () => {}
    vi.mocked(fetchCalendars).mockReturnValue(
      new Promise((resolve) => {
        resolveRemote = resolve
      })
    )

    const remoteLoad = store.loadCalendars({ force: true })
    await store.startLocalDemo()
    resolveRemote([remoteCalendar])
    await remoteLoad

    expect(store.isLocalDemo).toBe(true)
    expect(store.calendars.map((calendar) => calendar.id)).toEqual([LOCAL_DEMO_CALENDAR_ID])
    expect(store.activeCalendarId).toBe(LOCAL_DEMO_CALENDAR_ID)
  })

  it('cancels a pending layer color save when the backend resets', async () => {
    vi.useFakeTimers()
    const store = useCalendarStore()
    selectRemote(store)

    store.schedulePersistLayerColor('plan', '#ff0000', 1000)
    await store.startLocalDemo()
    await vi.advanceTimersByTimeAsync(2000)

    expect(updateCalendarMeta).not.toHaveBeenCalled()
  })

  it('refreshes the calendar and surfaces the server message at the demo layer cap', async () => {
    const store = useCalendarStore()
    store.switchToRemoteBackend({ layerLimit: 3 })
    selectRemote(store)
    const message = 'This demo is limited to 3 layers. Delete a layer to add another.'
    vi.mocked(createLayer).mockRejectedValue(
      new ApiError(403, message, { code: 'demo_layer_limit_reached', message })
    )
    vi.mocked(fetchCalendarById).mockResolvedValue(remoteCalendar)

    await expect(store.createLayerForActiveCalendar({ name: 'Extra' })).rejects.toThrow(message)
    expect(fetchCalendarById).toHaveBeenCalledWith(remoteCalendar.id)
  })

  it('never generates the reserved exceptions key for a standard layer', async () => {
    const store = useCalendarStore()
    selectRemote(store)
    vi.mocked(createLayer).mockResolvedValue(remoteCalendar)

    await store.createLayerForActiveCalendar({ name: 'Exceptions' })

    expect(vi.mocked(createLayer).mock.calls[0]?.[1]).toMatchObject({
      key: 'exceptions-1',
      kind: 'standard',
    })
  })
})
