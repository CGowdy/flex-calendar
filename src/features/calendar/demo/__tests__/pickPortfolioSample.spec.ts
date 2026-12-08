import { describe, expect, it } from 'vitest'

import { PORTFOLIO_SAMPLE_NAME, PORTFOLIO_SAMPLE_PRESET_KEY } from '../constants'
import { pickPortfolioSampleId } from '../pickPortfolioSample'

describe('pickPortfolioSampleId', () => {
  const calendars = [
    { id: 'a', name: 'Other', presetKey: 'custom' },
    { id: 'b', name: PORTFOLIO_SAMPLE_NAME, presetKey: PORTFOLIO_SAMPLE_PRESET_KEY },
    { id: 'c', name: 'Another', presetKey: 'x' },
  ]

  it('prefers an explicit status id when present', () => {
    expect(pickPortfolioSampleId(calendars, 'c')).toBe('c')
  })

  it('falls back to portfolio presetKey', () => {
    expect(pickPortfolioSampleId(calendars, 'missing')).toBe('b')
    expect(pickPortfolioSampleId(calendars, null)).toBe('b')
  })

  it('matches by name when preset is absent', () => {
    expect(
      pickPortfolioSampleId(
        [
          { id: '1', name: 'Other' },
          { id: '2', name: PORTFOLIO_SAMPLE_NAME },
        ],
        null
      )
    ).toBe('2')
  })

  it('returns first calendar, then null, as last resorts', () => {
    expect(pickPortfolioSampleId([{ id: 'only', name: 'Solo' }], null)).toBe('only')
    expect(pickPortfolioSampleId([], null)).toBeNull()
  })
})
