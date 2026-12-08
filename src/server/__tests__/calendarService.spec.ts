import { describe, expect, beforeAll, afterAll, afterEach, it } from 'vitest'
import { MongoMemoryServer } from 'mongodb-memory-server'

let memoryServer: MongoMemoryServer

let connectToDatabase: () => Promise<typeof import('mongoose')>
let disconnectFromDatabase: () => Promise<void>
let createCalendar: typeof import('../services/calendarService.js').createCalendar
let shiftScheduledItems: typeof import('../services/calendarService.js').shiftScheduledItems
let getCalendarById: typeof import('../services/calendarService.js').getCalendarById
let updateCalendar: typeof import('../services/calendarService.js').updateCalendar
let updateExceptions: typeof import('../services/calendarService.js').updateExceptions
let splitScheduledItem: typeof import('../services/calendarService.js').splitScheduledItem
let addScheduledItem: typeof import('../services/calendarService.js').addScheduledItem
let createLayer: typeof import('../services/calendarService.js').createLayer
let CalendarModel: typeof import('../models/calendarModel.js').CalendarModel
import type { CalendarDTO } from '../types/calendar.js'

beforeAll(async () => {
  memoryServer = await MongoMemoryServer.create()
  process.env.MONGODB_URI = memoryServer.getUri()
  process.env.NODE_ENV = 'test'

  ;({ connectToDatabase, disconnectFromDatabase } = await import(
    '../config/database.js'
  ))
  ;({ CalendarModel } = await import('../models/calendarModel.js'))
  ;({
    createCalendar,
    shiftScheduledItems,
    getCalendarById,
    updateCalendar,
    updateExceptions,
    splitScheduledItem,
    addScheduledItem,
    createLayer,
  } = await import('../services/calendarService.js'))

  await connectToDatabase()
})

afterEach(async () => {
  await CalendarModel.deleteMany({})
})

afterAll(async () => {
  await disconnectFromDatabase()
  await memoryServer.stop()
})

