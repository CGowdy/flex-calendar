import { cleanup, fireEvent, render } from '@testing-library/vue'
import { afterEach, describe, expect, it } from 'vitest'

import MonthCalendar from '../MonthCalendar.vue'
import type { Calendar } from '../../types/calendar'

const calendar: Calendar = {
  id: 'cal-drop',
  name: 'Drop',
  startDate: '2026-03-02T00:00:00.000Z',
  includeWeekends: false,
  includeExceptions: true,
  layers: [
    { key: 'plan', name: 'Plan', color: '#2563eb', description: '', chainBehavior: 'linked', kind: 'standard' },
    { key: 'exceptions', name: 'Exceptions', color: '#ca8a04', description: '', chainBehavior: 'independent', kind: 'exception' },
  ],
  scheduledItems: [
    { id: 'p1', date: '2026-03-06T00:00:00.000Z', layerKey: 'plan', sequenceIndex: 1, title: 'Day 1' },
    { id: 'ex', date: '2026-03-06T00:00:00.000Z', layerKey: 'exceptions', sequenceIndex: 1, title: 'Holiday' },
  ],
}

afterEach(() => cleanup())

function dropOnSaturday(item: { id: string; layerKey: string }) {
  const { container, emitted } = render(MonthCalendar, {
    props: {
      calendar,
      selectedDayId: null,
      viewDate: new Date('2026-03-04T00:00:00.000Z'),
      visibleLayerKeys: ['plan', 'exceptions'],
    },
  })
  const saturday = container.querySelector('[data-date="2026-03-07"]')!
  const payload = JSON.stringify({
    scheduledItemId: item.id,
    date: '2026-03-06T00:00:00.000Z',
    layerKey: item.layerKey,
  })
  return fireEvent
    .drop(saturday, { dataTransfer: { getData: () => payload } })
    .then(() => emitted()['shift-day'] as unknown[][] | undefined)
}

describe('MonthCalendar drop validation', () => {
  it('lets an exception be dropped on a weekend day', async () => {
    const shifts = await dropOnSaturday({ id: 'ex', layerKey: 'exceptions' })
    expect(shifts?.[0]?.[0]).toEqual({
      scheduledItemId: 'ex',
      shiftByDays: 1,
      layerKeys: ['exceptions'],
    })
  })

  it('still rejects a standard item dropped on a weekend day', async () => {
    const shifts = await dropOnSaturday({ id: 'p1', layerKey: 'plan' })
    expect(shifts).toBeUndefined()
  })
})
