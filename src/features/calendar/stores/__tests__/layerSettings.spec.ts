import { beforeEach, describe, expect, it, vi } from 'vitest'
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

import { updateCalendarMeta } from '@api/calendarApi'
import { useCalendarStore } from '../useCalendarStore'
import type { Calendar } from '../../types/calendar'

const sampleCalendar: Calendar = {
  id: 'cal-1',
  name: 'Sample',
  presetKey: 'test',
  startDate: '2026-03-02T00:00:00.000Z',
  includeWeekends: false,
  includeExceptions: true,
  layers: [
    {
      key: 'plan',
      name: 'Work Plan',
      color: '#2563eb',
      description: '',
      chainBehavior: 'linked',
      kind: 'standard',
    },
    {
      key: 'exceptions',
      name: 'Exceptions',
      color: '#ca8a04',
      description: '',
      chainBehavior: 'independent',
      kind: 'exception',
    },
  ],
  scheduledItems: [],
}

describe('useCalendarStore layer settings', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(updateCalendarMeta).mockReset()
  })

  it('updates and persists chain behavior for standard layers', async () => {
    const store = useCalendarStore()
    store.activeCalendar = { ...sampleCalendar }
    store.activeCalendarId = sampleCalendar.id
    vi.mocked(updateCalendarMeta).mockResolvedValue({
      ...sampleCalendar,
      layers: sampleCalendar.layers.map((layer) =>
        layer.key === 'plan'
          ? { ...layer, chainBehavior: 'independent' as const }
          : layer
      ),
    })

    store.updateLayerChainBehavior('plan', 'independent')
    expect(
      store.activeCalendar?.layers.find((layer) => layer.key === 'plan')
        ?.chainBehavior
    ).toBe('independent')

    await store.persistLayerChainBehavior('plan', 'independent')
    expect(updateCalendarMeta).toHaveBeenCalledWith('cal-1', {
      layers: [{ key: 'plan', chainBehavior: 'independent' }],
    })
  })

  it('refuses to mark exception layers as linked', async () => {
    const store = useCalendarStore()
    store.activeCalendar = { ...sampleCalendar }
    store.activeCalendarId = sampleCalendar.id

    store.updateLayerChainBehavior('exceptions', 'linked')
    expect(
      store.activeCalendar?.layers.find((layer) => layer.key === 'exceptions')
        ?.chainBehavior
    ).toBe('independent')

    await store.persistLayerChainBehavior('exceptions', 'linked')
    expect(updateCalendarMeta).not.toHaveBeenCalled()
  })

  it('refuses linked chain when layer is keyed exceptions without kind', async () => {
    const store = useCalendarStore()
    const legacyExceptions = {
      ...sampleCalendar,
      layers: [
        sampleCalendar.layers[0]!,
        {
          key: 'exceptions',
          name: 'Exceptions',
          color: '#ca8a04',
          description: '',
          chainBehavior: 'independent' as const,
          kind: 'standard' as const,
        },
      ],
    }
    store.activeCalendar = legacyExceptions
    store.activeCalendarId = legacyExceptions.id

    store.updateLayerChainBehavior('exceptions', 'linked')
    expect(
      store.activeCalendar?.layers.find((layer) => layer.key === 'exceptions')
        ?.chainBehavior
    ).toBe('independent')
    await store.persistLayerChainBehavior('exceptions', 'linked')
    expect(updateCalendarMeta).not.toHaveBeenCalled()
  })

  it('updates and persists layer color', async () => {
    const store = useCalendarStore()
    store.activeCalendar = { ...sampleCalendar }
    store.activeCalendarId = sampleCalendar.id
    vi.mocked(updateCalendarMeta).mockResolvedValue({
      ...sampleCalendar,
      layers: sampleCalendar.layers.map((layer) =>
        layer.key === 'plan' ? { ...layer, color: '#ef4444' } : layer
      ),
    })

    store.updateLayerColor('plan', '#ef4444')
    expect(
      store.activeCalendar?.layers.find((layer) => layer.key === 'plan')?.color
    ).toBe('#ef4444')

    await store.persistLayerColor('plan', '#ef4444')
    expect(updateCalendarMeta).toHaveBeenCalledWith('cal-1', {
      layers: [{ key: 'plan', color: '#ef4444' }],
    })
  })
})
