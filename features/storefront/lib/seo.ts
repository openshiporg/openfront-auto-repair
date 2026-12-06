import type { Storefront, StoreService } from './data'

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const dollars = (minor: string) => (Number(minor) / 100).toFixed(2)

/** A service as a schema.org offer: its name, what is done, and the starting price when the shop has one. */
function offer(service: StoreService, origin: string) {
  return {
    '@type': 'Offer',
    url: `${origin}/services/${service.slug}`,
    itemOffered: { '@type': 'Service', name: service.name, ...(service.description ? { description: service.description } : {}) },
    ...(service.priceMinor !== null ? { priceSpecification: { '@type': 'PriceSpecification', minPrice: dollars(service.priceMinor), priceCurrency: 'USD', valueAddedTaxIncluded: false } } : {}),
  }
}

/**
 * The shop as schema.org AutoRepair, for search engines and maps: name, address, phone, opening hours and
 * the services with their starting prices. Every value is the shop's own record; nothing is written here
 * that the pages do not also show.
 */
export function shopJsonLd(store: Storefront, origin: string, photo: string | null) {
  const { shop } = store
  return {
    '@context': 'https://schema.org',
    '@type': 'AutoRepair',
    '@id': `${origin}/#shop`,
    name: shop.name,
    url: `${origin}/`,
    ...(photo ? { image: `${origin}${photo}` } : {}),
    ...(shop.phoneE164 ? { telephone: shop.phoneE164 } : {}),
    address: { '@type': 'PostalAddress', streetAddress: shop.addressLine1, addressLocality: shop.city, ...(shop.region ? { addressRegion: shop.region } : {}), ...(shop.postalCode ? { postalCode: shop.postalCode } : {}), addressCountry: 'US' },
    openingHoursSpecification: shop.weekly.map(d => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: DAYS[d.dow], opens: d.open, closes: d.close })),
    ...(store.services.length ? { hasOfferCatalog: { '@type': 'OfferCatalog', name: 'Services and prices', itemListElement: store.services.map(s => offer(s, origin)) } } : {}),
  }
}

/** One service page: the service, who does it, and its starting price. */
export function serviceJsonLd(store: Storefront, service: StoreService, origin: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: service.name,
    ...(service.description ? { description: service.description } : {}),
    url: `${origin}/services/${service.slug}`,
    provider: { '@id': `${origin}/#shop` },
    areaServed: store.shop.city,
    ...(service.priceMinor !== null ? { offers: { '@type': 'Offer', priceCurrency: 'USD', priceSpecification: { '@type': 'PriceSpecification', minPrice: dollars(service.priceMinor), priceCurrency: 'USD', valueAddedTaxIncluded: false } } } : {}),
  }
}

/** Safe to place inside a script tag: a "<" in shop text cannot close the tag. */
export const jsonLdText = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c')

/** What a search result or a shared link says under a service's name. */
export function serviceDescription(store: Storefront, service: StoreService) {
  const price = service.price ? (service.priceMinor === '0' ? 'Free' : `From ${service.price}`) : ''
  const lead = [service.name, price, service.time ? `about ${service.time}` : ''].filter(Boolean).join(', ')
  return `${lead} at ${store.shop.name}, ${store.shop.city}. ${service.description || 'A written estimate you approve before any work.'}`.slice(0, 300)
}