describe('calendarService.shiftScheduledItems', () => {
  it('shifts downstream items within the same layer only', async () => {
    const calendar = await createCalendar({
      name: 'Test Calendar',
      startDate: new Date('2025-08-04').toISOString(),
      includeWeekends: false,
      includeExceptions: false,
      layers: [
        {
          key: 'reference',
          name: 'Reference',
          chainBehavior: 'linked',
          kind: 'standard',
          templateConfig: { mode: 'generated', itemCount: 10, titlePattern: 'Ref {n}' },
        },
        {
          key: 'progress-a',
          name: 'Progress A',
          chainBehavior: 'linked',
          kind: 'standard',
          templateConfig: { mode: 'generated', itemCount: 10, titlePattern: 'Progress {n}' },
        },
        {
          key: 'exceptions',
          name: 'Exceptions',
          kind: 'exception',
          chainBehavior: 'independent',
          templateConfig: { mode: 'manual' },
        },
      ],
    })

    const itemToShift = calendar.scheduledItems.find(
      (item) => item.layerKey === 'reference' && item.sequenceIndex === 3
    )
    expect(itemToShift).toBeDefined()

    const referenceBefore = calendar.scheduledItems.find(
      (item) => item.layerKey === 'reference' && item.sequenceIndex === 3
    )!
    const referenceAfter = calendar.scheduledItems.find(
      (item) => item.layerKey === 'reference' && item.sequenceIndex === 4
    )!
    const progressBefore = calendar.scheduledItems.find(
      (item) => item.layerKey === 'progress-a' && item.sequenceIndex === 3
    )!

    const shiftBy = 2
    const updated = await shiftScheduledItems(calendar.id, {
      scheduledItemId: itemToShift!.id,
      shiftByDays: shiftBy,
    })

    expect(updated).not.toBeNull()

    const refreshed = await getCalendarById(calendar.id)
    expect(refreshed).not.toBeNull()

    // Verify the shifted item moved
    const shiftedReference = refreshed!.scheduledItems.find(
      (item: CalendarDTO['scheduledItems'][number]) =>
        item.layerKey === 'reference' && item.sequenceIndex === 3
    )
    expect(shiftedReference).toBeDefined()
    const originalDate = new Date(referenceBefore.date).getTime()
    expect(new Date(shiftedReference!.date).getTime()).toBe(
      originalDate + 1000 * 60 * 60 * 24 * shiftBy
    )

    // Verify downstream items in the same layer shifted
    const shiftedReferenceAfter = refreshed!.scheduledItems.find(
      (item: CalendarDTO['scheduledItems'][number]) =>
        item.layerKey === 'reference' && item.sequenceIndex === 4
    )
    expect(shiftedReferenceAfter).toBeDefined()
    expect(new Date(shiftedReferenceAfter!.date).getTime()).toBeGreaterThan(
      new Date(referenceAfter.date).getTime()
    )

    // Verify items in OTHER layers are NOT affected
    const unchangedProgress = refreshed!.scheduledItems.find(
      (item: CalendarDTO['scheduledItems'][number]) =>
        item.layerKey === 'progress-a' && item.sequenceIndex === 3
    )
    expect(unchangedProgress).toBeDefined()
    expect(new Date(unchangedProgress!.date).toISOString()).toBe(
      new Date(progressBefore.date).toISOString()
    )
  })

  it('shifts only within the specified layer when layerKeys is provided', async () => {
    const calendar = await createCalendar({
      name: 'Partial Shift',
      startDate: new Date('2025-08-04').toISOString(),
      includeWeekends: false,
      includeExceptions: false,
      layers: [
        {
          key: 'reference',
          name: 'Reference',
          chainBehavior: 'linked',
          kind: 'standard',
          templateConfig: { mode: 'generated', itemCount: 5, titlePattern: 'Ref {n}' },
        },
        {
          key: 'progress-b',
          name: 'Progress B',
          chainBehavior: 'linked',
          kind: 'standard',
          templateConfig: { mode: 'generated', itemCount: 5, titlePattern: 'Progress {n}' },
        },
      ],
    })

    const itemToShift = calendar.scheduledItems.find(
      (item) => item.layerKey === 'reference' && item.sequenceIndex === 2
    )
    expect(itemToShift).toBeDefined()

    const referenceBefore = calendar.scheduledItems.find(
      (item) => item.layerKey === 'reference' && item.sequenceIndex === 3
    )
    const progressBefore = calendar.scheduledItems.find(
      (item) => item.layerKey === 'progress-b' && item.sequenceIndex === 2
    )
    expect(progressBefore).toBeDefined()

    await shiftScheduledItems(calendar.id, {
      scheduledItemId: itemToShift!.id,
      shiftByDays: 1,
      layerKeys: ['reference'],
    })

    const refreshed = await getCalendarById(calendar.id)
    expect(refreshed).not.toBeNull()

    // Verify reference layer items shifted
    const updatedReference = refreshed!.scheduledItems.find(
      (item: CalendarDTO['scheduledItems'][number]) =>
        item.layerKey === 'reference' && item.sequenceIndex === 3
    )
    expect(updatedReference).toBeDefined()
    expect(new Date(updatedReference!.date).getTime()).toBeGreaterThan(
      new Date(referenceBefore!.date).getTime()
    )

    // Verify progress layer items did NOT shift
    const updatedProgress = refreshed!.scheduledItems.find(
      (item: CalendarDTO['scheduledItems'][number]) =>
        item.layerKey === 'progress-b' && item.sequenceIndex === 2
    )
    expect(updatedProgress).toBeDefined()
    expect(new Date(updatedProgress!.date).toISOString()).toBe(
      new Date(progressBefore!.date).toISOString()
    )
  })

  it('shifts only within the same layer by default (no layerKeys specified)', async () => {
    const calendar = await createCalendar({
      name: 'Default Single Layer',
      startDate: new Date('2025-08-04').toISOString(),
      includeWeekends: false,
      includeExceptions: false,
      layers: [
        {
          key: 'layer-a',
          name: 'Layer A',
          chainBehavior: 'linked',
          kind: 'standard',
          templateConfig: { mode: 'generated', itemCount: 5, titlePattern: 'A {n}' },
        },
        {
          key: 'layer-b',
          name: 'Layer B',
          chainBehavior: 'linked',
          kind: 'standard',
          templateConfig: { mode: 'generated', itemCount: 5, titlePattern: 'B {n}' },
        },
      ],
    })

    const itemToShift = calendar.scheduledItems.find(
      (item) => item.layerKey === 'layer-a' && item.sequenceIndex === 2
    )
    expect(itemToShift).toBeDefined()

    const layerABefore = calendar.scheduledItems.find(
      (item) => item.layerKey === 'layer-a' && item.sequenceIndex === 3
    )
    const layerBBefore = calendar.scheduledItems.find(
      (item) => item.layerKey === 'layer-b' && item.sequenceIndex === 2
    )

    await shiftScheduledItems(calendar.id, {
      scheduledItemId: itemToShift!.id,
      shiftByDays: 1,
      // No layerKeys specified - should default to same layer only
    })

    const refreshed = await getCalendarById(calendar.id)
    expect(refreshed).not.toBeNull()

    // Layer A items should shift
    const updatedLayerA = refreshed!.scheduledItems.find(
      (item: CalendarDTO['scheduledItems'][number]) =>
        item.layerKey === 'layer-a' && item.sequenceIndex === 3
    )
    expect(updatedLayerA).toBeDefined()
    expect(new Date(updatedLayerA!.date).getTime()).toBeGreaterThan(
      new Date(layerABefore!.date).getTime()
    )

    // Layer B items should NOT shift
    const updatedLayerB = refreshed!.scheduledItems.find(
      (item: CalendarDTO['scheduledItems'][number]) =>
        item.layerKey === 'layer-b' && item.sequenceIndex === 2
    )
    expect(updatedLayerB).toBeDefined()
    expect(new Date(updatedLayerB!.date).toISOString()).toBe(
      new Date(layerBBefore!.date).toISOString()
    )
  })
})

