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

describe('what the price covers', () => {
  it('shows labor hours, part quantities and brands, and drops zero rows', async () => {
    const { priceRows } = await import('./catalogPrice')
    const rows = priceRows([
      { kind: 'labor', description: 'Front brake pads, replace', brand: '', soldCentiHours: 110, quantityMilli: 1000, extendedMinor: 18150n },
      { kind: 'part', description: 'Front brake rotor', brand: 'Brembo', soldCentiHours: 0, quantityMilli: 2000, extendedMinor: 26000n },
      { kind: 'part', description: 'Oil, quart', brand: 'Mobil 1', soldCentiHours: 0, quantityMilli: 6500, extendedMinor: 8060n },
      { kind: 'fee', description: 'California tire fee', brand: '', soldCentiHours: 0, quantityMilli: 4000, extendedMinor: 700n },
      { kind: 'fee', description: 'Nothing', brand: '', soldCentiHours: 0, quantityMilli: 1000, extendedMinor: 0n },
    ])
    expect(rows.map(r => r.detail)).toEqual(['1.1 h labor', '2 x Brembo', '6.5 x Mobil 1', ''])
    expect(rows).toHaveLength(4)
  })
})
