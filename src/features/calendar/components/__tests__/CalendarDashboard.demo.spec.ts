import { cleanup, render, screen, waitFor } from '@testing-library/vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('vue-router', () => ({
  useRoute: () => ({
    meta: { demo: true },
  }),
}))

vi.mock('@api/demoApi', () => ({
  fetchDemoStatus: vi.fn(),
}))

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

vi.mock('primevue/popover', () => ({
  default: { name: 'Popover', template: '<div><slot /></div>' },
}))

import * as calendarApi from '@api/calendarApi'
import { fetchDemoStatus } from '@api/demoApi'
import { useCalendarStore } from '@stores/useCalendarStore'
import CalendarDashboard from '../CalendarDashboard.vue'

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

beforeEach(() => {
  setActivePinia(createPinia())
})

function expectNoServerCalls() {
  expect(fetchDemoStatus).not.toHaveBeenCalled()
  for (const fn of Object.values(calendarApi)) {
    expect(fn).not.toHaveBeenCalled()
  }
}

describe('CalendarDashboard demo sandbox', () => {
  it('boots a browser-local Portfolio Sample without calling the server', async () => {
    render(CalendarDashboard)

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /^layers$/i })).toBeTruthy()
    })

    expect(
      screen.getAllByRole('heading', { name: /portfolio sample/i }).length
    ).toBeGreaterThan(0)
    expect(screen.getByLabelText(/demo guide/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: /reset demo/i })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^add event$/i })).toBeNull()
    expect(screen.getByRole('button', { name: /show layer form/i })).toBeTruthy()

    const store = useCalendarStore()
    expect(store.isLocalDemo).toBe(true)
    expect(store.activeCalendarId).toBe('local-demo')
    expectNoServerCalls()
  })

  it('shows the 3-layer limit at the cap and re-enables create after a delete', async () => {
    render(CalendarDashboard)
    const store = useCalendarStore()
    await waitFor(() => expect(store.activeCalendar).not.toBeNull())

    await store.createLayerForActiveCalendar({ name: 'Reading' })

    await waitFor(() => {
      expect(screen.getByText(/demo limit: 3 layers/i)).toBeTruthy()
    })
    expect(screen.queryByRole('button', { name: /show layer form/i })).toBeNull()
    await expect(store.createLayerForActiveCalendar({ name: 'Music' })).rejects.toThrow(
      /limited to 3 layers/i
    )

    await store.deleteLayerForActiveCalendar('reading')

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /show layer form/i })).toBeTruthy()
    })
    expect(screen.queryByText(/demo limit/i)).toBeNull()
    expectNoServerCalls()
  })
})
