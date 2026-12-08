import { cleanup, render, screen } from '@testing-library/vue'
import { afterEach, describe, expect, it } from 'vitest'

import CalendarDayCell from '../CalendarDayCell.vue'

afterEach(() => {
  cleanup()
})

const baseProps = {
  date: new Date('2026-03-04T00:00:00.000Z'),
  displayItems: [],
  selectedDayId: null,
  hoveredEventId: null,
  draggingSegmentId: null,
  isDragging: false,
  dragOverKey: null,
  todayIso: '2026-03-04',
  isSameMonth: true,
  visibleMonth: new Date('2026-03-01T00:00:00.000Z'),
  ghostStyle: 'connected' as const,
  cellGapPx: 8,
  cellPaddingPx: 0,
  getLayerColor: () => '#2563eb',
}

describe('CalendarDayCell', () => {
  it('shows the add-event + control when canAddEvent is true', () => {
    render(CalendarDayCell, {
      props: { ...baseProps, canAddEvent: true },
    })

    expect(screen.getByRole('button', { name: /add event/i })).toBeTruthy()
  })

  it('hides the add-event + control when canAddEvent is false (demo write guard)', () => {
    render(CalendarDayCell, {
      props: { ...baseProps, canAddEvent: false },
    })

    expect(screen.queryByRole('button', { name: /add event/i })).toBeNull()
  })
})
