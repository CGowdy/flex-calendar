import { PORTFOLIO_SAMPLE_NAME, PORTFOLIO_SAMPLE_PRESET_KEY } from './constants'

export type PortfolioSampleCandidate = {
  id: string
  name: string
  presetKey?: string
}

/**
 * Prefer the seeded Portfolio Sample for the public demo entry path.
 * Order: explicit status id → presetKey → exact name → first calendar.
 */
export function pickPortfolioSampleId(
  calendars: PortfolioSampleCandidate[],
  preferredId?: string | null
): string | null {
  if (preferredId && calendars.some((calendar) => calendar.id === preferredId)) {
    return preferredId
  }

  const byPreset = calendars.find(
    (calendar) => calendar.presetKey === PORTFOLIO_SAMPLE_PRESET_KEY
  )
  if (byPreset) {
    return byPreset.id
  }

  const byName = calendars.find(
    (calendar) => calendar.name === PORTFOLIO_SAMPLE_NAME
  )
  if (byName) {
    return byName.id
  }

  return calendars[0]?.id ?? null
}
