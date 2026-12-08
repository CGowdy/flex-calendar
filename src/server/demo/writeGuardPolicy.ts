/**
 * Public demo write policy (DEMO_MODE).
 *
 * Allow: DnD (shift), exception edits, layer create (capped) + layer delete,
 * layer settings (color/chain via PATCH calendar), demo reset.
 * Forbid: calendar create/delete, other wipe-style deletes, event/split clutter.
 * Rate-limit: reset (and a generous ceiling on allowed mutations).
 */

/** Max layers per calendar in DEMO_MODE; enforced atomically by the layer-create route. */
export const DEMO_MAX_LAYERS = 3

export type DemoWriteDecision =
  | { action: 'allow' }
  | { action: 'forbid'; reason: string; code: string }
  | { action: 'rateLimit'; bucket: 'reset' | 'mutation'; reason: string }

export const DEMO_WRITE_GUARD_SUMMARY = {
  allowed: [
    'shift',
    'exceptions',
    'createLayer',
    'deleteLayer',
    'updateLayerSettings',
    'reset',
  ] as const,
  forbidden: [
    'createCalendar',
    'deleteCalendar',
    'addEvent',
    'split',
    'unsplit',
  ] as const,
  maxLayers: DEMO_MAX_LAYERS,
  rateLimits: {
    reset: { max: 2, windowMs: 60_000 },
    mutation: { max: 120, windowMs: 60_000 },
  },
} as const

const FORBIDDEN_MESSAGE =
  'This write is disabled in demo mode. Drag-and-drop, exception edits, layer add/delete, layer settings, and POST /api/demo/reset are allowed.'

/**
 * Classify a mutating API request under demo write rules.
 * Read-only methods are always allowed.
 */
export function classifyDemoWrite(
  method: string,
  urlPath: string
): DemoWriteDecision {
  const normalizedMethod = method.toUpperCase()
  if (normalizedMethod === 'GET' || normalizedMethod === 'HEAD' || normalizedMethod === 'OPTIONS') {
    return { action: 'allow' }
  }

  const path = stripQuery(urlPath)

  // Demo control plane
  if (path === '/api/demo/reset' && normalizedMethod === 'POST') {
    return {
      action: 'rateLimit',
      bucket: 'reset',
      reason: 'Demo reset is rate-limited to prevent wipe spam.',
    }
  }
  if (path === '/api/demo/status') {
    return { action: 'allow' }
  }

  // Calendar API
  if (!path.startsWith('/api/calendars')) {
    return { action: 'allow' }
  }

  // POST /api/calendars — create calendar spam
  if (path === '/api/calendars' && normalizedMethod === 'POST') {
    return {
      action: 'forbid',
      code: 'demo_create_calendar_forbidden',
      reason:
        'Creating calendars is disabled in demo mode. Use POST /api/demo/reset to restore the sample.',
    }
  }

  // DELETE /api/calendars/:id/layers/:layerKey — allowed; reset restores the sample
  if (
    normalizedMethod === 'DELETE' &&
    /^\/api\/calendars\/[^/]+\/layers\/[^/]+$/.test(path)
  ) {
    return {
      action: 'rateLimit',
      bucket: 'mutation',
      reason: 'Demo mutations are rate-limited to reduce spam.',
    }
  }

  // POST /api/calendars/:id/layers — allowed; the route enforces DEMO_MAX_LAYERS
  if (
    normalizedMethod === 'POST' &&
    /^\/api\/calendars\/[^/]+\/layers$/.test(path)
  ) {
    return {
      action: 'rateLimit',
      bucket: 'mutation',
      reason: 'Demo mutations are rate-limited to reduce spam.',
    }
  }

  // Any other DELETE under calendars (future wipe endpoints)
  if (normalizedMethod === 'DELETE' && path.startsWith('/api/calendars')) {
    return {
      action: 'forbid',
      code: 'demo_delete_forbidden',
      reason: FORBIDDEN_MESSAGE,
    }
  }

  // POST /api/calendars/:id/events — event spam
  if (
    normalizedMethod === 'POST' &&
    /^\/api\/calendars\/[^/]+\/events$/.test(path)
  ) {
    return {
      action: 'forbid',
      code: 'demo_add_event_forbidden',
      reason: FORBIDDEN_MESSAGE,
    }
  }

  // POST split / unsplit
  if (
    normalizedMethod === 'POST' &&
    /^\/api\/calendars\/[^/]+\/(split|unsplit)$/.test(path)
  ) {
    return {
      action: 'forbid',
      code: 'demo_split_forbidden',
      reason: FORBIDDEN_MESSAGE,
    }
  }

  // PATCH /api/calendars/:id — layer color/chain settings (not wipe risk)
  if (
    normalizedMethod === 'PATCH' &&
    /^\/api\/calendars\/[^/]+$/.test(path)
  ) {
    return {
      action: 'rateLimit',
      bucket: 'mutation',
      reason: 'Demo mutations are rate-limited to reduce spam.',
    }
  }

  // Allowed demo mutations: shift (DnD) + exceptions
  if (
    normalizedMethod === 'POST' &&
    /^\/api\/calendars\/[^/]+\/shift$/.test(path)
  ) {
    return {
      action: 'rateLimit',
      bucket: 'mutation',
      reason: 'Demo mutations are rate-limited to reduce spam.',
    }
  }

  if (
    normalizedMethod === 'PATCH' &&
    /^\/api\/calendars\/[^/]+\/exceptions$/.test(path)
  ) {
    return {
      action: 'rateLimit',
      bucket: 'mutation',
      reason: 'Demo mutations are rate-limited to reduce spam.',
    }
  }

  // Unknown mutating calendar routes — fail closed in demo mode
  if (path.startsWith('/api/calendars')) {
    return {
      action: 'forbid',
      code: 'demo_write_forbidden',
      reason: FORBIDDEN_MESSAGE,
    }
  }

  return { action: 'allow' }
}

function stripQuery(urlPath: string): string {
  const withoutQuery = urlPath.split('?')[0] ?? urlPath
  // Normalize trailing slash except root
  if (withoutQuery.length > 1 && withoutQuery.endsWith('/')) {
    return withoutQuery.slice(0, -1)
  }
  return withoutQuery
}
