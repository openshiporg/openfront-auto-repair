import { describe, expect, it } from 'vitest'
import { realDay } from './format'

describe('realDay', () => {
  it('keeps a real calendar day', () => {
    expect(realDay('2026-12-06')).toBe('2026-12-06')
    expect(realDay('2028-02-29')).toBe('2028-02-29')
  })
  it('refuses days that do not exist and anything else', () => {
    for (const t of ['2026-13-45', '9999-99-99', '2026-02-30', '2027-02-29', '1026-01-01', 'today', '', null, undefined]) expect(realDay(t)).toBeNull()
  })
})
