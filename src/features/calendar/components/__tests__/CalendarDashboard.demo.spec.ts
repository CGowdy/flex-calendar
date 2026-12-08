import { cleanup, render, screen, waitFor } from '@testing-library/vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('vue-router', () => ({
  useRoute: () => ({
    meta: { demo: true },
  }),
}))

vi.mock('@api/demoApi', () => ({
  fetchDemoStatus: vi.fn().mockResolvedValue({
    demoMode: true,
    seedOnBoot: true,
    presetKey: 'portfolio-demo',
    calendarId: 'cal-demo',
    calendarName: 'Portfolio Sample',
    writeGuard: {
      enabled: true,
      forbidden: ['addEvent', 'updateCalendar', 'createCalendar'],
    },
  }),
  resetDemo: vi.fn(),
}))

vi.mock('@api/calendarApi', () => ({
  createCalendar: vi.fn(),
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

vi.mock('primevue/popover', () => ({
  default: { name: 'Popover', template: '<div><slot /></div>' },
}))

import { fetchCalendarById, fetchCalendars } from '@api/calendarApi'
import { useCalendarStore } from '@stores/useCalendarStore'
import CalendarDashboard from '../CalendarDashboard.vue'
import type { Calendar } from '../../types/calendar'

const sampleCalendar: Calendar = {
  id: 'cal-demo',
  name: 'Portfolio Sample',
  presetKey: 'portfolio-demo',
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
  scheduledItems: [
    {
      id: 'day-1',
      date: '2026-03-02T00:00:00.000Z',
      layerKey: 'plan',
      sequenceIndex: 1,
      title: 'Day 1',
      description: '',
      notes: '',
      durationDays: 1,
      metadata: {},
    },
  ],
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

beforeEach(() => {
  setActivePinia(createPinia())
  vi.mocked(fetchCalendars).mockResolvedValue([sampleCalendar])
  vi.mocked(fetchCalendarById).mockResolvedValue(sampleCalendar)
})

describe('CalendarDashboard demo chrome', () => {
  it('shows portfolio demo chrome without Manage Exceptions or Add Event', async () => {
    render(CalendarDashboard)

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /^layers$/i })).toBeTruthy()
    })

    expect(
      screen.getAllByRole('heading', { name: /portfolio sample/i }).length
    ).toBeGreaterThan(0)
    expect(screen.getByLabelText(/demo guide/i)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /manage exceptions/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /^add event$/i })).toBeNull()
    expect(screen.getByText(/demo: layers locked/i)).toBeTruthy()

    // Store should have loaded the portfolio sample for the demo route.
    const store = useCalendarStore()
    expect(store.activeCalendarId).toBe('cal-demo')
  })
})