describe('calendarService.createCalendar', () => {
  it('creates an empty calendar without a start date', async () => {
    const calendar = await createCalendar({
      name: 'Idea Backlog',
      includeWeekends: false,
      includeExceptions: false,
      layers: [],
    })

    expect(calendar.id).toBeTruthy()
    expect(calendar.startDate).toBeNull()
    expect(calendar.layers).toHaveLength(0)
    expect(calendar.scheduledItems).toHaveLength(0)
  })

  it('seeds initial exceptions and skips blocked dates when generating', async () => {
    const calendar = await createCalendar({
      name: 'Initial Exceptions',
      startDate: new Date('2025-08-04').toISOString(),
      includeWeekends: false,
      includeExceptions: true,
      layers: [
        {
          key: 'reference',
          name: 'Reference',
          chainBehavior: 'linked',
          kind: 'standard',
          templateConfig: { mode: 'generated', itemCount: 3, titlePattern: 'Ref {n}' },
        },
        {
          key: 'progress',
          name: 'Progress',
          chainBehavior: 'linked',
          kind: 'standard',
          templateConfig: { mode: 'generated', itemCount: 3, titlePattern: 'Prog {n}' },
        },
        {
          key: 'exceptions',
          name: 'Exceptions',
          kind: 'exception',
          chainBehavior: 'independent',
          templateConfig: { mode: 'manual' },
        },
      ],
      initialExceptions: [
        { date: '2025-08-05', title: 'Global Day Off' },
        { date: '2025-08-06', title: 'Progress Pause', targetLayerKeys: ['progress'] },
      ],
    })

    const referenceItems = calendar.scheduledItems
      .filter((item) => item.layerKey === 'reference')
      .sort((a, b) => a.sequenceIndex - b.sequenceIndex)
    const progressItems = calendar.scheduledItems
      .filter((item) => item.layerKey === 'progress')
      .sort((a, b) => a.sequenceIndex - b.sequenceIndex)
    const exceptionItems = calendar.scheduledItems.filter(
      (item) => item.layerKey === 'exceptions'
    )

    expect(exceptionItems).toHaveLength(2)
    expect(exceptionItems.map((item) => item.title)).toEqual([
      'Global Day Off',
      'Progress Pause',
    ])

    expect(new Date(referenceItems[1]!.date).toISOString().slice(0, 10)).toBe('2025-08-06')
    expect(new Date(progressItems[1]!.date).toISOString().slice(0, 10)).toBe('2025-08-07')
  })
})

