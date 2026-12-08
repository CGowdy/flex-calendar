import { cleanup, render, screen } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const updateLayerChainBehavior = vi.fn()
const persistLayerChainBehavior = vi.fn().mockResolvedValue(undefined)
const updateLayerColor = vi.fn()
const schedulePersistLayerColor = vi.fn()
const persistLayerColor = vi.fn().mockResolvedValue(undefined)
const deleteLayerForActiveCalendar = vi.fn().mockResolvedValue(undefined)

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
    deleteLayerForActiveCalendar,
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
  deleteLayerForActiveCalendar.mockClear()
})

describe('CalendarTimeline layer settings', () => {
  it('shows a pencil edit control instead of inline chain/color/delete chrome', () => {
    render(CalendarTimeline, {
      props: {
        calendar,
        selectedDayId: null,
        viewDate: new Date('2026-03-02T00:00:00.000Z'),
        allowLayerCreate: true,
      },
    })

    expect(screen.getByRole('button', { name: /edit work plan/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /edit exceptions/i })).toBeTruthy()
    expect(screen.queryByRole('combobox', { name: /chain setting/i })).toBeNull()
    expect(screen.queryByLabelText(/color for work plan/i)).toBeNull()
  })

  it('opens an edit sheet with linkage, color, delete, and save', async () => {
    const user = userEvent.setup()
    render(CalendarTimeline, {
      props: {
        calendar,
        selectedDayId: null,
        viewDate: new Date('2026-03-02T00:00:00.000Z'),
      },
    })

    await user.click(screen.getByRole('button', { name: /edit work plan/i }))

    expect(screen.getByRole('heading', { name: /edit work plan/i })).toBeTruthy()
    expect(
      screen.getByRole('combobox', { name: /chain setting for work plan/i })
    ).toBeTruthy()
    expect(screen.getByLabelText(/color for work plan/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: /delete layer/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^save$/i })).toBeTruthy()
  })

  it('persists chain and color changes from the edit sheet', async () => {
    const user = userEvent.setup()
    render(CalendarTimeline, {
      props: {
        calendar,
        selectedDayId: null,
        viewDate: new Date('2026-03-02T00:00:00.000Z'),
      },
    })

    await user.click(screen.getByRole('button', { name: /edit work plan/i }))

    const planSelect = screen.getByRole('combobox', {
      name: /chain setting for work plan/i,
    }) as HTMLSelectElement
    await user.selectOptions(planSelect, 'independent')

    const colorInput = screen.getByLabelText(/color for work plan/i) as HTMLInputElement
    colorInput.value = '#ef4444'
    colorInput.dispatchEvent(new Event('input', { bubbles: true }))

    await user.click(screen.getByRole('button', { name: /^save$/i }))

    expect(updateLayerColor).toHaveBeenCalledWith('plan', '#ef4444')
    expect(persistLayerColor).toHaveBeenCalledWith('plan', '#ef4444')
    expect(updateLayerChainBehavior).toHaveBeenCalledWith('plan', 'independent')
    expect(persistLayerChainBehavior).toHaveBeenCalledWith('plan', 'independent')
  })

  it('locks exception layers to independent in the edit sheet', async () => {
    const user = userEvent.setup()
    render(CalendarTimeline, {
      props: {
        calendar,
        selectedDayId: null,
        viewDate: new Date('2026-03-02T00:00:00.000Z'),
      },
    })

    await user.click(screen.getByRole('button', { name: /edit exceptions/i }))
    const exceptionSelect = screen.getByRole('combobox', {
      name: /chain setting for exceptions/i,
    }) as HTMLSelectElement

    expect(exceptionSelect.disabled).toBe(true)
    expect(exceptionSelect.value).toBe('independent')
  })
})
