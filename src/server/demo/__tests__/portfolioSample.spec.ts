import { describe, expect, it } from 'vitest'

import {
  PORTFOLIO_SAMPLE_ITEM_COUNT,
  PORTFOLIO_SAMPLE_NAME,
  PORTFOLIO_SAMPLE_PRESET_KEY,
  buildPortfolioSamplePayload,
  mondayOfUtcWeek,
} from '../portfolioSample.js'

describe('portfolioSample', () => {
  it('builds a Mon–Fri portfolio payload with ~30 items and 3 exceptions', () => {
    const payload = buildPortfolioSamplePayload({
      startDate: '2026-03-02T00:00:00.000Z', // Monday
    })

    expect(payload.name).toBe(PORTFOLIO_SAMPLE_NAME)
    expect(payload.presetKey).toBe(PORTFOLIO_SAMPLE_PRESET_KEY)
    expect(payload.includeWeekends).toBe(false)
    expect(payload.includeExceptions).toBe(true)
    expect(payload.layers).toHaveLength(2)

    const plan = payload.layers?.find((layer) => layer.key === 'plan')
    expect(plan?.chainBehavior).toBe('linked')
    expect(plan?.templateConfig?.itemCount).toBe(PORTFOLIO_SAMPLE_ITEM_COUNT)
    expect(PORTFOLIO_SAMPLE_ITEM_COUNT).toBeLessThan(170)

    const exceptions = payload.layers?.find((layer) => layer.key === 'exceptions')
    expect(exceptions?.kind).toBe('exception')
    expect(exceptions?.chainBehavior).toBe('independent')

    expect(payload.initialExceptions).toHaveLength(3)
    expect(payload.initialExceptions?.map((entry) => entry.date)).toEqual([
      '2026-03-06',
      '2026-03-11',
      '2026-03-16',
    ])
  })

  it('resolves Monday of the current UTC week', () => {
    // Wednesday
    const monday = mondayOfUtcWeek(new Date('2026-03-04T15:00:00.000Z'))
    expect(monday.toISOString().slice(0, 10)).toBe('2026-03-02')

    // Sunday belongs to the prior Monday-started week
    const fromSunday = mondayOfUtcWeek(new Date('2026-03-08T12:00:00.000Z'))
    expect(fromSunday.toISOString().slice(0, 10)).toBe('2026-03-02')
  })
})
