import { zonedDate } from '../../../lib/zonedTime'

/**
 * Where an invoice stands for collections. The due day is a day on the shop's own calendar: the
 * invoice is owed through the end of that day there, so "due on receipt" is never overdue on the day it is made.
 */
export function arStageOf(item: { status: string; balanceMinor: bigint | string | number | null; dueDate: Date | string | null }, timeZone: string | null | undefined, now: Date | number = Date.now()) {
  if (item.status === 'paid' || item.status === 'credited' || BigInt(item.balanceMinor ?? 0) <= 0n) return 'settled'
  if (!item.dueDate) return 'current'
  const today = zonedDate(timeZone || 'America/Los_Angeles', now)
  const due = new Date(item.dueDate).toISOString().slice(0, 10)
  const days = Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
  return days < 0 ? 'overdue' : days <= 3 ? 'due_soon' : 'current'
}
