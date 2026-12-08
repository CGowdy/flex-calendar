import { describe, expect, it } from 'vitest'

import { useScheduleAdjuster } from '../useScheduleAdjuster'
import type { Calendar } from '../../types/calendar'

const toUtcIso = (date: string) => new Date(`${date}T00:00:00.000Z`).toISOString()

const baseCalendar: Calendar = {
  id: 'cal-1',
  name: 'Sample Calendar',
  presetKey: 'homeschool-abeka',
  startDate: toUtcIso('2025-08-04'),
  includeWeekends: false,
  includeExceptions: false,
  layers: [
    {
      key: 'reference',
      name: 'Reference',
      color: '#2563eb',
      description: '',
      chainBehavior: 'linked',
      kind: 'standard',
    },
    {
      key: 'progress-a',
      name: 'Progress A',
      color: '#059669',
      description: '',
      chainBehavior: 'linked',
      kind: 'standard',
    },
    {
      key: 'exceptions',
      name: 'Exceptions',
      color: '#f97316',
      description: '',
      chainBehavior: 'independent',
      kind: 'exception',
    },
  ],
  scheduledItems: [
    {
      id: 'reference-1',
      date: toUtcIso('2025-08-04'),
      layerKey: 'reference',
      sequenceIndex: 1,
      title: 'Reference Item 1',
      description: '',
      notes: '',
      durationDays: 1,
      metadata: {},
    },
    {
      id: 'reference-2',
      date: toUtcIso('2025-08-05'),
      layerKey: 'reference',
      sequenceIndex: 2,
      title: 'Reference Item 2',
      description: '',
      notes: '',
      durationDays: 1,
      metadata: {},
    },
    {
      id: 'progress-2',
      date: toUtcIso('2025-08-05'),
      layerKey: 'progress-a',
      sequenceIndex: 2,
      title: 'Progress Item 2',
      description: '',
      notes: '',
      durationDays: 1,
      metadata: {},
    },
    {
      id: 'exception-2',
      date: toUtcIso('2025-08-05'),
      layerKey: 'exceptions',
      sequenceIndex: 1,
      title: 'Labor Day',
      description: '',
      notes: '',
      durationDays: 1,
      metadata: {},
    },
  ],
}

