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
  it('forbids create calendar and calendar delete in demo mode', async () => {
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
      url: `/api/calendars/${calendar.id}`,
    })
    expect(del.statusCode).toBe(403)
    expect(del.json().code).toBe('demo_delete_forbidden')
  })

  it('allows layer create up to 3 layers, then 403s until one is deleted', async () => {
    const { calendar } = await ensurePortfolioSample({
      startDate: '2026-03-02T00:00:00.000Z',
    })
    expect(calendar.layers).toHaveLength(2)

    const third = await app.inject({
      method: 'POST',
      url: `/api/calendars/${calendar.id}/layers`,
      payload: { key: 'reading', name: 'Reading', chainBehavior: 'linked' },
    })
    expect(third.statusCode).toBe(201)
    expect(third.json().layers).toHaveLength(3)

    const fourth = await app.inject({
      method: 'POST',
      url: `/api/calendars/${calendar.id}/layers`,
      payload: { key: 'music', name: 'Music' },
    })
    expect(fourth.statusCode).toBe(403)
    expect(fourth.json()).toMatchObject({
      code: 'demo_layer_limit_reached',
      maxLayers: 3,
    })

    const del = await app.inject({
      method: 'DELETE',
      url: `/api/calendars/${calendar.id}/layers/reading`,
    })
    expect(del.statusCode).toBe(200)
    expect(del.json().layers).toHaveLength(2)

    const retry = await app.inject({
      method: 'POST',
      url: `/api/calendars/${calendar.id}/layers`,
      payload: { key: 'music', name: 'Music' },
    })
    expect(retry.statusCode).toBe(201)
  })

  it('holds the 3-layer cap under concurrent creates', async () => {
    const { calendar } = await ensurePortfolioSample({
      startDate: '2026-03-02T00:00:00.000Z',
    })
    const responses = await Promise.all(
      ['a', 'b', 'c', 'd'].map((key) =>
        app.inject({
          method: 'POST',
          url: `/api/calendars/${calendar.id}/layers`,
          payload: { key, name: key.toUpperCase() },
        })
      )
    )
    expect(responses.filter((r) => r.statusCode === 201)).toHaveLength(1)
    const stored = await CalendarModel.findById(calendar.id).lean().exec()
    expect(stored?.layers).toHaveLength(3)
  })

  it('rejects a duplicate layer key (even whitespace-padded) with 409', async () => {
    const { calendar } = await ensurePortfolioSample({
      startDate: '2026-03-02T00:00:00.000Z',
    })
    for (const key of ['plan', ' plan ']) {
      const dup = await app.inject({
        method: 'POST',
        url: `/api/calendars/${calendar.id}/layers`,
        payload: { key, name: 'Plan again' },
      })
      expect(dup.statusCode).toBe(409)
    }
  })

  it('blocks exception edits that would implicitly create a layer', async () => {
    const { calendar } = await ensurePortfolioSample({
      startDate: '2026-03-02T00:00:00.000Z',
    })
    for (const layerKey of ['brand-new', 'plan']) {
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/calendars/${calendar.id}/exceptions`,
        payload: { layerKey, addEntries: [{ date: '2026-03-20' }] },
      })
      expect(res.statusCode).toBe(403)
      expect(res.json().code).toBe('demo_exception_layer_required')
    }
    const stored = await CalendarModel.findById(calendar.id).lean().exec()
    expect(stored?.layers.map((layer) => layer.key)).toEqual(['plan', 'exceptions'])
    expect(stored?.layers.find((layer) => layer.key === 'plan')?.kind).toBe('standard')
  })

  it('allows shift, exception edits, and layer settings updates', async () => {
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

    const layerSettings = await app.inject({
      method: 'PATCH',
      url: `/api/calendars/${calendar.id}`,
      payload: {
        layers: [{ key: 'plan', color: '#ef4444', chainBehavior: 'independent' }],
      },
    })
    expect(layerSettings.statusCode).toBe(200)
    const planLayer = layerSettings
      .json()
      .layers.find((layer: { key: string }) => layer.key === 'plan')
    expect(planLayer).toMatchObject({
      color: '#ef4444',
      chainBehavior: 'independent',
    })
  })

  it('rejects creating a new layer via calendar PATCH in demo mode', async () => {
    const { calendar } = await ensurePortfolioSample({
      startDate: '2026-03-02T00:00:00.000Z',
    })
    expect(calendar.layers).toHaveLength(2)

    const viaPatch = await app.inject({
      method: 'PATCH',
      url: `/api/calendars/${calendar.id}`,
      payload: {
        layers: [{ key: 'music', name: 'Music', color: '#22c55e' }],
      },
    })
    expect(viaPatch.statusCode).toBe(403)
    expect(viaPatch.json().code).toBe('demo_layer_create_via_patch_forbidden')

    const stored = await CalendarModel.findById(calendar.id).lean().exec()
    expect(stored?.layers).toHaveLength(2)
    expect(stored?.layers.map((layer) => layer.key)).toEqual([
      'plan',
      'exceptions',
    ])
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
    expect(body.writeGuard.allowed).toContain('createLayer')
    expect(body.writeGuard.allowed).toContain('deleteLayer')
    expect(body.writeGuard.allowed).toContain('updateLayerSettings')
    expect(body.writeGuard.forbidden).toContain('createCalendar')
    expect(body.writeGuard.forbidden).not.toContain('updateCalendar')
    expect(body.writeGuard.maxLayers).toBe(3)
  })
})
