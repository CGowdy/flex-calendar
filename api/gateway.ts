import type { IncomingMessage, ServerResponse } from 'node:http'
import { URL } from 'node:url'

import { buildServer } from '../src/server/app.js'
import { connectToDatabase } from '../src/server/config/database.js'
import { env } from '../src/server/config/env.js'
import { ensurePortfolioSample } from '../src/server/services/demoSeedService.js'

/**
 * Single Vercel Node entry for Fastify.
 * Vite on Vercel does not reliably route multi-segment `/api/*/*` to catch-alls,
 * so vercel.json rewrites `/api/<path>` → `/api/gateway?__p=<path>` and we restore
 * `req.url` to `/api/<path>` before handing off to Fastify.
 */
const app = buildServer()

let ready: Promise<void> | null = null

async function ensureReady(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await connectToDatabase()
      if (env.DEMO_MODE || env.DEMO_SEED_ON_BOOT) {
        const { calendar, created } = await ensurePortfolioSample()
        console.info(
          `[demo-seed] ${created ? 'Created' : 'Found'} portfolio sample`,
          { id: calendar.id, name: calendar.name, presetKey: calendar.presetKey },
        )
      }
      await app.ready()
    })()
  }
  await ready
}

function restoreApiUrl(req: IncomingMessage): void {
  const raw = req.url || '/'
  const parsed = new URL(raw, 'http://localhost')
  const forwarded = parsed.searchParams.get('__p')
  if (forwarded == null || forwarded === '') {
    return
  }

  parsed.searchParams.delete('__p')
  const search = parsed.searchParams.toString()
  req.url = `/api/${forwarded.replace(/^\//, '')}${search ? `?${search}` : ''}`
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  await ensureReady()
  restoreApiUrl(req)
  app.server.emit('request', req, res)
}
