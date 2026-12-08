import { describe, expect, it } from 'vitest'

import { SlidingWindowRateLimit } from '../slidingWindowRateLimit.js'

describe('SlidingWindowRateLimit', () => {
  it('allows up to max hits inside the window', () => {
    const limiter = new SlidingWindowRateLimit({ max: 2, windowMs: 1000 })
    const t0 = 1_000_000

    expect(limiter.check('a', t0).allowed).toBe(true)
    expect(limiter.check('a', t0 + 10).allowed).toBe(true)
    expect(limiter.check('a', t0 + 20).allowed).toBe(false)
  })

  it('frees capacity after the window slides', () => {
    const limiter = new SlidingWindowRateLimit({ max: 1, windowMs: 100 })
    const t0 = 1_000_000

    expect(limiter.check('a', t0).allowed).toBe(true)
    expect(limiter.check('a', t0 + 50).allowed).toBe(false)
    expect(limiter.check('a', t0 + 101).allowed).toBe(true)
  })

  it('isolates keys', () => {
    const limiter = new SlidingWindowRateLimit({ max: 1, windowMs: 1000 })
    const t0 = 1_000_000

    expect(limiter.check('a', t0).allowed).toBe(true)
    expect(limiter.check('b', t0).allowed).toBe(true)
    expect(limiter.check('a', t0 + 1).allowed).toBe(false)
  })
})