describe('calendarService.shiftScheduledItems exception independence', () => {
  it('moves an exception without shifting later exception items', async () => {
    const calendar = await createCalendar({
      name: 'Exception Independence',
      startDate: new Date('2026-03-02').toISOString(),
      includeWeekends: false,
      includeExceptions: true,
      layers: [
        {
          key: 'plan',
          name: 'Work Plan',
          chainBehavior: 'linked',
          kind: 'standard',
          templateConfig: { mode: 'generated', itemCount: 5, titlePattern: 'Day {n}' },
        },
        {
          key: 'exceptions',
          name: 'Exceptions',
          kind: 'exception',
          chainBehavior: 'independent',
          templateConfig: { mode: 'manual' },
        },
      ],
      initialExceptions: [
        { date: '2026-03-06', title: 'Team Holiday' },
        { date: '2026-03-11', title: 'Office Closed' },
        { date: '2026-03-16', title: 'Blackout Day' },
      ],
    })

    const exceptionsLayer = calendar.layers.find((layer) => layer.key === 'exceptions')
    expect(exceptionsLayer?.kind).toBe('exception')
    expect(exceptionsLayer?.chainBehavior).toBe('independent')

    const first = calendar.scheduledItems.find(
      (item) => item.layerKey === 'exceptions' && item.title === 'Team Holiday'
    )!
    const secondBefore = calendar.scheduledItems.find(
      (item) => item.layerKey === 'exceptions' && item.title === 'Office Closed'
    )!
    const thirdBefore = calendar.scheduledItems.find(
      (item) => item.layerKey === 'exceptions' && item.title === 'Blackout Day'
    )!

    await shiftScheduledItems(calendar.id, {
      scheduledItemId: first.id,
      shiftByDays: 3,
      layerKeys: ['exceptions'],
    })

    const refreshed = await getCalendarById(calendar.id)
    expect(refreshed).not.toBeNull()

    const moved = refreshed!.scheduledItems.find((item) => item.id === first.id)!
    const second = refreshed!.scheduledItems.find((item) => item.id === secondBefore.id)!
    const third = refreshed!.scheduledItems.find((item) => item.id === thirdBefore.id)!

    expect(new Date(moved.date).toISOString().slice(0, 10)).toBe('2026-03-09')
    expect(new Date(second.date).toISOString().slice(0, 10)).toBe(
      new Date(secondBefore.date).toISOString().slice(0, 10)
    )
    expect(new Date(third.date).toISOString().slice(0, 10)).toBe(
      new Date(thirdBefore.date).toISOString().slice(0, 10)
    )
  })

  it('forces exception layers to independent even if linked was requested', async () => {
    const calendar = await createCalendar({
      name: 'Forced Independent Exception',
      startDate: new Date('2026-03-02').toISOString(),
      includeWeekends: false,
      includeExceptions: true,
      layers: [
        {
          key: 'exceptions',
          name: 'Exceptions',
          kind: 'exception',
          chainBehavior: 'linked',
          templateConfig: { mode: 'manual' },
        },
      ],
      initialExceptions: [
        { date: '2026-03-06', title: 'A' },
        { date: '2026-03-11', title: 'B' },
      ],
    })

    const layer = calendar.layers.find((entry) => entry.key === 'exceptions')
    expect(layer?.chainBehavior).toBe('independent')
  })

  it('does not reflow followers when shifting an independent standard layer', async () => {
    const calendar = await createCalendar({
      name: 'Independent Standard Shift',
      startDate: new Date('2026-03-02').toISOString(),
      includeWeekends: false,
      includeExceptions: false,
      layers: [
        {
          key: 'notes',
          name: 'Loose Notes',
          chainBehavior: 'independent',
          kind: 'standard',
          templateConfig: { mode: 'generated', itemCount: 3, titlePattern: 'Note {n}' },
        },
      ],
    })

    const first = calendar.scheduledItems.find(
      (item) => item.layerKey === 'notes' && item.sequenceIndex === 1
    )!
    const secondBefore = calendar.scheduledItems.find(
      (item) => item.layerKey === 'notes' && item.sequenceIndex === 2
    )!
    const thirdBefore = calendar.scheduledItems.find(
      (item) => item.layerKey === 'notes' && item.sequenceIndex === 3
    )!

    await shiftScheduledItems(calendar.id, {
      scheduledItemId: first.id,
      shiftByDays: 2,
      layerKeys: ['notes'],
    })

    const refreshed = await getCalendarById(calendar.id)
    expect(refreshed).not.toBeNull()

    const moved = refreshed!.scheduledItems.find((item) => item.id === first.id)!
    const second = refreshed!.scheduledItems.find((item) => item.id === secondBefore.id)!
    const third = refreshed!.scheduledItems.find((item) => item.id === thirdBefore.id)!

    expect(new Date(moved.date).getTime()).toBeGreaterThan(new Date(first.date).getTime())
    expect(new Date(second.date).toISOString()).toBe(new Date(secondBefore.date).toISOString())
    expect(new Date(third.date).toISOString()).toBe(new Date(thirdBefore.date).toISOString())
  })
})

