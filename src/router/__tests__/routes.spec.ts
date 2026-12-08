import { describe, expect, it } from 'vitest'

import router from '../index'

describe('app routes', () => {
  it('maps landing, demo, and app dashboard paths with expected meta', () => {
    const landing = router.getRoutes().find((route) => route.name === 'landing')
    const demo = router.getRoutes().find((route) => route.name === 'demo')
    const app = router.getRoutes().find((route) => route.name === 'calendar-dashboard')

    expect(landing?.path).toBe('/')
    expect(landing?.meta.entry).toBe(true)

    expect(demo?.path).toBe('/demo')
    expect(demo?.meta.demo).toBe(true)

    expect(app?.path).toBe('/app')
    expect(app?.meta.demo).toBe(false)
  })
})
