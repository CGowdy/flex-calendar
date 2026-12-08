import { describe, expect, it } from 'vitest'
import type { Calendar } from '../../types/calendar'
import { chainHeadIdsByLayer, isChainHeadItem } from '../chainHead'

const calendar: Calendar = {
  id: 'cal-heads',
  name: 'Heads',
  startDate: '2026-03-02T00:00:00.000Z',
  includeWeekends: false,
  includeExceptions: true,
  layers: [
    {
      key: 'plan',
      name: 'Plan',
      color: '#2563eb',
      description: '',
      chainBehavior: 'linked',
      kind: 'standard',
    },
    {
      key: 'notes',
      name: 'Notes',
      color: '#64748b',
      description: '',
      chainBehavior: 'independent',
      kind: 'standard',
    },
    {
      key: 'exceptions',
      name: 'Exceptions',
      color: '#ca8a04',
      description: '',
      chainBehavior: 'independent',
      kind: 'exception',
    },
  ],
  scheduledItems: [
    {
      id: 'p1',
      date: '2026-03-02T00:00:00.000Z',
      layerKey: 'plan',
      sequenceIndex: 1,
      title: 'Day 1',
    },
    {
      id: 'p2',
      date: '2026-03-03T00:00:00.000Z',
      layerKey: 'plan',
      sequenceIndex: 2,
      title: 'Day 2',
    },
    {
      id: 'n1',
      date: '2026-03-02T00:00:00.000Z',
      layerKey: 'notes',
      sequenceIndex: 1,
      title: 'Note',
    },
    {
      id: 'ex1',
      date: '2026-03-04T00:00:00.000Z',
      layerKey: 'exceptions',
      sequenceIndex: 1,
      title: 'Holiday',
    },
  ],
}

describe('chain head detection', () => {
  it('marks only the lowest-sequence item on linked layers as head', () => {
    expect(isChainHeadItem(calendar.scheduledItems[0]!, calendar)).toBe(true)
    expect(isChainHeadItem(calendar.scheduledItems[1]!, calendar)).toBe(false)
    expect(isChainHeadItem(calendar.scheduledItems[2]!, calendar)).toBe(false)
    expect(isChainHeadItem(calendar.scheduledItems[3]!, calendar)).toBe(false)
  })

  it('collects head ids for linked layers only', () => {
    expect([...chainHeadIdsByLayer(calendar)]).toEqual(['p1'])
  })
})
