import { describe, expect, it } from 'vitest'
import type { Calendar } from '../../types/calendar'
import { needsLinkedOverlapChooser } from '../overlapDrop'

const calendar: Calendar = {
  id: 'cal-overlap',
  name: 'Overlap',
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
    {
      key: 'notes',
      name: 'Notes',
      color: '#64748b',
      description: '',
      chainBehavior: 'independent',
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
    {
      id: 'n2',
      date: '2026-03-02T00:00:00.000Z',
      layerKey: 'notes',
      sequenceIndex: 2,
      title: 'Later note',
    },
    {
      id: 'n1',
      date: '2026-03-02T00:00:00.000Z',
      layerKey: 'notes',
      sequenceIndex: 1,
      title: 'Earlier note',
    },
  ],
}

describe('needsLinkedOverlapChooser', () => {
  it('requires a chooser when a later linked item lands on an earlier occupied day', () => {
    expect(
      needsLinkedOverlapChooser(
        calendar,
        'p3',
        new Date('2026-03-02T00:00:00.000Z')
      )
    ).toBe(true)
  })

  it('does not require a chooser for an empty drop day', () => {
    expect(
      needsLinkedOverlapChooser(
        calendar,
        'p3',
        new Date('2026-03-05T00:00:00.000Z')
      )
    ).toBe(false)
  })

  it('does not require a chooser for independent layers', () => {
    expect(
      needsLinkedOverlapChooser(
        calendar,
        'n2',
        new Date('2026-03-02T00:00:00.000Z')
      )
    ).toBe(false)
  })

  it('requires a chooser when the drop hits a multi-day earlier item continuation', () => {
    const multiDay: Calendar = {
      ...calendar,
      scheduledItems: [
        {
          id: 'p1',
          date: '2026-03-02T00:00:00.000Z',
          layerKey: 'plan',
          sequenceIndex: 1,
          title: 'Day 1',
          durationDays: 3,
        },
        {
          id: 'p3',
          date: '2026-03-05T00:00:00.000Z',
          layerKey: 'plan',
          sequenceIndex: 3,
          title: 'Day 3',
        },
      ],
    }
    expect(
      needsLinkedOverlapChooser(
        multiDay,
        'p3',
        new Date('2026-03-03T00:00:00.000Z')
      )
    ).toBe(true)
  })

  it('treats Friday+duration across a weekend as occupying Monday when weekends are excluded', () => {
    const multiDay: Calendar = {
      ...calendar,
      includeWeekends: false,
      scheduledItems: [
        {
          id: 'p1',
          date: '2026-03-06T00:00:00.000Z', // Friday
          layerKey: 'plan',
          sequenceIndex: 1,
          title: 'Day 1',
          durationDays: 2,
        },
        {
          id: 'p3',
          date: '2026-03-10T00:00:00.000Z',
          layerKey: 'plan',
          sequenceIndex: 3,
          title: 'Day 3',
        },
      ],
    }
    expect(
      needsLinkedOverlapChooser(
        multiDay,
        'p3',
        new Date('2026-03-09T00:00:00.000Z') // Monday continuation
      )
    ).toBe(true)
    expect(
      needsLinkedOverlapChooser(
        multiDay,
        'p3',
        new Date('2026-03-07T00:00:00.000Z') // Saturday gap — not an occupied paint day
      )
    ).toBe(false)
  })
})