describe('useScheduleAdjuster', () => {
  it('shifts items within the same layer only, skipping weekends and exceptions', () => {
    const adjuster = useScheduleAdjuster()
    const shifted = adjuster.shiftScheduledItemsLocally(baseCalendar, {
      scheduledItemId: 'reference-2',
      shiftByDays: 2,
    })

    const referenceItem = shifted.scheduledItems.find(
      (item) => item.id === 'reference-2'
    )
    const progressItem = shifted.scheduledItems.find(
      (item) => item.id === 'progress-2'
    )
    const exceptionItem = shifted.scheduledItems.find(
      (item) => item.id === 'exception-2'
    )

    expect(referenceItem).toBeDefined()
    expect(progressItem).toBeDefined()
    expect(exceptionItem).toBeDefined()

    // Reference item should shift
    expect(new Date(referenceItem!.date).toISOString()).toBe(
      new Date('2025-08-07T00:00:00.000Z').toISOString()
    )

    // Progress item should NOT shift (different layer)
    expect(new Date(progressItem!.date).toISOString()).toBe(
      new Date('2025-08-05T00:00:00.000Z').toISOString()
    )

    // Exception item should NOT shift (exception layers don't chain)
    expect(new Date(exceptionItem!.date).toISOString()).toBe(
      new Date('2025-08-05T00:00:00.000Z').toISOString()
    )
  })

  it('limits shifts when layer keys are provided', () => {
    const adjuster = useScheduleAdjuster()
    const shifted = adjuster.shiftScheduledItemsLocally(baseCalendar, {
      scheduledItemId: 'reference-2',
      shiftByDays: -1,
      layerKeys: ['reference'],
    })

    const referenceItem = shifted.scheduledItems.find(
      (item) => item.id === 'reference-2'
    )
    const progressItem = shifted.scheduledItems.find(
      (item) => item.id === 'progress-2'
    )

    expect(new Date(referenceItem!.date).toISOString()).toBe(
      new Date('2025-08-04T00:00:00.000Z').toISOString()
    )
    expect(new Date(progressItem!.date).toISOString()).toBe(
      baseCalendar.scheduledItems.find((item) => item.id === 'progress-2')!.date
    )
  })

  it('only shifts items within the same layer, even when sequences tie across layers', () => {
    const adjuster = useScheduleAdjuster()
    const calendar = JSON.parse(JSON.stringify(baseCalendar)) as Calendar

    const progressItem = calendar.scheduledItems.find(
      (item) => item.id === 'progress-2'
    )!
    const referenceItem = calendar.scheduledItems.find(
      (item) => item.id === 'reference-2'
    )!
    calendar.scheduledItems = [
      calendar.scheduledItems[0]!,
      progressItem,
      referenceItem,
      calendar.scheduledItems.find((item) => item.id === 'exception-2')!,
    ]

    const shifted = adjuster.shiftScheduledItemsLocally(calendar, {
      scheduledItemId: 'reference-2',
      shiftByDays: 1,
    })

    const updatedReference = shifted.scheduledItems.find(
      (item) => item.id === 'reference-2'
    )
    const updatedProgress = shifted.scheduledItems.find(
      (item) => item.id === 'progress-2'
    )

    expect(updatedReference).toBeDefined()
    expect(updatedProgress).toBeDefined()
    // Reference item should shift
    expect(new Date(updatedReference!.date).toISOString()).toBe(
      new Date('2025-08-06T00:00:00.000Z').toISOString()
    )
    // Progress item should NOT shift (different layer)
    expect(new Date(updatedProgress!.date).toISOString()).toBe(
      new Date('2025-08-05T00:00:00.000Z').toISOString()
    )
  })

  it('preserves downstream gaps when earlier items move', () => {
    const adjuster = useScheduleAdjuster()
    let calendar = JSON.parse(JSON.stringify(baseCalendar)) as Calendar

    calendar = adjuster.shiftScheduledItemsLocally(calendar, {
      scheduledItemId: 'reference-2',
      shiftByDays: 2,
    })

    const item1AfterFirstShift = calendar.scheduledItems.find(
      (item) => item.id === 'reference-1'
    )!
    const item2AfterFirstShift = calendar.scheduledItems.find(
      (item) => item.id === 'reference-2'
    )!
    const initialGapMs =
      new Date(item2AfterFirstShift.date).getTime() -
      new Date(item1AfterFirstShift.date).getTime()

    const shiftedAgain = adjuster.shiftScheduledItemsLocally(calendar, {
      scheduledItemId: 'reference-1',
      shiftByDays: -1,
    })

    const item1AfterSecondShift = shiftedAgain.scheduledItems.find(
      (item) => item.id === 'reference-1'
    )!
    const item2AfterSecondShift = shiftedAgain.scheduledItems.find(
      (item) => item.id === 'reference-2'
    )!
    const finalGapMs =
      new Date(item2AfterSecondShift.date).getTime() -
      new Date(item1AfterSecondShift.date).getTime()

    expect(finalGapMs).toBe(initialGapMs)
  })

  it('skips global exception dates when shifting items', () => {
    const adjuster = useScheduleAdjuster()
    const calendar: Calendar = {
      id: 'cal-exception',
      name: 'Exception Test',
      startDate: toUtcIso('2025-12-14'),
      includeWeekends: false,
      includeExceptions: true,
      layers: [
        {
          key: 'mercy',
          name: "Mercy's School",
          color: '#ef4444',
          description: '',
          chainBehavior: 'linked',
          kind: 'standard',
          respectsGlobalExceptions: true,
        },
        {
          key: 'exceptions',
          name: 'Holidays',
          color: '#22c55e',
          description: '',
          chainBehavior: 'independent',
          kind: 'exception',
        },
      ],
      scheduledItems: [
        {
          id: 'mercy-73',
          date: toUtcIso('2025-12-12'),
          layerKey: 'mercy',
          sequenceIndex: 73,
          title: 'Day 73',
          description: '',
          notes: '',
          durationDays: 1,
          metadata: {},
        },
        {
          id: 'mercy-74',
          date: toUtcIso('2025-12-13'),
          layerKey: 'mercy',
          sequenceIndex: 74,
          title: 'Day 74',
          description: '',
          notes: '',
          durationDays: 1,
          metadata: {},
        },
        {
          id: 'mercy-75',
          date: toUtcIso('2025-12-16'),
          layerKey: 'mercy',
          sequenceIndex: 75,
          title: 'Day 75',
          description: '',
          notes: '',
          durationDays: 1,
          metadata: {},
        },
        {
          id: 'exception-15',
          date: toUtcIso('2025-12-15'),
          layerKey: 'exceptions',
          sequenceIndex: 1,
          title: 'Exception Day',
          description: '',
          notes: '',
          durationDays: 1,
          metadata: {},
          // No targetLayerKeys = global exception
        },
      ],
    }

    // Shift Day 73 back by 1 day (from 12th to 11th)
    // Day 74 should move to 12th (where Day 73 was)
    // Day 75 should stay on 16th, skipping the exception on 15th
    const shifted = adjuster.shiftScheduledItemsLocally(calendar, {
      scheduledItemId: 'mercy-73',
      shiftByDays: -1,
    })

    const day73 = shifted.scheduledItems.find((item) => item.id === 'mercy-73')!
    const day74 = shifted.scheduledItems.find((item) => item.id === 'mercy-74')!
    const day75 = shifted.scheduledItems.find((item) => item.id === 'mercy-75')!

    // Day 73 should move back 1 day (to 11th)
    expect(new Date(day73.date).toISOString().slice(0, 10)).toBe('2025-12-11')

    // Day 74 should move to where Day 73 was (12th), maintaining 1-day gap
    expect(new Date(day74.date).toISOString().slice(0, 10)).toBe('2025-12-12')

    // Day 75 should stay on 16th, skipping the exception on 15th
    // The gap between Day 74 (13th) and Day 75 (16th) is preserved
    // When Day 74 moves to 12th, Day 75 maintains the same gap pattern, staying on 16th
    expect(new Date(day75.date).toISOString().slice(0, 10)).toBe('2025-12-16')
  })

  it('moves an exception independently without reflowing later exceptions', () => {
    const adjuster = useScheduleAdjuster()
    const calendar: Calendar = {
      id: 'cal-exception-move',
      name: 'Exception Move',
      startDate: toUtcIso('2026-03-02'),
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
          id: 'ex-1',
          date: toUtcIso('2026-03-06'),
          layerKey: 'exceptions',
          sequenceIndex: 1,
          title: 'Team Holiday',
          description: '',
          notes: '',
          durationDays: 1,
          metadata: {},
        },
        {
          id: 'ex-2',
          date: toUtcIso('2026-03-11'),
          layerKey: 'exceptions',
          sequenceIndex: 2,
          title: 'Office Closed',
          description: '',
          notes: '',
          durationDays: 1,
          metadata: {},
        },
        {
          id: 'ex-3',
          date: toUtcIso('2026-03-16'),
          layerKey: 'exceptions',
          sequenceIndex: 3,
          title: 'Blackout Day',
          description: '',
          notes: '',
          durationDays: 1,
          metadata: {},
        },
      ],
    }

    const shifted = adjuster.shiftScheduledItemsLocally(calendar, {
      scheduledItemId: 'ex-1',
      shiftByDays: 3,
      layerKeys: ['exceptions'],
    })

    expect(
      new Date(shifted.scheduledItems.find((item) => item.id === 'ex-1')!.date)
        .toISOString()
        .slice(0, 10)
    ).toBe('2026-03-09')
    expect(
      new Date(shifted.scheduledItems.find((item) => item.id === 'ex-2')!.date)
        .toISOString()
        .slice(0, 10)
    ).toBe('2026-03-11')
    expect(
      new Date(shifted.scheduledItems.find((item) => item.id === 'ex-3')!.date)
        .toISOString()
        .slice(0, 10)
    ).toBe('2026-03-16')
  })

  it('treats key=exceptions as an exception layer even when kind is missing/standard', () => {
    const adjuster = useScheduleAdjuster()
    const calendar: Calendar = {
      id: 'cal-legacy-exceptions-key',
      name: 'Legacy Key',
      startDate: toUtcIso('2026-03-02'),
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
          chainBehavior: 'linked',
          kind: 'standard',
        },
      ],
      scheduledItems: [
        {
          id: 'ex-1',
          date: toUtcIso('2026-03-04'),
          layerKey: 'exceptions',
          sequenceIndex: 1,
          title: 'Holiday',
          description: '',
          notes: '',
          durationDays: 1,
          metadata: {},
        },
        {
          id: 'ex-2',
          date: toUtcIso('2026-03-06'),
          layerKey: 'exceptions',
          sequenceIndex: 2,
          title: 'Blackout',
          description: '',
          notes: '',
          durationDays: 1,
          metadata: {},
        },
        {
          id: 'plan-1',
          date: toUtcIso('2026-03-05'),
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

    const shifted = adjuster.shiftScheduledItemsLocally(calendar, {
      scheduledItemId: 'ex-1',
      shiftByDays: 1,
      layerKeys: ['exceptions'],
    })

    expect(
      new Date(shifted.scheduledItems.find((item) => item.id === 'ex-1')!.date)
        .toISOString()
        .slice(0, 10)
    ).toBe('2026-03-05')
    // Later exception must not chain-follow.
    expect(
      new Date(shifted.scheduledItems.find((item) => item.id === 'ex-2')!.date)
        .toISOString()
        .slice(0, 10)
    ).toBe('2026-03-06')
    // Plan item on the new exception date is displaced.
    expect(
      new Date(shifted.scheduledItems.find((item) => item.id === 'plan-1')!.date)
        .toISOString()
        .slice(0, 10)
    ).toBe('2026-03-09')
  })

  it('does not reflow followers on an independent standard layer', () => {
    const adjuster = useScheduleAdjuster()
    const calendar: Calendar = {
      id: 'cal-independent',
      name: 'Independent Layer',
      startDate: toUtcIso('2026-03-02'),
      includeWeekends: false,
      includeExceptions: false,
      layers: [
        {
          key: 'notes',
          name: 'Loose Notes',
          color: '#64748b',
          description: '',
          chainBehavior: 'independent',
          kind: 'standard',
        },
      ],
      scheduledItems: [
        {
          id: 'n1',
          date: toUtcIso('2026-03-02'),
          layerKey: 'notes',
          sequenceIndex: 1,
          title: 'Note 1',
          description: '',
          notes: '',
          durationDays: 1,
          metadata: {},
        },
        {
          id: 'n2',
          date: toUtcIso('2026-03-03'),
          layerKey: 'notes',
          sequenceIndex: 2,
          title: 'Note 2',
          description: '',
          notes: '',
          durationDays: 1,
          metadata: {},
        },
        {
          id: 'n3',
          date: toUtcIso('2026-03-04'),
          layerKey: 'notes',
          sequenceIndex: 3,
          title: 'Note 3',
          description: '',
          notes: '',
          durationDays: 1,
          metadata: {},
        },
      ],
    }

    const shifted = adjuster.shiftScheduledItemsLocally(calendar, {
      scheduledItemId: 'n1',
      shiftByDays: 2,
      layerKeys: ['notes'],
    })

    expect(
      new Date(shifted.scheduledItems.find((item) => item.id === 'n1')!.date)
        .toISOString()
        .slice(0, 10)
    ).toBe('2026-03-04')
    expect(
      new Date(shifted.scheduledItems.find((item) => item.id === 'n2')!.date)
        .toISOString()
        .slice(0, 10)
    ).toBe('2026-03-03')
    expect(
      new Date(shifted.scheduledItems.find((item) => item.id === 'n3')!.date)
        .toISOString()
        .slice(0, 10)
    ).toBe('2026-03-04')
  })

  it('skips weekends when a linked chain advances past Friday', () => {
    const adjuster = useScheduleAdjuster()
    const calendar: Calendar = {
      id: 'cal-weekend',
      name: 'Weekend Skip',
      startDate: toUtcIso('2026-03-02'),
      includeWeekends: false,
      includeExceptions: false,
      layers: [
        {
          key: 'plan',
          name: 'Work Plan',
          color: '#2563eb',
          description: '',
          chainBehavior: 'linked',
          kind: 'standard',
        },
      ],
      scheduledItems: [
        {
          id: 'd1',
          date: toUtcIso('2026-03-06'), // Friday
          layerKey: 'plan',
          sequenceIndex: 1,
          title: 'Day 1',
          description: '',
          notes: '',
          durationDays: 1,
          metadata: {},
        },
        {
          id: 'd2',
          date: toUtcIso('2026-03-09'), // Monday
          layerKey: 'plan',
          sequenceIndex: 2,
          title: 'Day 2',
          description: '',
          notes: '',
          durationDays: 1,
          metadata: {},
        },
      ],
    }

    const shifted = adjuster.shiftScheduledItemsLocally(calendar, {
      scheduledItemId: 'd1',
      shiftByDays: 1,
      layerKeys: ['plan'],
    })

    expect(
      new Date(shifted.scheduledItems.find((item) => item.id === 'd1')!.date)
        .toISOString()
        .slice(0, 10)
    ).toBe('2026-03-09')
    expect(
      new Date(shifted.scheduledItems.find((item) => item.id === 'd2')!.date)
        .toISOString()
        .slice(0, 10)
    ).toBe('2026-03-10')
  })

  it('places an exception on the exact shifted date without school-day snapping', () => {
    const adjuster = useScheduleAdjuster()
    const calendar: Calendar = {
      id: 'cal-exception-weekend',
      name: 'Exception Weekend',
      startDate: toUtcIso('2026-03-02'),
      includeWeekends: false,
      includeExceptions: true,
      layers: [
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
          id: 'ex-fri',
          date: toUtcIso('2026-03-06'),
          layerKey: 'exceptions',
          sequenceIndex: 1,
          title: 'Friday Holiday',
          description: '',
          notes: '',
          durationDays: 1,
          metadata: {},
        },
      ],
    }

    const shifted = adjuster.shiftScheduledItemsLocally(calendar, {
      scheduledItemId: 'ex-fri',
      shiftByDays: 1,
      layerKeys: ['exceptions'],
    })

    // Saturday — exception layers use the raw date, not next school day.
    expect(
      new Date(shifted.scheduledItems.find((item) => item.id === 'ex-fri')!.date)
        .toISOString()
        .slice(0, 10)
    ).toBe('2026-03-07')
  })
})

