import type { CreateCalendarInput } from '../schemas/calendarSchemas.js'

/** Stable preset key used to find / reset the portfolio demo calendar. */
export const PORTFOLIO_SAMPLE_PRESET_KEY = 'portfolio-demo'

export const PORTFOLIO_SAMPLE_NAME = 'Portfolio Sample'

/** Standard-layer item count for a light public demo (~6 Mon–Fri weeks). */
export const PORTFOLIO_SAMPLE_ITEM_COUNT = 30

export type PortfolioSampleOptions = {
  /** Override start date (ISO). Defaults to Monday of the current UTC week. */
  startDate?: string
}

/** Monday (UTC) of the week containing `from`, suitable as a Mon–Fri schedule start. */
export function mondayOfUtcWeek(from: Date = new Date()): Date {
  const day = from.getUTCDay() // 0 = Sun … 6 = Sat
  const offset = day === 0 ? -6 : 1 - day
  return new Date(
    Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate() + offset)
  )
}

function toDateOnlyIso(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function addUtcDays(date: Date, days: number): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days)
  )
}

/**
 * Curated portfolio demo calendar:
 * - ~30 Mon–Fri linked items (chain on)
 * - 3 visible exceptions that reflow skips
 * - no heavy 170-day / Abeka-style clone
 */
export function buildPortfolioSamplePayload(
  options: PortfolioSampleOptions = {}
): CreateCalendarInput {
  const start =
    options.startDate != null
      ? new Date(options.startDate)
      : mondayOfUtcWeek()

  if (Number.isNaN(start.getTime())) {
    throw new Error('Invalid portfolio sample startDate')
  }

  // Place exceptions mid-sequence so a short drag clearly skips blocked days.
  const exceptionDates = [
    { offset: 4, title: 'Team Holiday' }, // Fri week 1
    { offset: 9, title: 'Office Closed' }, // Wed week 2
    { offset: 14, title: 'Blackout Day' }, // Mon week 3
  ]

  return {
    name: PORTFOLIO_SAMPLE_NAME,
    presetKey: PORTFOLIO_SAMPLE_PRESET_KEY,
    startDate: start.toISOString(),
    includeWeekends: false,
    includeExceptions: true,
    layers: [
      {
        key: 'plan',
        name: 'Work Plan',
        color: '#2563eb',
        description: 'Linked chain used for the portfolio demo walkthrough.',
        chainBehavior: 'linked',
        kind: 'standard',
        respectsGlobalExceptions: true,
        templateConfig: {
          mode: 'generated',
          itemCount: PORTFOLIO_SAMPLE_ITEM_COUNT,
          titlePattern: 'Day {n}',
        },
      },
      {
        key: 'exceptions',
        name: 'Exceptions',
        color: '#ca8a04',
        description: 'Holidays and blackout days the chain skips.',
        chainBehavior: 'independent',
        kind: 'exception',
        respectsGlobalExceptions: false,
        templateConfig: { mode: 'manual' },
      },
    ],
    initialExceptions: exceptionDates.map(({ offset, title }) => ({
      date: toDateOnlyIso(addUtcDays(start, offset)),
      title,
    })),
  }
}