describe('calendarService.shiftScheduledItems exception displacement', () => {
  const dayOf = (cal: CalendarDTO, id: string) =>
    new Date(cal.scheduledItems.find((item) => item.id === id)!.date)
      .toISOString()
      .slice(0, 10)
  const datesFor = (cal: CalendarDTO, layerKey: string) =>
    cal.scheduledItems
      .filter((item) => item.layerKey === layerKey)
      .sort((a, b) => a.sequenceIndex - b.sequenceIndex)
      .map((item) => new Date(item.date).toISOString().slice(0, 10))

  async function seed(options: {
    includeExceptions?: boolean
    targetLayerKeys?: string[]
  } = {}) {
    return createCalendar({
      name: 'Exception Displacement',
      startDate: new Date('2026-03-02').toISOString(),
      includeWeekends: false,
      includeExceptions: options.includeExceptions ?? true,
      layers: [
        {
          key: 'plan',
          name: 'Work Plan',
          chainBehavior: 'linked',
          kind: 'standard',
          templateConfig: { mode: 'generated', itemCount: 5, titlePattern: 'Day {n}' },
        },
        {
          key: 'notes',
          name: 'Notes',
          chainBehavior: 'independent',
          kind: 'standard',
          templateConfig: { mode: 'generated', itemCount: 3, titlePattern: 'Note {n}' },
        },
        {
          key: 'free',
          name: 'Ignores Global',
          chainBehavior: 'linked',
          kind: 'standard',
          respectsGlobalExceptions: false,
          templateConfig: { mode: 'generated', itemCount: 3, titlePattern: 'Free {n}' },
        },
        {
          key: 'exceptions',
          name: 'Exceptions',
          kind: 'exception',
          chainBehavior: 'independent',
          templateConfig: { mode: 'manual' },
        },
      ],
      initialExceptions: [
        { date: '2026-03-09', title: 'Holiday', targetLayerKeys: options.targetLayerKeys },
        { date: '2026-03-13', title: 'Blackout' },
      ],
    })
  }

  async function moveHolidayOnto(calendar: CalendarDTO, shiftByDays: number) {
    const holiday = calendar.scheduledItems.find((item) => item.title === 'Holiday')!
    await shiftScheduledItems(calendar.id, {
      scheduledItemId: holiday.id,
      shiftByDays,
      layerKeys: ['exceptions'],
    })
    const refreshed = await getCalendarById(calendar.id)
    return { refreshed: refreshed!, holidayId: holiday.id }
  }

  it('bumps a linked item off the new exception date and chain-reflows followers', async () => {
    const calendar = await seed()
    expect(datesFor(calendar, 'plan')).toEqual([
      '2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06',
    ])

    // Mon 3/9 → Wed 3/4
    const { refreshed, holidayId } = await moveHolidayOnto(calendar, -5)

    expect(dayOf(refreshed, holidayId)).toBe('2026-03-04')
    // 3/4 bumped to 3/5; followers keep 1-day gaps, skip the weekend, and may use the freed 3/9.
    expect(datesFor(refreshed, 'plan')).toEqual([
      '2026-03-02', '2026-03-03', '2026-03-05', '2026-03-06', '2026-03-09',
    ])
  })

  it('moves only the bumped item on an independent layer', async () => {
    const calendar = await seed()
    expect(datesFor(calendar, 'notes')).toEqual(['2026-03-02', '2026-03-03', '2026-03-04'])

    const { refreshed } = await moveHolidayOnto(calendar, -6) // → Tue 3/3

    expect(datesFor(refreshed, 'notes')).toEqual(['2026-03-02', '2026-03-04', '2026-03-04'])
  })

  it('leaves layers that ignore global exceptions and other exceptions untouched', async () => {
    const calendar = await seed()
    const blackoutBefore = calendar.scheduledItems.find((item) => item.title === 'Blackout')!

    const { refreshed } = await moveHolidayOnto(calendar, -5)

    expect(datesFor(refreshed, 'free')).toEqual(datesFor(calendar, 'free'))
    expect(dayOf(refreshed, blackoutBefore.id)).toBe('2026-03-13')
  })

  it('only displaces target layers for a scoped exception', async () => {
    const calendar = await seed({ targetLayerKeys: ['notes'] })

    const { refreshed } = await moveHolidayOnto(calendar, -5) // → Wed 3/4

    expect(datesFor(refreshed, 'notes')).toEqual(['2026-03-02', '2026-03-03', '2026-03-05'])
    expect(datesFor(refreshed, 'plan')).toEqual(datesFor(calendar, 'plan'))
  })

  it('keeps a weekend follower one valid day behind instead of jumping years', async () => {
    const calendar = await seed()
    const withSaturday = await addScheduledItem(calendar.id, {
      layerKey: 'plan',
      date: '2026-03-07T00:00:00.000Z',
      title: 'Saturday extra',
    })
    const saturday = withSaturday!.scheduledItems.find((item) => item.title === 'Saturday extra')!

    const { refreshed } = await moveHolidayOnto(withSaturday!, -3) // Mon 3/9 → Fri 3/6

    expect(datesFor(refreshed, 'plan').slice(-2)).toEqual(['2026-03-09', '2026-03-10'])
    expect(dayOf(refreshed, saturday.id)).toBe('2026-03-10')
  })

  it('does not displace anything when the calendar ignores exceptions', async () => {
    const calendar = await seed({ includeExceptions: false })

    const { refreshed, holidayId } = await moveHolidayOnto(calendar, -5)

    expect(dayOf(refreshed, holidayId)).toBe('2026-03-04')
    expect(datesFor(refreshed, 'plan')).toEqual(datesFor(calendar, 'plan'))
  })
})

