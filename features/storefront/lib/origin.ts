import { headers } from 'next/headers'
import { originFromHeaders } from '@/features/keystone/mcp-oauth/core'

/**
 * The address the visitor used to reach the site, e.g. https://shop.example: APP_URL when set,
 * else the Host header. X-Forwarded-* is never read, because any caller can send it.
 */
export async function siteOrigin() {
  return originFromHeaders(await headers()) ?? 'http://localhost'
}
