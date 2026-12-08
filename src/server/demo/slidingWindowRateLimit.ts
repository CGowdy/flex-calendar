/**
 * Tiny in-memory sliding-window rate limiter for demo hosts.
 * Not distributed — good enough for a single public API instance.
 */

export type SlidingWindowOptions = {
  max: number
  windowMs: number
}

export type RateLimitResult = {
  allowed: boolean
  remaining: number
  retryAfterMs: number
}

export class SlidingWindowRateLimit {
  private readonly hits = new Map<string, number[]>()

  constructor(private readonly options: SlidingWindowOptions) {}

  check(key: string, now = Date.now()): RateLimitResult {
    const windowStart = now - this.options.windowMs
    const prior = this.hits.get(key) ?? []
    const recent = prior.filter((ts) => ts > windowStart)

    if (recent.length >= this.options.max) {
      const oldest = recent[0] ?? now
      const retryAfterMs = Math.max(0, oldest + this.options.windowMs - now)
      this.hits.set(key, recent)
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs,
      }
    }

    recent.push(now)
    this.hits.set(key, recent)
    return {
      allowed: true,
      remaining: Math.max(0, this.options.max - recent.length),
      retryAfterMs: 0,
    }
  }

  /** Test helper / idle cleanup */
  clear(): void {
    this.hits.clear()
  }

  size(): number {
    return this.hits.size
  }
}
