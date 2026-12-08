import type { CalendarBackend } from '../api/calendarBackend'
import { useScheduleAdjuster } from '../composables/useScheduleAdjuster'
import type { Calendar, CalendarLayer, ScheduledItem } from '../types/calendar'
import { isExceptionLayer } from '../utils/isExceptionLayer'
import { PORTFOLIO_SAMPLE_NAME, PORTFOLIO_SAMPLE_PRESET_KEY } from './constants'

export const LOCAL_DEMO_CALENDAR_ID = 'local-demo'
export const LOCAL_DEMO_MAX_LAYERS = 3
/** ~One month of Mon–Fri items. */
export const LOCAL_DEMO_ITEM_COUNT = 20

export const LOCAL_DEMO_LAYER_LIMIT_MESSAGE = `The demo is limited to ${LOCAL_DEMO_MAX_LAYERS} layers. Delete a layer to add another.`

export class LocalDemoUnsupportedError extends Error {
  constructor(action: string) {
    super(`${action} is not available in the demo sandbox.`)
    this.name = 'LocalDemoUnsupportedError'
  }
}

function addUtcDays(date: Date, days: number): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days)
  )
}

function mondayOfUtcWeek(from: Date): Date {
  const day = from.getUTCDay()
  return addUtcDays(from, day === 0 ? -6 : 1 - day)
}

function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** Monday-of-this-week start, Mon–Fri linked plan, three exceptions the chain skips. */
export function buildLocalDemoCalendar(today: Date = new Date()): Calendar {
  const start = mondayOfUtcWeek(today)
  const exceptions = [
    { offset: 4, title: 'Team Holiday' }, // Fri week 1
    { offset: 9, title: 'Office Closed' }, // Wed week 2
    { offset: 14, title: 'Blackout Day' }, // Mon week 3
  ].map(({ offset, title }) => ({ date: addUtcDays(start, offset), title }))
  const blocked = new Set(exceptions.map((entry) => dateKey(entry.date)))

  const planItems: ScheduledItem[] = []
  let cursor = start
  while (planItems.length < LOCAL_DEMO_ITEM_COUNT) {
    const weekday = cursor.getUTCDay()
    if (weekday !== 0 && weekday !== 6 && !blocked.has(dateKey(cursor))) {
      const n = planItems.length + 1
      planItems.push({
        id: `plan-${n}`,
        date: cursor.toISOString(),
        layerKey: 'plan',
        sequenceIndex: n,
        title: `Day ${n}`,
        description: '',
        notes: '',
        durationDays: 1,
        metadata: {},
      })
    }
    cursor = addUtcDays(cursor, 1)
  }

  const exceptionItems: ScheduledItem[] = exceptions.map((entry, index) => ({
    id: `exception-${index + 1}`,
    date: entry.date.toISOString(),
    layerKey: 'exceptions',
    sequenceIndex: index + 1,
    title: entry.title,
    description: '',
    notes: '',
    durationDays: 1,
    metadata: {},
  }))

  return {
    id: LOCAL_DEMO_CALENDAR_ID,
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
        description: 'Linked chain used for the demo walkthrough.',
        chainBehavior: 'linked',
        kind: 'standard',
        respectsGlobalExceptions: true,
      },
      {
        key: 'exceptions',
        name: 'Exceptions',
        color: '#ca8a04',
        description: 'Holidays and blackout days the chain skips.',
        chainBehavior: 'independent',
        kind: 'exception',
        respectsGlobalExceptions: false,
      },
    ],
    scheduledItems: [...planItems, ...exceptionItems],
  }
}

/**
 * Browser-memory calendar backend for the public demo. Each call to this factory is an
 * isolated sandbox; nothing is sent to the server. Reload or Reset starts fresh.
 */
export function createLocalDemoBackend(
  seed: () => Calendar = () => buildLocalDemoCalendar()
): CalendarBackend {
  const adjuster = useScheduleAdjuster()
  let calendar = seed()

  const snapshot = (): Calendar => JSON.parse(JSON.stringify(calendar)) as Calendar

  function requireCalendar(calendarId: string): void {
    if (calendarId !== calendar.id) {
      throw new Error('Calendar not found')
    }
  }

  return {
    async fetchCalendars() {
      return [snapshot()]
    },

    async fetchCalendarById(calendarId) {
      requireCalendar(calendarId)
      return snapshot()
    },

    async shiftScheduledItems(calendarId, payload) {
      requireCalendar(calendarId)
      calendar = adjuster.shiftScheduledItemsLocally(calendar, payload)
      return snapshot()
    },

    async updateCalendarMeta(calendarId, payload) {
      requireCalendar(calendarId)
      const patches = new Map((payload.layers ?? []).map((patch) => [patch.key, patch]))
      calendar = {
        ...calendar,
        includeWeekends: payload.includeWeekends ?? calendar.includeWeekends,
        includeExceptions: payload.includeExceptions ?? calendar.includeExceptions,
        layers: calendar.layers.map((layer) => {
          const patch = patches.get(layer.key)
          if (!patch) return layer
          return {
            ...layer,
            name: patch.name ?? layer.name,
            color: patch.color ?? layer.color,
            description: patch.description ?? layer.description,
            // WHY: exception layers stay independent blockers (matches server).
            chainBehavior: isExceptionLayer(layer)
              ? 'independent'
              : (patch.chainBehavior ?? layer.chainBehavior),
          }
        }),
      }
      return snapshot()
    },

    async createLayer(calendarId, payload) {
      requireCalendar(calendarId)
      if (calendar.layers.some((layer) => layer.key === payload.key)) {
        throw new Error(`Layer ${payload.key} already exists`)
      }
      if (calendar.layers.length >= LOCAL_DEMO_MAX_LAYERS) {
        throw new Error(LOCAL_DEMO_LAYER_LIMIT_MESSAGE)
      }
      const kind = isExceptionLayer({ key: payload.key, kind: payload.kind })
        ? 'exception'
        : (payload.kind ?? 'standard')
      const layer: CalendarLayer = {
        key: payload.key,
        name: payload.name,
        color: payload.color ?? '',
        description: payload.description ?? '',
        chainBehavior: kind === 'exception' ? 'independent' : (payload.chainBehavior ?? 'linked'),
        kind,
        respectsGlobalExceptions: kind !== 'exception',
      }
      calendar = { ...calendar, layers: [...calendar.layers, layer] }
      return snapshot()
    },

    async deleteLayer(calendarId, layerKey) {
      requireCalendar(calendarId)
      if (!calendar.layers.some((layer) => layer.key === layerKey)) {
        throw new Error('Layer not found')
      }
      calendar = {
        ...calendar,
        layers: calendar.layers.filter((layer) => layer.key !== layerKey),
        scheduledItems: calendar.scheduledItems.filter((item) => item.layerKey !== layerKey),
      }
      return snapshot()
    },

    async createCalendar() {
      throw new LocalDemoUnsupportedError('Creating calendars')
    },
    async updateExceptions() {
      throw new LocalDemoUnsupportedError('Bulk exception edits')
    },
    async splitScheduledItem() {
      throw new LocalDemoUnsupportedError('Splitting events')
    },
    async unsplitScheduledItem() {
      throw new LocalDemoUnsupportedError('Merging split events')
    },
    async createScheduledItem() {
      throw new LocalDemoUnsupportedError('Adding events')
    },
  }
}