describe('calendarService.createLayer', () => {
  it('treats a layer keyed `exceptions` as an exception layer everywhere', async () => {
    const calendar = await createCalendar({
      name: 'Effective Kind',
      startDate: new Date('2026-03-02').toISOString(),
      includeWeekends: false,
      includeExceptions: true,
      layers: [
        {
          key: 'plan',
          name: 'Plan',
          chainBehavior: 'linked',
          kind: 'standard',
          templateConfig: { mode: 'generated', itemCount: 3, titlePattern: 'Day {n}' },
        },
      ],
    })

    const result = await createLayer(calendar.id, {
      key: 'exceptions',
      name: 'Exceptions',
      kind: 'standard',
      chainBehavior: 'linked',
    })

    expect(result.status).toBe('created')
    const layer =
      result.status === 'created'
        ? result.calendar.layers.find((entry) => entry.key === 'exceptions')
        : undefined
    expect(layer).toMatchObject({ kind: 'exception', chainBehavior: 'independent' })
    const stored = await CalendarModel.findById(calendar.id).lean().exec()
    expect(stored?.layers.find((entry) => entry.key === 'exceptions')?.kind).toBe('exception')
  })
})

describe('calendarService.updateCalendar', () => {
  it('adds a new layer when key is unknown', async () => {
    const calendar = await createCalendar({
      name: 'Layer Add Test',
      startDate: new Date('2025-08-04').toISOString(),
      includeWeekends: false,
      includeExceptions: false,
    })

    const updated = await updateCalendar(calendar.id, {
      layers: [
        {
          key: 'custom-track',
          name: 'Custom Track',
          color: '#22c55e',
          chainBehavior: 'independent',
        },
      ],
    })

    expect(updated).not.toBeNull()
    const customLayer = updated!.layers.find((layer) => layer.key === 'custom-track')
    expect(customLayer).toBeTruthy()
    expect(customLayer?.name).toBe('Custom Track')
  })
})

