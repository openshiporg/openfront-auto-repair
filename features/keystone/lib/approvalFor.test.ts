import { describe, expect, it } from 'vitest'
import { approvalFor } from './approval'
import { payloadHash } from './canonical'
import type { Actor } from './actor'
import type { UnitOfWork } from './unitOfWork'

/**
 * "Ask, get it approved, send it again" has to work from every screen without carrying an id:
 * the person's own approved request for exactly this action is found and used once.
 */
const now = new Date('2026-12-10T12:00:00Z')
const later = new Date('2026-12-10T16:00:00Z')
const asker: Actor = { kind: 'user', userId: 'u-helen', permissions: new Set() }
const ask = { action: 'day.reopen', targetList: 'BusinessDayClose', targetId: 'day-1', payload: { dayCloseId: 'day-1', reason: 'Counted the wrong drawer' }, requiredPermission: 'canApproveReopen' as const, summary: 'Reopen the day' }

type Row = Record<string, any>
function world(rows: Row[]) {
  const audits: Row[] = []
  const matches = (row: Row, where: Row) => Object.entries(where).every(([k, v]) => {
    if (v && typeof v === 'object' && 'in' in v) return (v.in as unknown[]).includes(row[k])
    if (v && typeof v === 'object' && 'gt' in v) return row[k] > (v.gt as Date)
    return row[k] === v
  })
  const tx = {
    $queryRawUnsafe: async (_sql: string, id: string) => rows.filter(r => r.id === id).map(r => ({ id: r.id })),
    approvalPolicy: { findUnique: async () => null },
    businessDayClose: { findUnique: async () => ({ shopId: 'shop-1' }) },
    approvalDecision: { findFirst: async () => ({ decidedById: 'u-dana' }) },
    approvalRequest: {
      findMany: async ({ where }: { where: Row }) => rows.filter(r => matches(r, where)).sort((a, b) => b.createdAt - a.createdAt),
      findUnique: async ({ where }: { where: Row }) => rows.find(r => r.id === where.id) ?? null,
      update: async ({ where, data }: { where: Row; data: Row }) => { const r = rows.find(x => x.id === where.id)!; r.consumedAt = data.consumedAt; return r },
      create: async ({ data }: { data: Row }) => { const r = { id: `req-${rows.length + 1}`, consumedAt: null, createdAt: rows.length, ...data }; rows.push(r); return r },
    },
  }
  return { rows, audits, uow: { tx, now, audit: (e: Row) => audits.push(e) } as unknown as UnitOfWork }
}
const request = (over: Row = {}): Row => ({ id: 'req-1', action: ask.action, targetList: ask.targetList, targetId: ask.targetId, payloadHash: payloadHash(ask.payload), requestedById: 'u-helen', requestedByAgentId: null, status: 'approved', consumedAt: null, expiresAt: later, createdAt: 0, ...over })

describe('approvalFor', () => {
  it('opens a request the first time', async () => {
    const w = world([])
    const gate = await approvalFor(w.uow, asker, ask)
    expect(gate.approved).toBe(false)
    expect(w.rows).toHaveLength(1)
    expect(w.rows[0].status).toBe('pending')
  })

  it('does not open a second request while the first is waiting', async () => {
    const w = world([request({ status: 'pending' })])
    const gate = await approvalFor(w.uow, asker, ask)
    expect(gate).toMatchObject({ approved: false, approvalRequestId: 'req-1' })
    expect(w.rows).toHaveLength(1)
  })

  it('uses the approved request when the same person sends the same thing again, once', async () => {
    const w = world([request()])
    const gate = await approvalFor(w.uow, asker, ask)
    expect(gate).toMatchObject({ approved: true, approvalRequestId: 'req-1', approverId: 'u-dana' })
    expect(w.rows[0].consumedAt).toEqual(now)
    const again = await approvalFor(w.uow, asker, ask)
    expect(again.approved).toBe(false)
    expect(w.rows).toHaveLength(2)
  })

  it("does not use an approval for different details, another person's, or an expired one", async () => {
    const other = world([request()])
    expect((await approvalFor(other.uow, asker, { ...ask, payload: { dayCloseId: 'day-1', reason: 'Something else' } })).approved).toBe(false)
    const someoneElse = world([request({ requestedById: 'u-other' })])
    expect((await approvalFor(someoneElse.uow, asker, ask)).approved).toBe(false)
    const expired = world([request({ expiresAt: new Date('2026-12-10T11:00:00Z') })])
    expect((await approvalFor(expired.uow, asker, ask)).approved).toBe(false)
    const system = world([request({ requestedById: null })])
    expect((await approvalFor(system.uow, { kind: 'system', name: 'job' }, ask)).approved).toBe(false)
  })
})
