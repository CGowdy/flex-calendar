import type { FastifyInstance, FastifyRequest } from 'fastify'

import { env } from '../config/env.js'
import { SlidingWindowRateLimit } from '../demo/slidingWindowRateLimit.js'
import {
  DEMO_WRITE_GUARD_SUMMARY,
  classifyDemoWrite,
} from '../demo/writeGuardPolicy.js'

export type DemoWriteGuardOptions = {
  /** Override env.DEMO_MODE (useful in tests). */
  enabled?: boolean
}

function clientKey(request: FastifyRequest): string {
  const forwarded = request.headers['x-forwarded-for']
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0]!.trim()
  }
  if (Array.isArray(forwarded) && forwarded[0]) {
    return forwarded[0].split(',')[0]!.trim()
  }
  return request.ip || 'unknown'
}

function requestPath(request: FastifyRequest): string {
  const raw = request.url || '/'
  try {
    return new URL(raw, 'http://localhost').pathname
  } catch {
    return raw.split('?')[0] || '/'
  }
}

/**
 * Register public demo write guards when DEMO_MODE is on.
 * Blocks wipe/create spam; rate-limits reset + allowed mutations.
 */
export function registerDemoWriteGuard(
  app: FastifyInstance,
  options: DemoWriteGuardOptions = {}
): void {
  const enabled = options.enabled ?? env.DEMO_MODE
  if (!enabled) {
    return
  }

  const resetLimiter = new SlidingWindowRateLimit(
    DEMO_WRITE_GUARD_SUMMARY.rateLimits.reset
  )
  const mutationLimiter = new SlidingWindowRateLimit(
    DEMO_WRITE_GUARD_SUMMARY.rateLimits.mutation
  )

  app.addHook('preHandler', async (request, reply) => {
    const path = requestPath(request)
    if (!path.startsWith('/api/')) {
      return
    }

    const decision = classifyDemoWrite(request.method, path)

    if (decision.action === 'allow') {
      return
    }

    if (decision.action === 'forbid') {
      return reply.code(403).send({
        message: decision.reason,
        code: decision.code,
        demoMode: true,
      })
    }

    const limiter =
      decision.bucket === 'reset' ? resetLimiter : mutationLimiter
    const result = limiter.check(`${decision.bucket}:${clientKey(request)}`)

    if (!result.allowed) {
      const retryAfterSec = Math.max(1, Math.ceil(result.retryAfterMs / 1000))
      reply.header('Retry-After', String(retryAfterSec))
      return reply.code(429).send({
        message: decision.reason,
        code:
          decision.bucket === 'reset'
            ? 'demo_reset_rate_limited'
            : 'demo_mutation_rate_limited',
        demoMode: true,
        retryAfterSec,
      })
    }
  })
}
