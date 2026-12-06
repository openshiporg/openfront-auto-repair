import { headers } from 'next/headers'

/** The address the visitor used to reach the site (behind the proxy), e.g. https://shop.example. */
export async function siteOrigin() {
  const h = await headers()
  return `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost'}`
}
