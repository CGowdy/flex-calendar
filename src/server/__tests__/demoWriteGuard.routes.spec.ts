import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { MongoMemoryServer } from 'mongodb-memory-server'
import type { FastifyInstance } from 'fastify'

let memoryServer: MongoMemoryServer
let connectToDatabase: () => Promise<typeof import('mongoose')>
let disconnectFromDatabase: () => Promise<void>
let CalendarModel: typeof import('../models/calendarModel.js').CalendarModel
let buildServer: typeof import('../app.js').buildServer
let ensurePortfolioSample: typeof import('../services/demoSeedService.js').ensurePortfolioSample

let app: FastifyInstance

beforeAll(async () => {
  memoryServer = await MongoMemoryServer.create()
  process.env.MONGODB_URI = memoryServer.getUri()
  process.env.NODE_ENV = 'test'
  // WHY: env is parsed at import time — enable DEMO_MODE before loading app/routes.
  process.env.DEMO_MODE = 'true'

  ;({ connectToDatabase, disconnectFromDatabase } = await import(
    '../config/database.js'
  ))
  ;({ CalendarModel } = await import('../models/calendarModel.js'))
  ;({ buildServer } = await import('../app.js'))
  ;({ ensurePortfolioSample } = await import(
    '../services/demoSeedService.js'
  ))

  await connectToDatabase()
  app = buildServer()
  await app.ready()
})

afterEach(async () => {
  await CalendarModel.deleteMany({})
})

afterAll(async () => {
  await app.close()
  await disconnectFromDatabase()
  await memoryServer.stop()
})

describe('demo write guard routes', () => {
  it('forbids create calendar and layer delete in demo mode', async () => {
    const { calendar } = await ensurePortfolioSample({
      startDate: '2026-03-02T00:00:00.000Z',
    })

    const create = await app.inject({
      method: 'POST',
      url: '/api/calendars',
      payload: { name: 'Spam Calendar' },
    })
    expect(create.statusCode).toBe(403)
    expect(create.json().code).toBe('demo_create_calendar_forbidden')

    const del = await app.inject({
      method: 'DELETE',
      url: `/api/calendars/${calendar.id}/layers/plan`,
    })
    expect(del.statusCode).toBe(403)
    expect(del.json().code).toBe('demo_delete_layer_forbidden')
  })

  it('allows shift and exception edits', async () => {
    const { calendar } = await ensurePortfolioSample({
      startDate: '2026-03-02T00:00:00.000Z',
    })
    const planItem = calendar.scheduledItems.find(
      (item) => item.layerKey === 'plan'
    )
    expect(planItem).toBeTruthy()

    const shift = await app.inject({
      method: 'POST',
      url: `/api/calendars/${calendar.id}/shift`,
      payload: {
        scheduledItemId: planItem!.id,
        shiftByDays: 1,
      },
    })
    expect(shift.statusCode).toBe(200)

    const exceptions = await app.inject({
      method: 'PATCH',
      url: `/api/calendars/${calendar.id}/exceptions`,
      payload: {
        addEntries: [{ date: '2026-03-20', title: 'Visitor holiday' }],
      },
    })
    expect(exceptions.statusCode).toBe(200)
  })

  it('rate-limits demo reset after the window max', async () => {
    await ensurePortfolioSample({
      startDate: '2026-03-02T00:00:00.000Z',
    })

    const first = await app.inject({ method: 'POST', url: '/api/demo/reset' })
    expect(first.statusCode).toBe(200)

    const second = await app.inject({ method: 'POST', url: '/api/demo/reset' })
    expect(second.statusCode).toBe(200)

    const third = await app.inject({ method: 'POST', url: '/api/demo/reset' })
    expect(third.statusCode).toBe(429)
    expect(third.json().code).toBe('demo_reset_rate_limited')
    expect(third.headers['retry-after']).toBeTruthy()
  })

  it('exposes writeGuard summary on demo status', async () => {
    const status = await app.inject({ method: 'GET', url: '/api/demo/status' })
    expect(status.statusCode).toBe(200)
    const body = status.json()
    expect(body.writeGuard.enabled).toBe(true)
    expect(body.writeGuard.allowed).toContain('shift')
    expect(body.writeGuard.forbidden).toContain('deleteLayer')
  })
})
