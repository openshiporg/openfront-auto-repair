import type { MetadataRoute } from 'next'
import { siteOrigin } from '@/features/storefront/lib/origin'

/** Search engines may read the public pages; staff screens, APIs and the private customer links stay out. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = await siteOrigin()
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/dashboard', '/api', '/oauth', '/pay/', '/invoices/', '/authorizations/', '/inspections/', '/portal/', '/fleet/'] }],
    sitemap: `${origin}/sitemap.xml`,
  }
}
