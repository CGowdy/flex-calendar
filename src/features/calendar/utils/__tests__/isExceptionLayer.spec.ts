import { describe, expect, it } from 'vitest'

import { isExceptionLayer } from '../isExceptionLayer'

describe('isExceptionLayer', () => {
  it('treats kind === exception as an exception layer', () => {
    expect(isExceptionLayer({ key: 'holidays', kind: 'exception' })).toBe(true)
  })

  it('treats key === exceptions as an exception layer even without kind', () => {
    expect(isExceptionLayer({ key: 'exceptions' })).toBe(true)
    expect(isExceptionLayer({ key: 'exceptions', kind: 'standard' })).toBe(true)
  })

  it('rejects standard layers and missing values', () => {
    expect(isExceptionLayer({ key: 'plan', kind: 'standard' })).toBe(false)
    expect(isExceptionLayer(undefined)).toBe(false)
    expect(isExceptionLayer(null)).toBe(false)
  })
})
