import { describe, expect, it } from 'vitest'

import {
  LOCAL_DEMO_CALENDAR_ID,
  LOCAL_DEMO_ITEM_COUNT,
  buildLocalDemoCalendar,
  createLocalDemoBackend,
} from '../localDemoBackend'

// Wednesday → sample starts Monday 2026-03-02.
const TODAY = new Date('2026-03-04T15:00:00.000Z')
const seed = () => buildLocalDemoCalendar(TODAY)
const dayKey = (iso: string) => iso.slice(0, 10)

describe('buildLocalDemoCalendar', () => {
  it('builds ~one month of Mon–Fri plan items that skip three exceptions', () => {
    const calendar = seed()
    const plan = calendar.scheduledItems.filter((item) => item.layerKey === 'plan')
    const exceptions = calendar.scheduledItems.filter((item) => item.layerKey === 'exceptions')

    expect(calendar.layers.map((layer) => layer.key)).toEqual(['plan', 'exceptions'])
    expect(plan).toHaveLength(LOCAL_DEMO_ITEM_COUNT)
    expect(exceptions.map((item) => dayKey(item.date))).toEqual([
      '2026-03-06',
      '2026-03-11',
      '2026-03-16',
    ])

    const blocked = new Set(exceptions.map((item) => dayKey(item.date)))
    for (const item of plan) {
      const weekday = new Date(item.date).getUTCDay()
      expect(weekday).not.toBe(0)
      expect(weekday).not.toBe(6)
      expect(blocked.has(dayKey(item.date))).toBe(false)
    }
    expect(dayKey(plan[0]!.date)).toBe('2026-03-02')
    expect(dayKey(plan.at(-1)!.date)).toBe('2026-04-01')
  })
})

describe('createLocalDemoBackend', () => {
  it('displaces and chain-reflows plan items when an exception is dragged onto them', async () => {
    const backend = createLocalDemoBackend(seed)

    // Team Holiday Fri 3/6 → Thu 3/5 (Day 4)
    const updated = await backend.shiftScheduledItems(LOCAL_DEMO_CALENDAR_ID, {
      scheduledItemId: 'exception-1',
      shiftByDays: -1,
      layerKeys: ['exceptions'],
    })

    const day = (id: string) =>
      dayKey(updated.scheduledItems.find((item) => item.id === id)!.date)
    expect(day('exception-1')).toBe('2026-03-05')
    expect(day('plan-3')).toBe('2026-03-04')
    // Day 4 bumped to the freed Friday; Day 5 keeps its 1-day gap onto Monday.
    expect(day('plan-4')).toBe('2026-03-06')
    expect(day('plan-5')).toBe('2026-03-09')
    expect(day('exception-2')).toBe('2026-03-11')
  })

  it('caps layers at 3 and frees a slot on delete', async () => {
    const backend = createLocalDemoBackend(seed)

    const withThird = await backend.createLayer(LOCAL_DEMO_CALENDAR_ID, {
      key: 'reading',
      name: 'Reading',
    })
    expect(withThird.layers).toHaveLength(3)

    await expect(
      backend.createLayer(LOCAL_DEMO_CALENDAR_ID, { key: 'music', name: 'Music' })
    ).rejects.toThrow(/limited to 3 layers/i)

    const afterDelete = await backend.deleteLayer(LOCAL_DEMO_CALENDAR_ID, 'reading')
    expect(afterDelete.layers).toHaveLength(2)
    await expect(
      backend.createLayer(LOCAL_DEMO_CALENDAR_ID, { key: 'music', name: 'Music' })
    ).resolves.toMatchObject({ layers: expect.arrayContaining([expect.objectContaining({ key: 'music' })]) })
  })

  it('keeps each sandbox isolated and returns copies', async () => {
    const first = createLocalDemoBackend(seed)
    const second = createLocalDemoBackend(seed)

    await first.deleteLayer(LOCAL_DEMO_CALENDAR_ID, 'plan')
    const fetched = await first.fetchCalendarById(LOCAL_DEMO_CALENDAR_ID)
    fetched.layers.push({ ...fetched.layers[0]!, key: 'mutated' })

    expect((await first.fetchCalendarById(LOCAL_DEMO_CALENDAR_ID)).layers).toHaveLength(1)
    expect((await second.fetchCalendarById(LOCAL_DEMO_CALENDAR_ID)).layers).toHaveLength(2)
  })

  it('keeps exception layers independent when settings are patched', async () => {
    const backend = createLocalDemoBackend(seed)
    const updated = await backend.updateCalendarMeta(LOCAL_DEMO_CALENDAR_ID, {
      layers: [{ key: 'exceptions', chainBehavior: 'linked', color: '#ff0000' }],
    })
    const exceptions = updated.layers.find((layer) => layer.key === 'exceptions')!
    expect(exceptions.chainBehavior).toBe('independent')
    expect(exceptions.color).toBe('#ff0000')
  })

  it('refuses writes the sandbox does not model', async () => {
    const backend = createLocalDemoBackend(seed)
    await expect(
      backend.createScheduledItem(LOCAL_DEMO_CALENDAR_ID, {
        layerKey: 'plan',
        date: '2026-03-02',
        title: 'Nope',
      })
    ).rejects.toThrow(/not available in the demo sandbox/i)
  })
})