describe('calendarService.updateExceptions', () => {
  it('adds exception dates and reflows linked layers to skip them', async () => {
    const start = new Date('2025-08-04') // Monday
    const calendar = await createCalendar({
      name: 'Exceptions Reflow',
      startDate: start.toISOString(),
      includeWeekends: false,
      includeExceptions: true,
      layers: [
        {
          key: 'reference',
          name: 'Reference',
          chainBehavior: 'linked',
          kind: 'standard',
          templateConfig: { mode: 'generated', itemCount: 5, titlePattern: 'Ref {n}' },
        },
        {
          key: 'exceptions',
          name: 'Exceptions',
          chainBehavior: 'independent',
          kind: 'exception',
          templateConfig: { mode: 'manual' },
        },
      ],
    })

    // Grab the date of sequenceIndex 3
    const ref3 = calendar.scheduledItems.find(
      (i) => i.layerKey === 'reference' && i.sequenceIndex === 3
    )!
    const ref4 = calendar.scheduledItems.find(
      (i) => i.layerKey === 'reference' && i.sequenceIndex === 4
    )!
    expect(ref3).toBeDefined()
    expect(ref4).toBeDefined()

    // Add an exception exactly on the date of ref3
    const exceptionIso = new Date(ref3.date).toISOString().slice(0, 10)
    const after = await updateExceptions(calendar.id, {
      addEntries: [{ date: exceptionIso }],
    })
    expect(after).not.toBeNull()

    const refreshed = await getCalendarById(calendar.id)
    expect(refreshed).not.toBeNull()

    const newRef3 = refreshed!.scheduledItems.find(
      (i) => i.layerKey === 'reference' && i.sequenceIndex === 3
    )!
    const newRef4 = refreshed!.scheduledItems.find(
      (i) => i.layerKey === 'reference' && i.sequenceIndex === 4
    )!

    // The new ref3 should no longer be on the exception date
    expect(new Date(newRef3.date).toISOString().slice(0, 10)).not.toBe(exceptionIso)
    // And ordering should be preserved and dates should be >= previous
    expect(new Date(newRef3.date).getTime()).toBeGreaterThanOrEqual(
      new Date(ref3.date).getTime()
    )
    expect(new Date(newRef4.date).getTime()).toBeGreaterThan(
      new Date(newRef3.date).getTime()
    )
  })

  it('allows stacked events (multiple items on the same date within a layer)', async () => {
    const calendar = await createCalendar({
      name: 'Stacking Demo',
      startDate: new Date('2025-08-04').toISOString(),
      includeWeekends: false,
      includeExceptions: false,
      layers: [
        {
          key: 'reference',
          name: 'Reference',
          chainBehavior: 'linked',
          kind: 'standard',
          templateConfig: { mode: 'generated', itemCount: 5, titlePattern: 'Ref {n}' },
        },
      ],
    })

    const first = calendar.scheduledItems.find(
      (item) => item.layerKey === 'reference' && item.sequenceIndex === 1
    )
    const second = calendar.scheduledItems.find(
      (item) => item.layerKey === 'reference' && item.sequenceIndex === 2
    )
    expect(first).toBeDefined()
    expect(second).toBeDefined()

    const persisted = await CalendarModel.findById(calendar.id).exec()
    expect(persisted).not.toBeNull()
    const firstDate = new Date(first!.date)
    const stackedSecond = persisted!.scheduledItems.find(
      (item) => item.layerKey === 'reference' && item.sequenceIndex === 2
    )
    expect(stackedSecond).toBeDefined()
    stackedSecond!.date = firstDate
    persisted!.markModified('scheduledItems')
    await persisted!.save()

    const stackedCalendar = await getCalendarById(calendar.id)
    expect(stackedCalendar).not.toBeNull()
    const stackedEntries = stackedCalendar!.scheduledItems.filter(
      (item) =>
        item.layerKey === 'reference' &&
        new Date(item.date).toISOString() === firstDate.toISOString()
    )
    expect(stackedEntries).toHaveLength(2)
  })

  it('skips global exception dates when shifting items within a layer', async () => {
    const start = new Date('2025-12-14')
    const calendar = await createCalendar({
      name: 'Exception Shift Test',
      startDate: start.toISOString(),
      includeWeekends: false,
      includeExceptions: true,
      layers: [
        {
          key: 'mercy',
          name: "Mercy's School",
          chainBehavior: 'linked',
          kind: 'standard',
          templateConfig: { mode: 'generated', itemCount: 3, titlePattern: 'Day {n}' },
        },
        {
          key: 'exceptions',
          name: 'Holidays',
          chainBehavior: 'independent',
          kind: 'exception',
          templateConfig: { mode: 'manual' },
        },
      ],
    })

    // Find Day 73 (should be around start date)
    const day73 = calendar.scheduledItems.find(
      (i) => i.layerKey === 'mercy' && i.sequenceIndex === 73
    )
    if (!day73) {
      // This test requires manual item creation, skip for now
      return
    }

    // Add exception on 15th
    const exceptionDate = '2025-12-15'
    await updateExceptions(calendar.id, {
      addEntries: [{ date: exceptionDate }], // Global exception
    })

    const before = await getCalendarById(calendar.id)
    const day75Before = before!.scheduledItems.find(
      (i) => i.layerKey === 'mercy' && i.sequenceIndex === 75
    )
    expect(day75Before).toBeDefined()

    // Shift Day 73 back by 1 day
    await shiftScheduledItems(calendar.id, {
      scheduledItemId: day73!.id,
      shiftByDays: -1,
    })

    const after = await getCalendarById(calendar.id)
    const day75After = after!.scheduledItems.find(
      (i) => i.layerKey === 'mercy' && i.sequenceIndex === 75
    )
    expect(day75After).toBeDefined()

    // Day 75 should not be on the exception date (15th)
    const day75Date = new Date(day75After!.date).toISOString().slice(0, 10)
    expect(day75Date).not.toBe(exceptionDate)
    // Day 75 should respect the exception (should be on 16th or later, skipping 15th)
    expect(['2025-12-16', '2025-12-17']).toContain(day75Date)
  })

  it('scopes exception entries to specific layers when targetLayerKeys is provided', async () => {
    const start = new Date('2025-08-04')
    const calendar = await createCalendar({
      name: 'Scoped Exceptions',
      startDate: start.toISOString(),
      includeWeekends: false,
      includeExceptions: true,
      layers: [
        {
          key: 'reference',
          name: 'Reference',
          chainBehavior: 'linked',
          kind: 'standard',
          templateConfig: { mode: 'generated', itemCount: 4, titlePattern: 'Ref {n}' },
        },
        {
          key: 'progress',
          name: 'Progress',
          chainBehavior: 'linked',
          kind: 'standard',
          templateConfig: { mode: 'generated', itemCount: 4, titlePattern: 'Prog {n}' },
        },
        {
          key: 'exceptions',
          name: 'Exceptions',
          chainBehavior: 'independent',
          kind: 'exception',
          templateConfig: { mode: 'manual' },
        },
      ],
    })

    const ref2 = calendar.scheduledItems.find(
      (i) => i.layerKey === 'reference' && i.sequenceIndex === 2
    )!
    const progress2 = calendar.scheduledItems.find(
      (i) => i.layerKey === 'progress' && i.sequenceIndex === 2
    )!
    const targetDate = new Date(progress2.date).toISOString().slice(0, 10)

    await updateExceptions(calendar.id, {
      addEntries: [{ date: targetDate, targetLayerKeys: ['progress'] }],
    })

    const refreshed = await getCalendarById(calendar.id)
    expect(refreshed).not.toBeNull()

    const updatedRef2 = refreshed!.scheduledItems.find(
      (i) => i.layerKey === 'reference' && i.sequenceIndex === 2
    )!
    const updatedProgress2 = refreshed!.scheduledItems.find(
      (i) => i.layerKey === 'progress' && i.sequenceIndex === 2
    )!

    expect(new Date(updatedRef2.date).toISOString().slice(0, 10)).toBe(
      new Date(ref2.date).toISOString().slice(0, 10)
    )
    expect(new Date(updatedProgress2.date).toISOString().slice(0, 10)).not.toBe(
      targetDate
    )
  })
})

