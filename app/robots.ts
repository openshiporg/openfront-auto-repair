import type { MetadataRoute } from 'next'
import { headers } from 'next/headers'

/** Search engines may read the public pages; staff screens, APIs and the private customer links stay out. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const h = await headers()
  const origin = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host') ?? ''}`
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/dashboard', '/api', '/oauth', '/pay/', '/invoices/', '/authorizations/', '/inspections/', '/portal/', '/fleet/'] }],
    sitemap: `${origin}/sitemap.xml`,
  }
}
