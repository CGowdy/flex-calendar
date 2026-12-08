import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { MongoMemoryServer } from 'mongodb-memory-server'

let memoryServer: MongoMemoryServer

let connectToDatabase: () => Promise<typeof import('mongoose')>
let disconnectFromDatabase: () => Promise<void>
let CalendarModel: typeof import('../models/calendarModel.js').CalendarModel
let createCalendar: typeof import('../services/calendarService.js').createCalendar
let ensurePortfolioSample: typeof import('../services/demoSeedService.js').ensurePortfolioSample
let resetPortfolioSample: typeof import('../services/demoSeedService.js').resetPortfolioSample
let PORTFOLIO_SAMPLE_ITEM_COUNT: typeof import('../demo/portfolioSample.js').PORTFOLIO_SAMPLE_ITEM_COUNT
let PORTFOLIO_SAMPLE_PRESET_KEY: typeof import('../demo/portfolioSample.js').PORTFOLIO_SAMPLE_PRESET_KEY

beforeAll(async () => {
  memoryServer = await MongoMemoryServer.create()
  process.env.MONGODB_URI = memoryServer.getUri()
  process.env.NODE_ENV = 'test'
  process.env.DEMO_MODE = 'false'

  ;({ connectToDatabase, disconnectFromDatabase } = await import(
    '../config/database.js'
  ))
  ;({ CalendarModel } = await import('../models/calendarModel.js'))
  ;({ createCalendar } = await import('../services/calendarService.js'))
  ;({
    ensurePortfolioSample,
    resetPortfolioSample,
  } = await import('../services/demoSeedService.js'))
  ;({
    PORTFOLIO_SAMPLE_ITEM_COUNT,
    PORTFOLIO_SAMPLE_PRESET_KEY,
  } = await import('../demo/portfolioSample.js'))

  await connectToDatabase()
})

afterEach(async () => {
  await CalendarModel.deleteMany({})
})

afterAll(async () => {
  await disconnectFromDatabase()
  await memoryServer.stop()
})

describe('demoSeedService', () => {
  it('ensures a portfolio sample once and is idempotent', async () => {
    const first = await ensurePortfolioSample({
      startDate: '2026-03-02T00:00:00.000Z',
    })
    expect(first.created).toBe(true)
    expect(first.calendar.presetKey).toBe(PORTFOLIO_SAMPLE_PRESET_KEY)
    expect(first.calendar.includeWeekends).toBe(false)
    expect(first.calendar.includeExceptions).toBe(true)

    const planItems = first.calendar.scheduledItems.filter(
      (item) => item.layerKey === 'plan'
    )
    const exceptionItems = first.calendar.scheduledItems.filter(
      (item) => item.layerKey === 'exceptions'
    )
    expect(planItems).toHaveLength(PORTFOLIO_SAMPLE_ITEM_COUNT)
    expect(exceptionItems).toHaveLength(3)

    const planLayer = first.calendar.layers.find((layer) => layer.key === 'plan')
    expect(planLayer?.chainBehavior).toBe('linked')

    const exceptionsLayer = first.calendar.layers.find(
      (layer) => layer.key === 'exceptions'
    )
    expect(exceptionsLayer?.kind).toBe('exception')
    expect(exceptionsLayer?.chainBehavior).toBe('independent')

    const second = await ensurePortfolioSample({
      startDate: '2026-03-02T00:00:00.000Z',
    })
    expect(second.created).toBe(false)
    expect(second.calendar.id).toBe(first.calendar.id)
    expect(await CalendarModel.countDocuments()).toBe(1)
  })

  it('resets the portfolio sample and can wipe other calendars', async () => {
    await createCalendar({
      name: 'Visitor Spam',
      includeWeekends: false,
      includeExceptions: false,
      layers: [],
    })
    const original = await ensurePortfolioSample({
      startDate: '2026-03-02T00:00:00.000Z',
    })

    const reset = await resetPortfolioSample({
      startDate: '2026-04-06T00:00:00.000Z',
      wipeAll: true,
    })

    expect(await CalendarModel.countDocuments()).toBe(1)
    expect(reset.id).not.toBe(original.calendar.id)
    expect(reset.presetKey).toBe(PORTFOLIO_SAMPLE_PRESET_KEY)
    expect(toDateOnly(reset.startDate)).toBe('2026-04-06')

    const exceptions = reset.scheduledItems.filter(
      (item) => item.layerKey === 'exceptions'
    )
    expect(exceptions).toHaveLength(3)
  })

  it('skips blocked exception dates when generating the plan chain', async () => {
    const { calendar } = await ensurePortfolioSample({
      startDate: '2026-03-02T00:00:00.000Z',
    })

    const planDates = calendar.scheduledItems
      .filter((item) => item.layerKey === 'plan')
      .map((item) => toDateOnly(item.date))

    // Exception offsets 4 / 9 / 14 from Monday start must not host plan items.
    expect(planDates).not.toContain('2026-03-06')
    expect(planDates).not.toContain('2026-03-11')
    expect(planDates).not.toContain('2026-03-16')
  })
})

function toDateOnly(value: Date | string | null | undefined): string {
  if (value == null) return ''
  return new Date(value).toISOString().slice(0, 10)
}
