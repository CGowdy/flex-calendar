import { cleanup, fireEvent, render, screen } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'

import MonthCalendar from '../MonthCalendar.vue'
import type { Calendar, ShiftScheduledItemsRequest } from '../../types/calendar'

function shiftDayEvents(
  emitted: () => Record<string, unknown>
): ShiftScheduledItemsRequest[][] | undefined {
  const events = emitted()['shift-day']
  return Array.isArray(events)
    ? (events as ShiftScheduledItemsRequest[][])
    : undefined
}

const calendar: Calendar = {
  id: 'cal-overlap-ui',
  name: 'Overlap UI',
  startDate: '2026-03-02T00:00:00.000Z',
  includeWeekends: false,
  includeExceptions: false,
  layers: [
    {
      key: 'plan',
      name: 'Plan',
      color: '#2563eb',
      description: '',
      chainBehavior: 'linked',
      kind: 'standard',
    },
  ],
  scheduledItems: [
    {
      id: 'p1',
      date: '2026-03-02T00:00:00.000Z',
      layerKey: 'plan',
      sequenceIndex: 1,
      title: 'Day 1',
    },
    {
      id: 'p2',
      date: '2026-03-03T00:00:00.000Z',
      layerKey: 'plan',
      sequenceIndex: 2,
      title: 'Day 2',
    },
    {
      id: 'p3',
      date: '2026-03-04T00:00:00.000Z',
      layerKey: 'plan',
      sequenceIndex: 3,
      title: 'Day 3',
    },
  ],
}

afterEach(() => cleanup())

describe('MonthCalendar overlap chooser', () => {
  it('opens the chooser instead of shifting when a later linked item overlaps earlier', async () => {
    const { container, emitted } = render(MonthCalendar, {
      props: {
        calendar,
        selectedDayId: null,
        viewDate: new Date('2026-03-02T00:00:00.000Z'),
        visibleLayerKeys: ['plan'],
      },
    })

    const monday = container.querySelector('[data-date="2026-03-02"]')!
    const payload = JSON.stringify({
      scheduledItemId: 'p3',
      date: '2026-03-04T00:00:00.000Z',
      layerKey: 'plan',
    })
    await fireEvent.drop(monday, {
      dataTransfer: { getData: () => payload },
    })

    expect(shiftDayEvents(emitted)).toBeUndefined()
    expect(
      screen.getByRole('heading', { name: /this day already has an earlier item/i })
    ).toBeTruthy()
  })

  it('emits new-chain-head when that option is chosen', async () => {
    const user = userEvent.setup()
    const { container, emitted } = render(MonthCalendar, {
      props: {
        calendar,
        selectedDayId: null,
        viewDate: new Date('2026-03-02T00:00:00.000Z'),
        visibleLayerKeys: ['plan'],
      },
    })

    const monday = container.querySelector('[data-date="2026-03-02"]')!
    const payload = JSON.stringify({
      scheduledItemId: 'p3',
      date: '2026-03-04T00:00:00.000Z',
      layerKey: 'plan',
    })
    await fireEvent.drop(monday, {
      dataTransfer: { getData: () => payload },
    })

    await user.click(screen.getByRole('button', { name: /new chain head/i }))

    expect(shiftDayEvents(emitted)?.[0]?.[0]).toEqual({
      scheduledItemId: 'p3',
      shiftByDays: -2,
      layerKeys: ['plan'],
      overlapResolution: 'new-chain-head',
    })
  })

  it('emits push-preceding when that option is chosen', async () => {
    const user = userEvent.setup()
    const { container, emitted } = render(MonthCalendar, {
      props: {
        calendar,
        selectedDayId: null,
        viewDate: new Date('2026-03-02T00:00:00.000Z'),
        visibleLayerKeys: ['plan'],
      },
    })

    const monday = container.querySelector('[data-date="2026-03-02"]')!
    const payload = JSON.stringify({
      scheduledItemId: 'p3',
      date: '2026-03-04T00:00:00.000Z',
      layerKey: 'plan',
    })
    await fireEvent.drop(monday, {
      dataTransfer: { getData: () => payload },
    })

    await user.click(screen.getByRole('button', { name: /push preceding back/i }))

    expect(shiftDayEvents(emitted)?.[0]?.[0]).toEqual({
      scheduledItemId: 'p3',
      shiftByDays: -2,
      layerKeys: ['plan'],
      overlapResolution: 'push-preceding',
    })
  })

  it('marks the chain head item in the month grid', () => {
    const { container } = render(MonthCalendar, {
      props: {
        calendar,
        selectedDayId: null,
        viewDate: new Date('2026-03-02T00:00:00.000Z'),
        visibleLayerKeys: ['plan'],
      },
    })

    const head = container.querySelector('[data-scheduled-item-id="p1"]')
    const follower = container.querySelector('[data-scheduled-item-id="p2"]')
    expect(head?.getAttribute('data-chain-head')).toBe('true')
    expect(follower?.getAttribute('data-chain-head')).toBeNull()
  })
})
