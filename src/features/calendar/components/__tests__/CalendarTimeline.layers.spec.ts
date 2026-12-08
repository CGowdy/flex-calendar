import { cleanup, render, screen } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const updateLayerChainBehavior = vi.fn()
const persistLayerChainBehavior = vi.fn().mockResolvedValue(undefined)
const updateLayerColor = vi.fn()
const schedulePersistLayerColor = vi.fn()
const persistLayerColor = vi.fn()

vi.mock('primevue/popover', () => ({
  default: {
    name: 'Popover',
    template: '<div><slot /></div>',
  },
}))

vi.mock('@stores/useCalendarStore', () => ({
  useCalendarStore: () => ({
    visibleLayerKeys: ['plan', 'exceptions'],
    isLoading: false,
    setLayerVisibility: vi.fn(),
    updateLayerColor,
    schedulePersistLayerColor,
    persistLayerColor,
    updateLayerChainBehavior,
    persistLayerChainBehavior,
    createLayerForActiveCalendar: vi.fn(),
    deleteLayerForActiveCalendar: vi.fn(),
  }),
}))

import CalendarTimeline from '../CalendarTimeline.vue'
import type { Calendar } from '../../types/calendar'

const calendar: Calendar = {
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

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

beforeEach(() => {
  updateLayerChainBehavior.mockClear()
  persistLayerChainBehavior.mockClear()
  updateLayerColor.mockClear()
  schedulePersistLayerColor.mockClear()
  persistLayerColor.mockClear()
})

describe('CalendarTimeline layer settings', () => {
  it('owns chain and color controls on each layer', () => {
    render(CalendarTimeline, {
      props: {
        calendar,
        selectedDayId: null,
        viewDate: new Date('2026-03-02T00:00:00.000Z'),
        allowLayerCreate: true,
      },
    })

    expect(
      screen.getByRole('combobox', { name: /chain setting for work plan/i })
    ).toBeTruthy()
    expect(
      screen.getByRole('combobox', { name: /chain setting for exceptions/i })
    ).toBeTruthy()
    expect(screen.getByLabelText(/color for work plan/i)).toBeTruthy()
    expect(screen.getByLabelText(/color for exceptions/i)).toBeTruthy()
  })

  it('persists chain changes for standard layers and locks exception layers independent', async () => {
    const user = userEvent.setup()
    render(CalendarTimeline, {
      props: {
        calendar,
        selectedDayId: null,
        viewDate: new Date('2026-03-02T00:00:00.000Z'),
      },
    })

    const planSelect = screen.getByRole('combobox', {
      name: /chain setting for work plan/i,
    }) as HTMLSelectElement
    const exceptionSelect = screen.getByRole('combobox', {
      name: /chain setting for exceptions/i,
    }) as HTMLSelectElement

    expect(exceptionSelect.disabled).toBe(true)
    expect(exceptionSelect.value).toBe('independent')

    await user.selectOptions(planSelect, 'independent')
    expect(updateLayerChainBehavior).toHaveBeenCalledWith('plan', 'independent')
    expect(persistLayerChainBehavior).toHaveBeenCalledWith('plan', 'independent')
  })

  it('updates color locally and schedules persist', async () => {
    const user = userEvent.setup()
    render(CalendarTimeline, {
      props: {
        calendar,
        selectedDayId: null,
        viewDate: new Date('2026-03-02T00:00:00.000Z'),
      },
    })

    const colorInput = screen.getByLabelText(/color for work plan/i) as HTMLInputElement
    await user.click(colorInput)
    // jsdom does not emit reliable color-picker typing; fire the native input event.
    colorInput.value = '#ef4444'
    colorInput.dispatchEvent(new Event('input', { bubbles: true }))
    colorInput.dispatchEvent(new Event('change', { bubbles: true }))

    expect(updateLayerColor).toHaveBeenCalledWith('plan', '#ef4444')
    expect(schedulePersistLayerColor).toHaveBeenCalled()
    expect(persistLayerColor).toHaveBeenCalledWith('plan', '#ef4444')
  })
})