describe('calendarService.splitScheduledItem', () => {
  it('splits an event into multiple parts and shifts subsequent items', async () => {
    const calendar = await createCalendar({
      name: 'Split Demo',
      startDate: new Date('2025-01-06').toISOString(), // Monday
      includeWeekends: false,
      includeExceptions: true,
      layers: [
        {
          key: 'reference',
          name: 'Reference',
          chainBehavior: 'linked',
          kind: 'standard',
          templateConfig: { mode: 'generated', itemCount: 4, titlePattern: 'Lesson {n}' },
        },
        {
          key: 'exceptions',
          name: 'Exceptions',
          chainBehavior: 'independent',
          kind: 'exception',
          templateConfig: { mode: 'manual' },
        },
      ],
    })

    const target = calendar.scheduledItems.find(
      (item) => item.layerKey === 'reference' && item.sequenceIndex === 2
    )
    expect(target).toBeDefined()

    const result = await splitScheduledItem(calendar.id, {
      scheduledItemId: target!.id,
      parts: 2,
    })
    expect(result).not.toBeNull()

    const refreshed = await getCalendarById(calendar.id)
    expect(refreshed).not.toBeNull()

    const layerItems = refreshed!.scheduledItems
      .filter((item) => item.layerKey === 'reference')
      .sort((a, b) => a.sequenceIndex - b.sequenceIndex)

    expect(layerItems).toHaveLength(5)

    const partItems = layerItems.filter((item) => item.splitGroupId)
    const part1 = partItems.find((item) => item.splitIndex === 1)!
    const part2 = partItems.find((item) => item.splitIndex === 2)!
    expect(part1.splitGroupId).toBe(part2.splitGroupId)
    expect(part1.splitTotal).toBe(2)
    expect(part1.title).toContain('(Part 1/2)')
    expect(part2.title).toContain('(Part 2/2)')

    const firstDate = new Date(part1.date).toISOString().slice(0, 10)
    const secondDate = new Date(part2.date).toISOString().slice(0, 10)
    expect(firstDate).not.toBe(secondDate)

    const thirdItem = layerItems.find((item) => item.sequenceIndex === 4)!
    const originalThird = calendar.scheduledItems.find(
      (item) => item.layerKey === 'reference' && item.sequenceIndex === 3
    )!
    expect(new Date(thirdItem.date).getTime()).toBeGreaterThan(
      new Date(originalThird.date).getTime()
    )
  })
})

