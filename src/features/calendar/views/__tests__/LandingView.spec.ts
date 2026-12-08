import { cleanup, render, screen } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import LandingView from '../LandingView.vue'

const push = vi.fn()

vi.mock('vue-router', () => ({
  useRouter: () => ({ push }),
}))

afterEach(() => {
  cleanup()
})

describe('LandingView', () => {
  it('renders product pitch, code link, demo CTA, and disabled account actions', () => {
    render(LandingView)

    expect(screen.getByRole('heading', { name: /schedules that reflow/i })).toBeTruthy()
    expect(screen.getByRole('heading', { name: /here’s what it can do/i })).toBeTruthy()
    expect(screen.getByRole('heading', { name: /here’s the code/i })).toBeTruthy()
    expect(screen.getByRole('heading', { name: /here’s a demo/i })).toBeTruthy()
    expect(screen.getByRole('heading', { name: /make an account/i })).toBeTruthy()

    const repoLinks = screen.getAllByRole('link', {
      name: /github\.com\/cgowdy\/flex-calendar|view the code/i,
    })
    expect(repoLinks.length).toBeGreaterThan(0)
    expect(repoLinks.some((link) => link.getAttribute('href') === 'https://github.com/CGowdy/flex-calendar')).toBe(
      true
    )

    expect(
      (screen.getByRole('button', { name: /^sign in$/i }) as HTMLButtonElement).disabled
    ).toBe(true)
    expect(
      (screen.getByRole('button', { name: /create account/i }) as HTMLButtonElement).disabled
    ).toBe(true)
    expect(screen.getByText(/coming soon/i)).toBeTruthy()
  })

  it('routes to the demo when View a demo is clicked', async () => {
    const user = userEvent.setup()
    push.mockClear()
    render(LandingView)

    await user.click(screen.getAllByRole('button', { name: /view a demo/i })[0]!)
    expect(push).toHaveBeenCalledWith({ name: 'demo' })
  })

  it('surfaces chain reflow, exception skip, and flexible layers capabilities', () => {
    render(LandingView)

    expect(screen.getByRole('heading', { name: /chain reflow/i })).toBeTruthy()
    expect(screen.getByRole('heading', { name: /exception skip/i })).toBeTruthy()
    expect(screen.getByRole('heading', { name: /flexible layers/i })).toBeTruthy()
    expect(screen.getByText(/portfolio sample/i)).toBeTruthy()
  })
})
