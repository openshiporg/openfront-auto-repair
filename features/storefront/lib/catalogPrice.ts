import type { Db } from '@/features/keystone/lib/db'
import { priceJob, type LineInput, type PricedLine } from '@/features/keystone/lib/pricing'
import { parseLines, pricingPolicy } from '@/features/keystone/lib/repairOrders'

/*
 * Where a catalog job starts, worked out by the same pricing the estimate uses: the shop's published labor
 * rates, parts matrix and fees, with the shortest labor time the guide holds for each operation. The figure is
 * before sales tax. A job that cannot be priced this way (a missing policy, a part with no cost) gets no figure
 * and the site says "Request an estimate" instead.
 */

export type GuideTime = { code: string; centiHours: number; rateClassCode: string; overlaps: { operationCode: string; deductCentiHours: number }[] }
/** One row of what the figure is made of, as the customer reads it. Cost and margin never leave the server. */
export type PriceRow = { label: string; detail: string; amountMinor: bigint }
export type FromPrice = { priceMinor: bigint; centiHours: number; rows: PriceRow[] }

const hoursText = (centi: number) => `${(centi / 100).toFixed(centi % 100 === 0 ? 0 : centi % 10 === 0 ? 1 : 2)} h labor`
const quantityText = (milli: number) => (milli === 1000 ? '' : `${(milli / 1000).toFixed(milli % 1000 === 0 ? 0 : 1)} x`)

/** Priced lines → rows for the customer: what is done or fitted, how much of it, and its price. */
export function priceRows(lines: Pick<PricedLine, 'kind' | 'description' | 'brand' | 'soldCentiHours' | 'quantityMilli' | 'extendedMinor'>[]): PriceRow[] {
  return lines.filter(l => l.extendedMinor !== 0n).map(l => ({
    label: l.description,
    detail: l.kind === 'labor' ? hoursText(l.soldCentiHours) : l.kind === 'fee' ? '' : [quantityText(l.quantityMilli), l.brand].filter(Boolean).join(' '),
    amountMinor: l.extendedMinor,
  }))
}

/** The shortest time on file per operation code: a "from" price starts at the quickest version of the job. */
export function shortestTimes(rows: { code: string; centiHours: number; rateClassCode?: string | null; overlaps?: unknown }[]): Map<string, GuideTime> {
  const best = new Map<string, GuideTime>()
  for (const r of rows) {
    if (!Number.isInteger(r.centiHours) || r.centiHours <= 0) continue
    const now = best.get(r.code)
    if (now && now.centiHours <= r.centiHours) continue
    const overlaps = (Array.isArray(r.overlaps) ? r.overlaps : []).filter((o): o is { operationCode: string; deductCentiHours: number } => !!o && typeof o === 'object' && typeof (o as { operationCode?: unknown }).operationCode === 'string' && Number.isSafeInteger((o as { deductCentiHours?: unknown }).deductCentiHours))
    best.set(r.code, { code: r.code, centiHours: r.centiHours, rateClassCode: r.rateClassCode ?? '', overlaps })
  }
  return best
}

/** Catalog lines with their guide hours filled in, overlapping time deducted once. Null when an operation has no time on file. */
export function withGuideTimes(lines: LineInput[], times: Map<string, GuideTime>): LineInput[] | null {
  const codes = new Set(lines.filter(l => l.kind === 'labor' && l.operationCode).map(l => l.operationCode as string))
  const out: LineInput[] = []
  for (const line of lines) {
    if (line.kind !== 'labor' || !line.operationCode || line.soldCentiHours) { out.push(line); continue }
    const time = times.get(line.operationCode)
    if (!time) return null
    const deduct = time.overlaps.filter(o => codes.has(o.operationCode)).reduce((n, o) => n + o.deductCentiHours, 0)
    out.push({ ...line, soldCentiHours: Math.max(1, time.centiHours - deduct), rateClassCode: line.rateClassCode || time.rateClassCode || null })
  }
  return out
}

type ShopPins = { id: string; laborRateClassSetId: string | null; laborMatrixId: string | null; partsMatrixId: string | null; feePolicyId: string | null; taxRuleSetId: string | null; jurisdictionPolicyId: string | null }

/** From-prices for catalog jobs at one shop, keyed by job id. Jobs that cannot be priced are left out. */
export async function catalogFromPrices(db: Db, shop: ShopPins, jobs: { id: string; lines: unknown }[]): Promise<Map<string, FromPrice>> {
  const prices = new Map<string, FromPrice>()
  if (!jobs.length) return prices
  let policy
  try {
    policy = await pricingPolicy(db as never, {
      laborRateClassSetVersionId: shop.laborRateClassSetId, laborMatrixVersionId: shop.laborMatrixId, partsMatrixVersionId: shop.partsMatrixId,
      feePolicyVersionId: shop.feePolicyId, taxRuleSetVersionId: shop.taxRuleSetId, jurisdictionPolicyVersionId: shop.jurisdictionPolicyId,
    })
  } catch {
    return prices // The shop has not published its pricing yet.
  }
  const operations = await db.laborOperation.findMany({ where: { active: true, OR: [{ shopId: shop.id }, { shopId: null }] }, select: { code: true, centiHours: true, rateClassCode: true, overlaps: true } })
  const times = shortestTimes(operations)
  for (const job of jobs) {
    try {
      const lines = withGuideTimes(parseLines(job.lines), times)
      if (!lines?.length) continue
      const price = priceJob(lines, policy)
      if (price.problems.length || price.subtotalMinor <= 0n) continue
      prices.set(job.id, { priceMinor: price.subtotalMinor, centiHours: price.lines.filter(l => l.kind === 'labor').reduce((n, l) => n + l.soldCentiHours, 0), rows: priceRows(price.lines) })
    } catch { /* not priceable from the catalog alone */ }
  }
  return prices
}
