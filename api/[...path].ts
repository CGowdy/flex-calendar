import type { IncomingMessage, ServerResponse } from 'node:http'

import { buildServer } from '../src/server/app.js'
import {
  connectToDatabase,
} from '../src/server/config/database.js'
import { env } from '../src/server/config/env.js'
import { ensurePortfolioSample } from '../src/server/services/demoSeedService.js'

/**
 * Vercel Node serverless entry for the Fastify API.
 * Required catch-all (`[...path]`) so multi-segment routes like `/api/demo/status`
 * are routed here — optional `[[...path]]` only matched a single segment on Vite.
 * Same-origin `/api/*` keeps the SPA free of CORS / VITE_API_URL for the demo host.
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

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  await ensureReady()
  app.server.emit('request', req, res)
}
