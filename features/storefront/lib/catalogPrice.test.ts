import { describe, expect, it } from 'vitest'
import { shortestTimes, withGuideTimes } from './catalogPrice'
import type { LineInput } from '@/features/keystone/lib/pricing'

const labor = (ref: string, operationCode: string, extra: Partial<LineInput> = {}): LineInput => ({ ref, kind: 'labor', description: operationCode, operationCode, ...extra })

describe('catalog from-prices', () => {
  const times = shortestTimes([
    { code: 'BRK-PAD-F', centiHours: 110, rateClassCode: 'general' },
    { code: 'BRK-PAD-F', centiHours: 150, rateClassCode: 'general' },
    { code: 'BRK-ROT-F', centiHours: 80, rateClassCode: 'general', overlaps: [{ operationCode: 'BRK-PAD-F', deductCentiHours: 30 }] },
    { code: 'BAD', centiHours: 0 },
  ])

  it('starts from the shortest time on file for an operation', () => {
    expect(times.get('BRK-PAD-F')?.centiHours).toBe(110)
    expect(times.has('BAD')).toBe(false)
  })

  it('deducts overlapping time once when both operations are on the job', () => {
    const lines = withGuideTimes([labor('L1', 'BRK-PAD-F'), labor('L2', 'BRK-ROT-F')], times)
    expect(lines?.map(l => l.soldCentiHours)).toEqual([110, 50])
    expect(withGuideTimes([labor('L1', 'BRK-ROT-F')], times)?.[0].soldCentiHours).toBe(80)
  })

  it('keeps hours the catalog already states and gives no price when a time is missing', () => {
    expect(withGuideTimes([labor('L1', 'X', { soldCentiHours: 20 })], times)?.[0].soldCentiHours).toBe(20)
    expect(withGuideTimes([labor('L1', 'UNKNOWN')], times)).toBeNull()
  })
})
