import { describe, expect, it } from 'vitest'
import { checkShopContact, checkShopRegistrations, toE164 } from './contact'

const base = { shopId: 's', addressLine1: ' 2215 Northgate Blvd ', addressLine2: '', city: 'Sacramento', region: 'ca', postalCode: '95833', phone: '(916) 555-0142', email: '', hours: [{ dow: 6, open: '08:00', close: '16:00' }, { dow: 1, open: '07:30', close: '18:00' }] }

describe('shop contact form', () => {
  it('stores the phone as +1 and ten digits', () => {
    expect(toE164('(916) 555-0142')).toBe('+19165550142')
    expect(toE164('1 916 555 0142')).toBe('+19165550142')
    expect(toE164('+44 20 7946 0958')).toBe('+442079460958')
    expect(toE164('')).toBe('')
    expect(toE164('555-0142')).toBeNull()
  })
  it('trims, upper-cases the state and sorts the days', () => {
    const r = checkShopContact(base)
    expect(r).toEqual({ ok: true, shop: { addressLine1: '2215 Northgate Blvd', addressLine2: '', city: 'Sacramento', region: 'CA', postalCode: '95833', phone: '+19165550142', email: '' }, hours: [{ dow: 1, open: '07:30', close: '18:00' }, { dow: 6, open: '08:00', close: '16:00' }] })
  })
  it('names the day whose hours are wrong', () => {
    expect(checkShopContact({ ...base, hours: [{ dow: 2, open: '18:00', close: '07:30' }] })).toEqual({ ok: false, error: 'Tuesday closes before it opens. Check the two times.' })
    expect(checkShopContact({ ...base, hours: [{ dow: 3, open: '', close: '17:00' }] })).toEqual({ ok: false, error: 'Enter both an opening and a closing time for Wednesday, or mark it closed.' })
    expect(checkShopContact({ ...base, hours: [{ dow: 1, open: '08:00', close: '17:00' }, { dow: 1, open: '09:00', close: '17:00' }] }).ok).toBe(false)
  })
  it('refuses a short phone, a bad state, a bad email and a missing address', () => {
    expect(checkShopContact({ ...base, phone: '555-0142' }).ok).toBe(false)
    expect(checkShopContact({ ...base, region: 'C1' }).ok).toBe(false)
    expect(checkShopContact({ ...base, email: 'front desk' }).ok).toBe(false)
    expect(checkShopContact({ ...base, addressLine1: ' ' }).ok).toBe(false)
  })
  it('accepts a shop closed every day', () => {
    expect(checkShopContact({ ...base, hours: [] })).toMatchObject({ ok: true, hours: [] })
  })
})

describe('shop registration numbers', () => {
  const typed = { shopId: 's', barArd: ' ARD 00296814 ', epaId: '', sellerPermit: '', tireFeeAccount: '' }
  const now = new Date('2026-12-10T01:00:00Z')
  it('keeps other stored keys, trims, and stores an empty number as empty', () => {
    expect(checkShopRegistrations(typed, { barArd: 'ARD 00296814', epaId: 'CAR000000000', other: ['x'] }, now))
      .toEqual({ ok: true, registrations: { barArd: 'ARD 00296814', epaId: '', sellerPermit: '', tireFeeAccount: '', other: ['x'] } })
  })
  it('notes when the dealer registration was typed by staff, so the website may show it', () => {
    expect(checkShopRegistrations({ ...typed, barArd: 'ARD 00311207' }, { barArd: 'ARD 00296814' }, now)).toMatchObject({ ok: true, registrations: { barArd: 'ARD 00311207', barArdSavedAt: '2026-12-10T01:00:00.000Z' } })
    expect(checkShopRegistrations({ ...typed, barArd: '' }, { barArd: 'ARD 00296814', barArdSavedAt: 'x' }, now)).toMatchObject({ ok: true, registrations: { barArd: '', barArdSavedAt: null } })
  })
  it('refuses a number that is only zeros or has XX in it', () => {
    expect(checkShopRegistrations({ ...typed, epaId: 'CAR000000000' }, {}, now)).toEqual({ ok: false, error: 'EPA ID number: "CAR000000000" is not an issued number. Enter the number on your certificate, or leave it empty.' })
    expect(checkShopRegistrations({ ...typed, sellerPermit: 'SR-XX-000-000001' }, {}, now).ok).toBe(false)
    expect(checkShopRegistrations({ ...typed, epaId: 'CAL000412873', sellerPermit: '102-345678' }, {}, now).ok).toBe(true)
  })
})
