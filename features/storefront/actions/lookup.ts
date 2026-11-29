'use server'

import { contactHash, normalizeContact } from '@/features/keystone/lib/customers'
import { storefrontDb } from '../lib/data'
import { dateTimeAt, phone as showPhone } from '../lib/format'
import { caller, limited } from '../lib/guard'

/*
 * "Check my repair": the repair order number from the work order, or the reference from an online
 * booking, plus the phone number the shop has. Both must match, and a wrong pair gets the same answer
 * as an unknown number. A booking that has been checked in shows its repair.
 * It shows where the repair stands and the estimate. It does not approve anything: approving is
 * signed on the link the shop sends to the customer's own phone or email.
 */

export type RepairView = {
  roNumber: string
  vehicle: string
  status: string
  shopName: string
  shopPhone: string
  inspection: { red: number; yellow: number; green: number } | null
  estimate: { reference: string; totalMinor: string; jobs: { number: number; title: string; totalMinor: string; status: string }[] } | null
  /** Where the approval link was sent, masked ("•••-•••-0142"), when an answer is still wanted. */
  approvalSentTo: string | null
  balanceMinor: string | null
  /** Invoiced and nothing left to pay. */
  paid: boolean
}

/** An online booking that has not been checked in yet. */
export type BookingView = { reference: string; when: string; shopName: string; shopPhone: string; vehicle: string; services: string[]; status: string; waiter: boolean }

export type LookupState = { ok: boolean; message: string; field?: 'roNumber' | 'phone'; repair?: RepairView; booking?: BookingView }

const MISS = 'We could not find a repair or booking with that number and phone. Check the number, or call the shop.'

export async function checkRepair(_previous: LookupState, form: FormData): Promise<LookupState> {
  const { ip } = await caller()
  if (limited('check-repair', ip, 8)) return { ok: false, message: 'Too many tries. Wait a minute and try again.' }
  const roNumber = String(form.get('roNumber') ?? '').trim().toUpperCase().slice(0, 40)
  let hash = ''
  let e164 = ''
  try {
    e164 = normalizeContact('mobile', form.get('phone'))
    hash = contactHash('mobile', e164)
  } catch {
    // Both problems are said together when both fields are wrong.
    return { ok: false, field: roNumber ? 'phone' : 'roNumber', message: roNumber ? 'Enter the phone number the shop has for you: 10 digits.' : 'Enter your repair order number or booking reference, and the phone number the shop has for you (10 digits).' }
  }
  if (!roNumber) return { ok: false, field: 'roNumber', message: 'Enter your repair order number or your booking reference.' }

  const db = storefrontDb()
  const onFile = async (customerId: string | null) => !!customerId && !!(await db.customerContact.findFirst({ where: { customerId, valueHash: hash, status: 'active' }, select: { id: true } }))

  // A booking reference ("APT-..."): the phone given when booking, or one on the customer's file.
  if (roNumber.startsWith('APT')) {
    const apt = await db.appointment.findUnique({
      where: { reference: roNumber },
      select: {
        reference: true, status: true, startsAt: true, kind: true, lead: true, requestedServices: true, customerId: true,
        shop: { select: { name: true, phone: true, timeZone: true } }, vehicle: { select: { year: true, make: true, model: true } },
        checkIn: { select: { repairOrder: { select: { id: true } } } },
      },
    })
    if (!apt) return { ok: false, message: MISS }
    const lead = (apt.lead ?? {}) as { phone?: string; vehicle?: string }
    if (lead.phone !== e164 && !(await onFile(apt.customerId))) return { ok: false, message: MISS }
    const opened = apt.checkIn?.repairOrder?.id
    if (opened) return { ok: true, message: '', repair: await repairView(db, opened) }
    return {
      ok: true, message: '',
      booking: {
        reference: apt.reference, when: apt.startsAt ? dateTimeAt(apt.startsAt, apt.shop?.timeZone || 'America/Los_Angeles') : '',
        shopName: apt.shop?.name ?? '', shopPhone: showPhone(apt.shop?.phone),
        vehicle: [apt.vehicle?.year, apt.vehicle?.make, apt.vehicle?.model].filter(Boolean).join(' ') || lead.vehicle || '',
        services: Array.isArray(apt.requestedServices) ? (apt.requestedServices as string[]) : [], status: apt.status, waiter: apt.kind === 'waiter',
      },
    }
  }

  // The number as printed, with or without the leading "RO-".
  const ro = await db.repairOrder.findFirst({
    where: { status: { not: 'draft' }, OR: [{ roNumber }, { roNumber: roNumber.startsWith('RO-') ? roNumber : `RO-${roNumber}` }] },
    select: { id: true, customerId: true },
  })
  if (!ro?.customerId || !(await onFile(ro.customerId))) return { ok: false, message: MISS }
  return { ok: true, message: '', repair: await repairView(db, ro.id) }
}

async function repairView(db: ReturnType<typeof storefrontDb>, id: string): Promise<RepairView> {
  const ro = await db.repairOrder.findUniqueOrThrow({
    where: { id },
    select: { id: true, roNumber: true, status: true, shop: { select: { name: true, phone: true } }, vehicle: { select: { year: true, make: true, model: true } } },
  })

  const inspection = await db.inspection.findFirst({
    where: { repairOrderId: ro.id, completedAt: { not: null } }, orderBy: { completedAt: 'desc' }, select: { results: { select: { condition: true } } },
  })
  const count = (c: string) => inspection?.results.filter(r => r.condition === c).length ?? 0

  const estimate = await db.estimateVersion.findFirst({ where: { repairOrderId: ro.id, status: 'sent' }, orderBy: { versionNumber: 'desc' }, select: { id: true, reference: true, totalMinor: true, includedJobIds: true } })
  const jobIds = Array.isArray(estimate?.includedJobIds) ? (estimate!.includedJobIds as string[]) : []
  const jobs = jobIds.length ? await db.job.findMany({ where: { id: { in: jobIds }, repairOrderId: ro.id }, orderBy: { number: 'asc' }, select: { number: true, title: true, totalMinor: true, status: true } }) : []
  const waiting = estimate ? await db.authorizationRequest.findFirst({ where: { estimateVersionId: estimate.id, status: { in: ['created', 'delivered', 'viewed'] }, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' }, select: { contactLabel: true } }) : null
  const invoices = await db.invoice.findMany({ where: { repairOrderId: ro.id, status: { notIn: ['draft', 'void', 'voided'] } }, select: { balanceMinor: true } })
  const balance = invoices.reduce((n, i) => n + i.balanceMinor, 0n)

  return {
      roNumber: ro.roNumber, vehicle: [ro.vehicle?.year, ro.vehicle?.make, ro.vehicle?.model].filter(Boolean).join(' '), status: ro.status,
      shopName: ro.shop?.name ?? '', shopPhone: showPhone(ro.shop?.phone),
      inspection: inspection ? { red: count('red'), yellow: count('yellow'), green: count('green') } : null,
      estimate: estimate ? { reference: estimate.reference, totalMinor: estimate.totalMinor.toString(), jobs: jobs.map(j => ({ number: j.number, title: j.title, totalMinor: j.totalMinor.toString(), status: j.status })) } : null,
      approvalSentTo: waiting ? waiting.contactLabel || 'your phone' : null,
      balanceMinor: invoices.length && balance > 0n ? balance.toString() : null,
      paid: invoices.length > 0 && balance <= 0n,
  }
}
