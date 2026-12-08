import { test, expect } from '@playwright/test'

/**
 * Local demo-entry smoke (default chromium-local project).
 * Covers landing → View a demo against the local stack.
 */
test('local: landing → View a demo reaches the demo dashboard', async ({ page }) => {
  await page.goto('/')
  await expect(
    page.getByRole('heading', { name: /schedules that reflow/i })
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: /chain reflow/i })).toBeVisible()

  await page.getByRole('button', { name: /view a demo/i }).first().click()
  await expect(page).toHaveURL(/\/demo/)

  // The demo is a browser-local sandbox, so the sample loads without any server seed.
  await expect(page.getByLabel(/demo guide/i)).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('heading', { name: /^layers$/i })).toBeVisible()
  await expect(page.getByText('Day 1', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: /manage exceptions/i })).toHaveCount(0)
})
