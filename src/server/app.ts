import cors from '@fastify/cors'
import sensible from '@fastify/sensible'
import fastify from 'fastify'
import type { FastifyInstance } from 'fastify'

import { env } from './config/env.js'
import { registerDemoWriteGuard } from './plugins/demoWriteGuard.js'
import { calendarsRoutes } from './routes/calendars.js'
import { demoRoutes } from './routes/demo.js'

export type BuildServerOptions = {
  /** Override DEMO_MODE write-guard enablement (tests). */
  demoWriteGuard?: boolean
}

export function buildServer(options: BuildServerOptions = {}): FastifyInstance {
  const app = fastify({
    logger: true,
  })

  app.register(cors, {
    origin: env.CORS_ORIGIN ? env.CORS_ORIGIN.split(',') : true,
    credentials: true,
  })
  app.register(sensible)

  const demoMode = options.demoWriteGuard ?? env.DEMO_MODE

  // WHY: register before routes so demo forbid/rate-limit runs for all /api writes.
  registerDemoWriteGuard(app, {
    enabled: demoMode,
  })

  app.get('/health', async () => ({
    status: 'ok',
    demoMode: env.DEMO_MODE,
  }))

  app.register(calendarsRoutes, {
    prefix: '/api/calendars',
    demoMode,
  })

  app.register(demoRoutes, {
    prefix: '/api/demo',
  })

  return app
}

