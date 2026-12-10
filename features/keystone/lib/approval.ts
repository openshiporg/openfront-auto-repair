import { payloadHash, toJsonValue } from './canonical'
import { actorAgentId, actorUserId, type Actor } from './actor'
import { DomainError, Codes } from './errors'
import { assertCanDecide } from './separationOfDuties'
import { lockRow, transition } from './cas'
import { delegateOf } from './db'
import { sessionShopIds, type Session } from '../access'
import type { UnitOfWork } from './unitOfWork'
import type { Permission } from '../access'

/**
 * Action-bound maker-checker approvals (SCHEMA §13.5; restaurant managerApproval.ts pattern).
 * A request names an action, a target and the exact payload. The decider must be a different
 * person who holds the required permission. Using an approval checks the payload hash against the
 * action about to run, so an approval for one order can't release another, and it is consumed once.
 */

export type RequestApprovalInput = {
  action: string
  targetList: string
  targetId: string
  payload: unknown
  requiredPermission: Permission
  summary?: string
  expiresInMinutes?: number
}

export async function requestApproval(uow: UnitOfWork, actor: Actor, input: RequestApprovalInput) {
  const policy = await uow.tx.approvalPolicy.findUnique({ where: { action: input.action } })
  const requiredPermission = (policy?.requiredPermission as Permission | undefined) ?? input.requiredPermission
  const minutes = input.expiresInMinutes ?? policy?.expiresAfterMinutes ?? 1440
  const shopId = await targetShopId(uow, input.targetList, input.targetId)
  const created = await uow.tx.approvalRequest.create({
    data: {
      shopId,
      action: input.action,
      summary: input.summary ?? '',
      targetList: input.targetList,
      targetId: input.targetId,
      payload: toJsonValue(input.payload) as never,
      payloadHash: payloadHash(input.payload),
      requiredPermission,
      requestedById: actorUserId(actor),
      requestedByAgentId: actorAgentId(actor),
      status: 'pending',
      expiresAt: new Date(uow.now.getTime() + minutes * 60_000),
    },
  })
  uow.audit({ eventType: 'approval.requested', entityType: 'ApprovalRequest', entityId: created.id, actorUserId: actorUserId(actor), actorAgentId: actorAgentId(actor), after: { action: input.action, targetList: input.targetList, targetId: input.targetId, payloadHash: created.payloadHash, requiredPermission } })
  return created
}

/**
 * The one way an action that needs a second person gets its approval.
 * 1. The caller brought an approval id: use it.
 * 2. The same person already asked for exactly this (same action, record and details) and it was
 *    approved and not used yet: use it. So "ask, get it approved, send it again" works from any screen,
 *    with no id to carry around.
 * 3. The same request is still waiting: point at it instead of opening a second one.
 * 4. Otherwise open a new request.
 */
export async function approvalFor(uow: UnitOfWork, actor: Actor, input: RequestApprovalInput & { approvalRequestId?: string | null }) {
  const match = { action: input.action, targetList: input.targetList, targetId: input.targetId, payload: input.payload }
  if (input.approvalRequestId) {
    const { approverId } = await consumeApproval(uow, { requestId: input.approvalRequestId, ...match })
    return { approved: true as const, approvalRequestId: input.approvalRequestId, approverId }
  }
  // Only the asker's own earlier request counts. An actor with no id of its own never reuses one.
  const mine = actor.kind === 'user' ? { requestedById: actor.userId } : actor.kind === 'agent' ? { requestedByAgentId: actor.agentId } : null
  const same = !mine ? [] : await uow.tx.approvalRequest.findMany({
    where: { ...mine, action: input.action, targetList: input.targetList, targetId: input.targetId, payloadHash: payloadHash(input.payload), status: { in: ['approved', 'pending'] }, consumedAt: null, expiresAt: { gt: uow.now } },
    orderBy: { createdAt: 'desc' }, select: { id: true, status: true },
  })
  const approved = same.find((r: { status: string }) => r.status === 'approved')
  if (approved) {
    const { approverId } = await consumeApproval(uow, { requestId: approved.id, ...match })
    return { approved: true as const, approvalRequestId: approved.id as string, approverId }
  }
  if (same[0]) return { approved: false as const, approvalRequestId: same[0].id as string, approverId: null }
  const request = await requestApproval(uow, actor, input)
  return { approved: false as const, approvalRequestId: request.id as string, approverId: null }
}

