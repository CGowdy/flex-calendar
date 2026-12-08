import type {
  Calendar,
  CalendarSummary,
  CreateCalendarRequest,
  CreateLayerRequest,
  CreateScheduledItemRequest,
  ShiftScheduledItemsRequest,
  SplitScheduledItemRequest,
  UnsplitScheduledItemRequest,
  UpdateCalendarRequest,
  UpdateExceptionsRequest,
} from '../types/calendar'

/**
 * Everything the calendar store reads/writes. The app uses the HTTP API; the public
 * `/demo` route swaps in a browser-memory sandbox so each visitor is isolated.
 */
export interface CalendarBackend {
  fetchCalendars(): Promise<CalendarSummary[]>
  fetchCalendarById(calendarId: string): Promise<Calendar>
  createCalendar(payload: CreateCalendarRequest): Promise<Calendar>
  shiftScheduledItems(calendarId: string, payload: ShiftScheduledItemsRequest): Promise<Calendar>
  updateCalendarMeta(calendarId: string, payload: UpdateCalendarRequest): Promise<Calendar>
  createLayer(calendarId: string, payload: CreateLayerRequest): Promise<Calendar>
  deleteLayer(calendarId: string, layerKey: string): Promise<Calendar>
  updateExceptions(calendarId: string, payload: UpdateExceptionsRequest): Promise<Calendar>
  splitScheduledItem(calendarId: string, payload: SplitScheduledItemRequest): Promise<Calendar>
  unsplitScheduledItem(calendarId: string, payload: UnsplitScheduledItemRequest): Promise<Calendar>
  createScheduledItem(calendarId: string, payload: CreateScheduledItemRequest): Promise<Calendar>
}
