import { CalendarModel } from '../models/calendarModel.js'
import { env } from '../config/env.js'
import {
  PORTFOLIO_SAMPLE_PRESET_KEY,
  buildPortfolioSamplePayload,
  type PortfolioSampleOptions,
} from '../demo/portfolioSample.js'
import type { CalendarDTO } from '../types/calendar.js'
import { createCalendar, getCalendarById } from './calendarService.js'

export type EnsurePortfolioSampleResult = {
  calendar: CalendarDTO
  created: boolean
}

export type ResetPortfolioSampleOptions = PortfolioSampleOptions & {
  /**
   * When true, delete every calendar before reseeding (public demo cleanup).
   * Defaults to env.DEMO_MODE.
   */
  wipeAll?: boolean
}

/**
 * Ensure the portfolio sample exists. Idempotent — skips create when preset is present.
 */
export async function ensurePortfolioSample(
  options: PortfolioSampleOptions = {}
): Promise<EnsurePortfolioSampleResult> {
  const existing = await CalendarModel.findOne({
    presetKey: PORTFOLIO_SAMPLE_PRESET_KEY,
  })
    .lean()
    .exec()

  if (existing) {
    const calendar = await getCalendarById(String(existing._id))
    if (calendar) {
      return { calendar, created: false }
    }
  }

  const calendar = await createCalendar(buildPortfolioSamplePayload(options))
  return { calendar, created: true }
}

/**
 * Reset to the curated portfolio sample.
 * In demo mode (or when wipeAll), clears all calendars so visitor spam disappears.
 */
export async function resetPortfolioSample(
  options: ResetPortfolioSampleOptions = {}
): Promise<CalendarDTO> {
  const wipeAll = options.wipeAll ?? env.DEMO_MODE

  if (wipeAll) {
    await CalendarModel.deleteMany({})
  } else {
    await CalendarModel.deleteMany({ presetKey: PORTFOLIO_SAMPLE_PRESET_KEY })
  }

  return createCalendar(buildPortfolioSamplePayload(options))
}
