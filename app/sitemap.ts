import type { MetadataRoute } from 'next'
import { siteOrigin } from '@/features/storefront/lib/origin'
import { getStorefront } from '@/features/storefront/lib/data'

export const dynamic = 'force-dynamic'

/** The public pages of the shop's website, with one entry per service the shop lists. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = await siteOrigin()
  const store = await getStorefront()
  const paths = ['/', '/book', '/services', '/prices', '/check', '/fleet', '/about', ...(store?.services ?? []).map(s => `/services/${s.slug}`)]
  return paths.map(path => ({ url: `${origin}${path}` }))
}
