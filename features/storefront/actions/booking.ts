'use server'

import { systemActor } from '@/features/keystone/lib/actor'
import { normalizeContact } from '@/features/keystone/lib/customers'
import { isDomainError } from '@/features/keystone/lib/errors'
import { bookAppointment, type AppointmentKind } from '@/features/keystone/lib/scheduling'
import { runInTransaction } from '@/features/keystone/lib/unitOfWork'
import { openDays, type OpenDay } from '../lib/availability'
import { getStorefront, pickService, storefrontDb, type Storefront } from '../lib/data'
import { dateTimeAt } from '../lib/format'
import { caller, limited } from '../lib/guard'

/*
 * Online booking. The appointment is written by the same scheduling code the front counter uses
 * (bookAppointment: opening hours, booking rules and capacity under the day's lock), with the
 * source "storefront_api". It arrives as a request with the caller's name, phone and vehicle;
 * the shop matches it to a customer record and confirms it.
 */

const CUSTOMER = systemActor('storefront')
function bookingChoice(store: Storefront, shopId: string, kind: string, slug: string) {
  const shop = store.shops.find(s => s.id === shopId)
  if (!shop || (kind !== 'waiter' && kind !== 'drop_off')) return null
  const service = pickService(store, slug)
  if (slug && (!service?.bookable || (service.shopId !== null && service.shopId !== shop.id))) return null
  return { shop, service, kind: kind as 'waiter' | 'drop_off' }
}

export type BookingState = {
  ok: boolean
  message: string
  field?: string
  /** Every field that needs fixing, so the form can show them together. */
  errors?: Record<string, string>
  booked?: { reference: string; when: string; shopName: string; shopPhone: string; service: string; kind: AppointmentKind; vehicle: string }
}

export async function loadOpenDays(input: { shopId: string; kind: string; serviceSlug: string }): Promise<OpenDay[]> {
  const store = await getStorefront()
  const choice = store && bookingChoice(store, input.shopId, input.kind, input.serviceSlug)
  if (!choice) return []
  const { shop, service, kind } = choice
  const { ip } = await caller()
  if (limited('open-times', ip, 60)) return []
  return openDays({ shopId: shop.id, kind, centiHours: service?.centiHours ?? 100, days: 6 })
}

export async function bookRepair(_previous: BookingState, form: FormData): Promise<BookingState> {
  const value = (name: string) => String(form.get(name) ?? '').trim()
  const store = await getStorefront()
  if (!store) return { ok: false, message: 'Online booking is not open yet. Please call the shop.' }
  const { ip } = await caller()
  if (limited('book', ip, 6)) return { ok: false, message: 'Too many tries. Wait a minute and try again, or call the shop.' }

  const choice = bookingChoice(store, value('shopId'), value('kind'), value('service'))
  if (!choice) return { ok: false, message: 'This shop or service is unavailable for that visit. Refresh and choose again.' }
  const { shop, service, kind } = choice
  const name = value('name').slice(0, 120)
  const vehicle = value('vehicle').slice(0, 120)
  const concern = value('concern').slice(0, 2000)
  const startsAt = new Date(value('startsAt'))

  // Everything wrong is reported in one go, so the customer fixes the form once.
  const errors: Record<string, string> = {}
  if (!vehicle) errors.vehicle = 'Tell us the vehicle: year, make and model, or the licence plate.'
  if (!service && !concern) errors.service = 'Choose a service, or describe what the vehicle needs.'
  if (Number.isNaN(startsAt.getTime())) errors.startsAt = 'Choose a time.'
  if (!name) errors.name = 'Enter your name.'
  let phone = ''
  try {
    phone = normalizeContact('mobile', value('phone'))
  } catch {
    errors.phone = 'Enter a phone number we can reach you on: 10 digits.'
  }
  const wrong = Object.keys(errors)
  if (wrong.length) return { ok: false, field: wrong[0], errors, message: wrong.length === 1 ? errors[wrong[0]] : `${wrong.length} things need fixing before we can book. They are marked above.` }

  try {
    const made = await runInTransaction(storefrontDb(), uow => bookAppointment(uow, CUSTOMER, {
      shopId: shop.id, startsAt, kind, estimatedCentiHours: service?.centiHours ?? 100,
      lead: { name, phone, vehicle }, concernText: concern, requestedServices: service ? [service.name] : [], source: 'storefront_api',
    }), { actorKind: 'system' })
    return {
      ok: true, message: 'Your appointment request is in.',
      booked: { reference: made.reference, when: dateTimeAt(startsAt, shop.timeZone), shopName: shop.name, shopPhone: shop.phone, service: service?.name ?? 'Described below', kind, vehicle },
    }
  } catch (error) {
    if (isDomainError(error)) return { ok: false, field: 'startsAt', message: error.message }
    console.error('[storefront] booking failed')
    return { ok: false, message: `Something went wrong and the appointment was not booked. Please try again or call ${shop.name}${shop.phone ? ` on ${shop.phone}` : ''}.` }
  }
}