describe('useScheduleAdjuster exception displacement', () => {
  const item = (
    id: string,
    layerKey: string,
    sequenceIndex: number,
    date: string,
    extra: Partial<Calendar['scheduledItems'][number]> = {}
  ): Calendar['scheduledItems'][number] => ({
    id,
    date: toUtcIso(date),
    layerKey,
    sequenceIndex,
    title: id,
    description: '',
    notes: '',
    durationDays: 1,
    metadata: {},
    ...extra,
  })

  const buildCalendar = (
    options: { includeExceptions?: boolean; holidayTargets?: string[] } = {}
  ): Calendar => ({
    id: 'cal-displace',
    name: 'Displacement',
    startDate: toUtcIso('2026-03-02'),
    includeWeekends: false,
    includeExceptions: options.includeExceptions ?? true,
    layers: [
      { key: 'plan', name: 'Plan', color: '', description: '', chainBehavior: 'linked', kind: 'standard' },
      { key: 'notes', name: 'Notes', color: '', description: '', chainBehavior: 'independent', kind: 'standard' },
      {
        key: 'free',
        name: 'Ignores Global',
        color: '',
        description: '',
        chainBehavior: 'linked',
        kind: 'standard',
        respectsGlobalExceptions: false,
      },
      { key: 'exceptions', name: 'Exceptions', color: '', description: '', chainBehavior: 'independent', kind: 'exception' },
    ],
    scheduledItems: [
      item('p1', 'plan', 1, '2026-03-02'),
      item('p2', 'plan', 2, '2026-03-03'),
      item('p3', 'plan', 3, '2026-03-04'),
      item('p4', 'plan', 4, '2026-03-05'),
      item('p5', 'plan', 5, '2026-03-06'),
      item('n1', 'notes', 1, '2026-03-02'),
      item('n2', 'notes', 2, '2026-03-03'),
      item('n3', 'notes', 3, '2026-03-04'),
      item('f1', 'free', 1, '2026-03-04'),
      item('f2', 'free', 2, '2026-03-05'),
      item('holiday', 'exceptions', 1, '2026-03-09', {
        targetLayerKeys: options.holidayTargets,
      }),
      item('blackout', 'exceptions', 2, '2026-03-13'),
    ],
  })

  const dayOf = (calendar: Calendar, id: string) =>
    new Date(calendar.scheduledItems.find((entry) => entry.id === id)!.date)
      .toISOString()
      .slice(0, 10)
  const datesFor = (calendar: Calendar, ids: string[]) => ids.map((id) => dayOf(calendar, id))

  const moveHoliday = (calendar: Calendar, shiftByDays: number) =>
    useScheduleAdjuster().shiftScheduledItemsLocally(calendar, {
      scheduledItemId: 'holiday',
      shiftByDays,
      layerKeys: ['exceptions'],
    })

  it('bumps a linked item off the new exception date and chain-reflows followers', () => {
    const shifted = moveHoliday(buildCalendar(), -5) // Mon 3/9 → Wed 3/4

    expect(dayOf(shifted, 'holiday')).toBe('2026-03-04')
    expect(datesFor(shifted, ['p1', 'p2', 'p3', 'p4', 'p5'])).toEqual([
      '2026-03-02', '2026-03-03', '2026-03-05', '2026-03-06', '2026-03-09',
    ])
  })

  it('moves only the bumped item on an independent layer', () => {
    const shifted = moveHoliday(buildCalendar(), -6) // → Tue 3/3

    expect(datesFor(shifted, ['n1', 'n2', 'n3'])).toEqual([
      '2026-03-02', '2026-03-04', '2026-03-04',
    ])
  })

  it('leaves layers that ignore global exceptions and other exceptions untouched', () => {
    const shifted = moveHoliday(buildCalendar(), -5)

    expect(datesFor(shifted, ['f1', 'f2'])).toEqual(['2026-03-04', '2026-03-05'])
    expect(dayOf(shifted, 'blackout')).toBe('2026-03-13')
  })

  it('only displaces target layers for a scoped exception', () => {
    const shifted = moveHoliday(buildCalendar({ holidayTargets: ['notes'] }), -5)

    expect(datesFor(shifted, ['n1', 'n2', 'n3'])).toEqual([
      '2026-03-02', '2026-03-03', '2026-03-05',
    ])
    expect(dayOf(shifted, 'p3')).toBe('2026-03-04')
  })

  it('keeps stacked same-day linked items together when bumped', () => {
    const calendar = buildCalendar()
    calendar.scheduledItems.push(item('p3b', 'plan', 3, '2026-03-04'))

    const shifted = moveHoliday(calendar, -5)

    expect(dayOf(shifted, 'p3')).toBe('2026-03-05')
    expect(dayOf(shifted, 'p3b')).toBe('2026-03-05')
  })

  it('keeps a weekend follower one valid day behind instead of jumping years', () => {
    const calendar = buildCalendar()
    calendar.scheduledItems.push(item('p6-sat', 'plan', 6, '2026-03-07'))

    const shifted = moveHoliday(calendar, -3) // Mon 3/9 → Fri 3/6

    expect(dayOf(shifted, 'p5')).toBe('2026-03-09')
    expect(dayOf(shifted, 'p6-sat')).toBe('2026-03-10')
  })

  it('does not displace anything when the calendar ignores exceptions', () => {
    const shifted = moveHoliday(buildCalendar({ includeExceptions: false }), -5)

    expect(dayOf(shifted, 'holiday')).toBe('2026-03-04')
    expect(dayOf(shifted, 'p3')).toBe('2026-03-04')
  })
})


