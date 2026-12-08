import type { FastifyInstance } from 'fastify'

import { env } from '../config/env.js'
import { CalendarModel } from '../models/calendarModel.js'
import { PORTFOLIO_SAMPLE_PRESET_KEY } from '../demo/portfolioSample.js'
import { DEMO_WRITE_GUARD_SUMMARY } from '../demo/writeGuardPolicy.js'
import { resetPortfolioSample } from '../services/demoSeedService.js'
import { getCalendarById } from '../services/calendarService.js'

function assertDemoResetAllowed(app: FastifyInstance) {
  if (!env.DEMO_MODE) {
    throw app.httpErrors.forbidden(
      'Demo reset is disabled. Set DEMO_MODE=true to enable the public reset path.'
    )
  }
}

export async function demoRoutes(app: FastifyInstance) {
  app.get('/status', async () => {
    const existing = await CalendarModel.findOne({
      presetKey: PORTFOLIO_SAMPLE_PRESET_KEY,
    })
      .lean()
      .exec()

    const calendar = existing
      ? await getCalendarById(String(existing._id))
      : null

    return {
      demoMode: env.DEMO_MODE,
      seedOnBoot: env.DEMO_MODE || env.DEMO_SEED_ON_BOOT,
      presetKey: PORTFOLIO_SAMPLE_PRESET_KEY,
      calendarId: calendar?.id ?? null,
      calendarName: calendar?.name ?? null,
      writeGuard: env.DEMO_MODE
        ? {
            enabled: true,
            ...DEMO_WRITE_GUARD_SUMMARY,
          }
        : { enabled: false },
    }
  })

  app.post('/reset', async (_request, reply) => {
    assertDemoResetAllowed(app)
    const calendar = await resetPortfolioSample({ wipeAll: true })
    reply.code(200)
    return {
      ok: true,
      calendar,
    }
  })
}
