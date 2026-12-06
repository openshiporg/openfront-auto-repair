import { describe, expect, it } from 'vitest'
import { jsonLdText, serviceDescription, serviceJsonLd, shopJsonLd } from './seo'
import type { Storefront, StoreService } from './data'

const service: StoreService = { slug: 'oil-syn', name: 'Synthetic oil and filter change', description: 'Drain, new filter, refill.', price: '$207.00', priceMinor: '20700', time: '30 min', centiHours: 50, bookable: true, shopId: 's1', shopName: 'Northgate Auto Care', priceLine: 'From $207.00 (30 min)', covers: [] }
const quote: StoreService = { ...service, slug: 'ac', name: 'A/C repair', price: '', priceMinor: null, time: '', description: '' }
const shop = { id: 's1', code: 'NGA', name: 'Northgate Auto Care', addressLine1: '2215 Northgate Blvd', cityLine: 'Sacramento, CA 95833', city: 'Sacramento', region: 'CA', postalCode: '95833', phone: '(916) 555-0142', phoneHref: 'tel:+19165550142', phoneE164: '+19165550142', timeZone: 'America/Los_Angeles', zone: 'PT', hours: [], weekly: [{ dow: 1, open: '07:30', close: '18:00' }, { dow: 6, open: '08:00', close: '16:00' }], barRegistration: '', tagline: '', about: '' }
const store: Storefront = { shop, otherShops: [], shops: [shop], services: [service, quote], technicians: [], advisors: [], warranty: '24 months / 24,000 miles' }

describe('shop structured data', () => {
  it('carries the address, phone, hours and priced services', () => {
    const ld = shopJsonLd(store, 'https://shop.test', '/storefront/bay.jpg') as any
    expect(ld['@type']).toBe('AutoRepair')
    expect(ld.address).toMatchObject({ streetAddress: '2215 Northgate Blvd', addressLocality: 'Sacramento', addressRegion: 'CA', postalCode: '95833' })
    expect(ld.telephone).toBe('+19165550142')
    expect(ld.image).toBe('https://shop.test/storefront/bay.jpg')
    expect(ld.openingHoursSpecification).toEqual([
      { '@type': 'OpeningHoursSpecification', dayOfWeek: 'Monday', opens: '07:30', closes: '18:00' },
      { '@type': 'OpeningHoursSpecification', dayOfWeek: 'Saturday', opens: '08:00', closes: '16:00' },
    ])
    expect(ld.hasOfferCatalog.itemListElement[0].priceSpecification.minPrice).toBe('207.00')
  })
  it('gives no price to a service the shop has not priced', () => {
    const ld = shopJsonLd(store, 'https://shop.test', null) as any
    expect(ld.hasOfferCatalog.itemListElement[1].priceSpecification).toBeUndefined()
    expect(ld.image).toBeUndefined()
    expect((serviceJsonLd(store, quote, 'https://shop.test') as any).offers).toBeUndefined()
  })
  it('cannot close its script tag', () => {
    expect(jsonLdText({ name: '</script><b>' })).not.toContain('<')
  })
  it('describes a service with its price and time', () => {
    expect(serviceDescription(store, service)).toBe('Synthetic oil and filter change, From $207.00, about 30 min at Northgate Auto Care, Sacramento. Drain, new filter, refill.')
    expect(serviceDescription(store, quote)).toBe('A/C repair at Northgate Auto Care, Sacramento. A written estimate you approve before any work.')
  })
})