describe('linked overlap resolutions', () => {
  function buildLinkedCalendar(): Calendar {
    return {
      id: 'cal-overlap-adjust',
      name: 'Overlap Adjust',
      startDate: toUtcIso('2026-03-02'),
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
          date: toUtcIso('2026-03-02'),
          layerKey: 'plan',
          sequenceIndex: 1,
          title: 'Day 1',
          description: '',
          notes: '',
          durationDays: 1,
          metadata: {},
        },
        {
          id: 'p2',
          date: toUtcIso('2026-03-03'),
          layerKey: 'plan',
          sequenceIndex: 2,
          title: 'Day 2',
          description: '',
          notes: '',
          durationDays: 1,
          metadata: {},
        },
        {
          id: 'p3',
          date: toUtcIso('2026-03-04'),
          layerKey: 'plan',
          sequenceIndex: 3,
          title: 'Day 3',
          description: '',
          notes: '',
          durationDays: 1,
          metadata: {},
        },
      ],
    }
  }

  const dayOf = (calendar: Calendar, id: string) =>
    new Date(calendar.scheduledItems.find((entry) => entry.id === id)!.date)
      .toISOString()
      .slice(0, 10)

  const seqOf = (calendar: Calendar, id: string) =>
    calendar.scheduledItems.find((entry) => entry.id === id)!.sequenceIndex

  it('new-chain-head allows overlap and promotes the moved item to sequence 1', () => {
    const adjuster = useScheduleAdjuster()
    const shifted = adjuster.shiftScheduledItemsLocally(buildLinkedCalendar(), {
      scheduledItemId: 'p3',
      shiftByDays: -2,
      overlapResolution: 'new-chain-head',
    })

    expect(dayOf(shifted, 'p3')).toBe('2026-03-02')
    expect(dayOf(shifted, 'p1')).toBe('2026-03-02')
    expect(dayOf(shifted, 'p2')).toBe('2026-03-03')
    expect(seqOf(shifted, 'p3')).toBe(1)
    expect(seqOf(shifted, 'p1')).toBe(2)
    expect(seqOf(shifted, 'p2')).toBe(3)
  })

  it('push-preceding moves earlier items back so the drop day is clean', () => {
    const adjuster = useScheduleAdjuster()
    const shifted = adjuster.shiftScheduledItemsLocally(buildLinkedCalendar(), {
      scheduledItemId: 'p3',
      shiftByDays: -2,
      overlapResolution: 'push-preceding',
    })

    expect(dayOf(shifted, 'p3')).toBe('2026-03-02')
    expect(dayOf(shifted, 'p2')).toBe('2026-02-27')
    expect(dayOf(shifted, 'p1')).toBe('2026-02-26')
    expect(seqOf(shifted, 'p1')).toBe(1)
    expect(seqOf(shifted, 'p2')).toBe(2)
    expect(seqOf(shifted, 'p3')).toBe(3)
  })

  it('omitted overlapResolution keeps sequences when overlapping (legacy)', () => {
    const adjuster = useScheduleAdjuster()
    const shifted = adjuster.shiftScheduledItemsLocally(buildLinkedCalendar(), {
      scheduledItemId: 'p3',
      shiftByDays: -2,
    })

    expect(dayOf(shifted, 'p3')).toBe('2026-03-02')
    expect(dayOf(shifted, 'p1')).toBe('2026-03-02')
    expect(seqOf(shifted, 'p1')).toBe(1)
    expect(seqOf(shifted, 'p3')).toBe(3)
  })
})
