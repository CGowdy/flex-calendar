import { cleanup, render, screen } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'

import DemoGuideBanner from '../DemoGuideBanner.vue'

afterEach(() => {
  cleanup()
})

describe('DemoGuideBanner', () => {
  it('explains demo actions and emits reset', async () => {
    const user = userEvent.setup()
    const { emitted } = render(DemoGuideBanner, {
      props: { canReset: true, resetting: false },
    })

    expect(screen.getByLabelText(/demo guide/i)).toBeTruthy()
    expect(screen.getByText(/drag a day item/i)).toBeTruthy()
    expect(screen.getByText(/adding events is disabled/i)).toBeTruthy()
    expect(screen.getByText(/exception days move on their own/i)).toBeTruthy()
    expect(screen.getByText(/layer chain and color live in the layers panel/i)).toBeTruthy()
    expect(screen.queryByText(/manage exceptions/i)).toBeNull()

    await user.click(screen.getByRole('button', { name: /reset demo/i }))
    expect(emitted().reset).toHaveLength(1)
  })

  it('can be dismissed', async () => {
    const user = userEvent.setup()
    const { emitted, container } = render(DemoGuideBanner, {
      props: { canReset: false },
    })

    await user.click(screen.getByTestId('demo-guide-dismiss'))
    expect(emitted().dismiss).toHaveLength(1)
    expect(container.querySelector('[aria-label="Demo guide"]')).toBeNull()
  })
})