/** The shop a request belongs to, from its target row. Targets that are not a shop's (organisation settings, a fleet account) have none. */
async function targetShopId(uow: UnitOfWork, targetList: string, targetId: string): Promise<string | null> {
  if (targetList === 'OrganizationSettings') return null
  try {
    const row = await delegateOf(uow.tx, targetList).findUnique({ where: { id: targetId } })
    return typeof row?.shopId === 'string' ? row.shopId : null
  } catch { return null }
}

/** A person limited to their own shops may decide only that shop's requests (or organisation-wide ones). */
export function assertApprovalShop(session: Session | null | undefined, request: { shopId?: string | null }) {
  const ids = sessionShopIds(session)
  if (request.shopId && ids !== 'all' && !ids.includes(request.shopId)) throw new DomainError(Codes.NOT_AUTHORIZED, "This request is for a shop you don't work at.")
}

export async function decideApproval(uow: UnitOfWork, actor: Actor, input: { requestId: string; decision: 'approve' | 'reject'; reason?: string; expectedVersion?: number | null; strictAgentOwner?: boolean }) {
  const request = await lockRow<Record<string, any>>(uow.tx, 'ApprovalRequest', input.requestId)
  let agentOwnerId: string | null = null
  if (request.requestedByAgentId) {
    const agent = await uow.tx.agentIdentity.findUnique({ where: { id: request.requestedByAgentId }, select: { ownerId: true } })
    agentOwnerId = agent?.ownerId ?? null
  }
  assertCanDecide(actor, request.requestedById, agentOwnerId, input.strictAgentOwner ?? true)
  if (actor.kind !== 'user' || !actor.permissions.has(request.requiredPermission as Permission)) {
    throw new DomainError(Codes.NOT_AUTHORIZED, 'Your role is not allowed to decide this request. Ask the shop owner or a manager.', { needs: request.requiredPermission })
  }
  if (request.expiresAt && new Date(request.expiresAt).getTime() <= uow.now.getTime()) {
    await transition(uow, { model: 'ApprovalRequest', id: input.requestId, from: ['pending'], to: 'expired', actor, eventType: 'approval.expired' })
    throw new DomainError(Codes.GUARD_FAILED, 'This approval request has expired.')
  }
  const to = input.decision === 'approve' ? 'approved' : 'rejected'
  const updated = await transition(uow, {
    model: 'ApprovalRequest', id: input.requestId, from: ['pending'], to, expectedVersion: input.expectedVersion, actor,
    eventType: `approval.${to}`, reason: input.reason ?? null, approverId: actor.userId,
  })
  await uow.tx.approvalDecision.create({ data: { requestId: input.requestId, decidedById: actor.userId, decision: input.decision, reason: input.reason ?? '', at: uow.now } })
  return updated
}

/**
 * Use an approved request for exactly this action and payload. Marks it consumed so it can't be
 * used twice. Returns the approver's user id for the audit trail.
 */
export async function consumeApproval(uow: UnitOfWork, input: { requestId: string; action: string; targetList: string; targetId: string; payload: unknown }) {
  const request = await lockRow<Record<string, any>>(uow.tx, 'ApprovalRequest', input.requestId)
  if (request.status !== 'approved') throw new DomainError(Codes.APPROVAL_REQUIRED, 'This action needs an approved request.')
  if (request.consumedAt) throw new DomainError(Codes.APPROVAL_MISMATCH, 'This approval was already used.')
  if (request.action !== input.action || request.targetList !== input.targetList || request.targetId !== input.targetId || request.payloadHash !== payloadHash(input.payload)) {
    throw new DomainError(Codes.APPROVAL_MISMATCH, 'The approval was given for a different action or payload.')
  }
  if (request.expiresAt && new Date(request.expiresAt).getTime() <= uow.now.getTime()) throw new DomainError(Codes.GUARD_FAILED, 'The approval has expired.')
  const decision = await uow.tx.approvalDecision.findFirst({ where: { requestId: input.requestId, decision: 'approve' }, orderBy: { at: 'desc' } })
  await uow.tx.approvalRequest.update({ where: { id: input.requestId }, data: { consumedAt: uow.now, version: { increment: 1 } } })
  uow.audit({ eventType: 'approval.consumed', entityType: 'ApprovalRequest', entityId: input.requestId, approverId: decision?.decidedById ?? null, after: { action: input.action, targetId: input.targetId } })
  return { approverId: decision?.decidedById ?? null }
}
