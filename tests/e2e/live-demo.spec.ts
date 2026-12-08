import { test, expect } from '@playwright/test'

/**
 * Optional production smoke against the public portfolio demo.
 *
 * Default e2e stays local (chromium-local). This file only runs when:
 *   E2E_LIVE_DEMO=1 bun run test:e2e
 * or:
 *   bun run test:e2e:live
 *
 * CI does not set these env vars — production is never a required gate.
 */
test.describe('live demo smoke (optional)', () => {
  test('landing → View a demo loads Portfolio Sample with layers', async ({
    page,
  }) => {
    test.setTimeout(60_000)

    // baseURL comes from the chromium-live-demo project (E2E_LIVE_DEMO_URL or default host).
    await page.goto('/')
    await expect(
      page.getByRole('heading', { name: /schedules that reflow/i })
    ).toBeVisible()

    await page.getByRole('button', { name: /view a demo/i }).first().click()
    await expect(page).toHaveURL(/\/demo/)

    await expect(
      page.getByRole('heading', { name: /portfolio sample/i })
    ).toBeVisible({ timeout: 20_000 })
    await expect(page.getByLabel(/demo guide/i)).toBeVisible()
    await expect(page.getByRole('heading', { name: /^layers$/i })).toBeVisible()

    // Exception independence + chain settings live on layers (no Manage Exceptions chrome).
    await expect(
      page.getByRole('button', { name: /manage exceptions/i })
    ).toHaveCount(0)

    const exceptionChain = page.getByRole('combobox', {
      name: /chain setting for exceptions/i,
    })
    await expect(exceptionChain).toBeVisible()
    await expect(exceptionChain).toBeDisabled()
    await expect(exceptionChain).toHaveValue('independent')

    // Seeded plan items should be visible for DnD/reflow exploration.
    await expect(page.getByRole('button', { name: /day 1/i }).first()).toBeVisible({
      timeout: 15_000,
    })
  })
})
