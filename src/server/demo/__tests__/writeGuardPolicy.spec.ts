import { describe, expect, it } from 'vitest'

import { classifyDemoWrite } from '../writeGuardPolicy.js'

describe('classifyDemoWrite', () => {
  it('allows reads', () => {
    expect(classifyDemoWrite('GET', '/api/calendars')).toEqual({ action: 'allow' })
    expect(classifyDemoWrite('GET', '/api/calendars/abc')).toEqual({
      action: 'allow',
    })
    expect(classifyDemoWrite('GET', '/api/demo/status')).toEqual({
      action: 'allow',
    })
  })

  it('allows DnD shift with mutation rate-limit', () => {
    expect(classifyDemoWrite('POST', '/api/calendars/abc/shift')).toEqual({
      action: 'rateLimit',
      bucket: 'mutation',
      reason: expect.any(String),
    })
  })

  it('allows exception edits with mutation rate-limit', () => {
    expect(
      classifyDemoWrite('PATCH', '/api/calendars/abc/exceptions')
    ).toEqual({
      action: 'rateLimit',
      bucket: 'mutation',
      reason: expect.any(String),
    })
  })

  it('rate-limits demo reset', () => {
    expect(classifyDemoWrite('POST', '/api/demo/reset')).toEqual({
      action: 'rateLimit',
      bucket: 'reset',
      reason: expect.any(String),
    })
  })

  it('rate-limits layer create and layer delete (cap enforced by route)', () => {
    expect(classifyDemoWrite('POST', '/api/calendars/abc/layers')).toMatchObject({
      action: 'rateLimit',
      bucket: 'mutation',
    })
    expect(
      classifyDemoWrite('DELETE', '/api/calendars/abc/layers/plan')
    ).toMatchObject({ action: 'rateLimit', bucket: 'mutation' })
  })

  it('allows layer settings PATCH with mutation rate-limit', () => {
    expect(classifyDemoWrite('PATCH', '/api/calendars/abc')).toEqual({
      action: 'rateLimit',
      bucket: 'mutation',
      reason: expect.any(String),
    })
  })

  it('forbids create calendar, calendar delete, and wipe-style spam', () => {
    expect(classifyDemoWrite('POST', '/api/calendars').action).toBe('forbid')
    expect(
      classifyDemoWrite('DELETE', '/api/calendars/abc/layers').action
    ).toBe('forbid')
    expect(classifyDemoWrite('DELETE', '/api/calendars/abc').action).toBe(
      'forbid'
    )
    expect(
      classifyDemoWrite('POST', '/api/calendars/abc/events').action
    ).toBe('forbid')
    expect(
      classifyDemoWrite('POST', '/api/calendars/abc/split').action
    ).toBe('forbid')
    expect(
      classifyDemoWrite('POST', '/api/calendars/abc/unsplit').action
    ).toBe('forbid')
  })

  it('strips query strings and trailing slashes', () => {
    expect(
      classifyDemoWrite('POST', '/api/calendars/abc/shift?x=1').action
    ).toBe('rateLimit')
    expect(classifyDemoWrite('POST', '/api/calendars/').action).toBe('forbid')
  })
})
