import { describe, expect, it } from 'vitest'
import { arStageOf } from './arStage'

const inv = (dueDate: string, balanceMinor = 6454n, status = 'finalized') => ({ status, balanceMinor, dueDate: new Date(`${dueDate}T00:00:00.000Z`) })
const LA = 'America/Los_Angeles'

describe('arStageOf', () => {
  it('is not overdue on the evening it is made, when UTC is already the next day', () => {
    // 11:10 PM Nov 28 in Sacramento is 07:10 UTC Nov 29.
    expect(arStageOf(inv('2026-11-28'), LA, new Date('2026-11-29T07:10:00Z'))).toBe('due_soon')
  })
  it('is overdue once the due day has ended at the shop', () => {
    expect(arStageOf(inv('2026-11-28'), LA, new Date('2026-11-29T08:00:01Z'))).toBe('overdue')
  })
  it('is current when the due day is more than three days out, and settled when nothing is owed', () => {
    expect(arStageOf(inv('2026-12-28'), LA, new Date('2026-11-29T07:10:00Z'))).toBe('current')
    expect(arStageOf(inv('2026-11-01', 0n), LA, new Date('2026-11-29T07:10:00Z'))).toBe('settled')
    expect(arStageOf(inv('2026-11-01', 100n, 'paid'), LA)).toBe('settled')
  })
})
