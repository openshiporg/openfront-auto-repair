import type { Metadata } from 'next'
import localFont from 'next/font/local'
import '@/features/storefront/storefront.css'
import { Footer, Header } from '@/features/storefront/components/Shell'
import { getStorefront, shopPhoto } from '@/features/storefront/lib/data'
import { siteOrigin } from '@/features/storefront/lib/origin'
import { jsonLdText, shopJsonLd } from '@/features/storefront/lib/seo'

// Self-hosted (latin, variable weight, SIL OFL) so a build never depends on reaching Google Fonts.
const display = localFont({ src: '../fonts/tektur.woff2', weight: '400 700', variable: '--font-sf-display', display: 'swap' })
const body = localFont({ src: '../fonts/noto-sans.woff2', weight: '300 700', variable: '--font-sf-body', display: 'swap' })
const mono = localFont({ src: '../fonts/share-tech-mono.woff2', weight: '400', variable: '--font-sf-mono', display: 'swap' })

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const store = await getStorefront()
  if (!store) return {}
  const { shop } = store
  const title = `${shop.name}: auto repair in ${shop.city}`
  const description = `Book a repair at ${shop.name}, ${shop.addressLine1}, ${shop.cityLine}. Digital inspections, written estimates you approve job by job${store.warranty ? `, ${store.warranty} warranty` : ''}.`
  const photo = shopPhoto('bay.jpg')
  return {
    metadataBase: new URL(await siteOrigin()),
    title: { default: title, template: `%s · ${shop.name}` },
    description,
    // What a shared link shows in a text message or on social media: the shop's name, what it does and its own photograph.
    openGraph: { type: 'website', siteName: shop.name, title, description, locale: 'en_US', ...(photo ? { images: [{ url: photo }] } : {}) },
    twitter: { card: photo ? 'summary_large_image' : 'summary', title, description, ...(photo ? { images: [photo] } : {}) },
  }
}

export default async function StorefrontLayout({ children }: { children: React.ReactNode }) {
  const store = await getStorefront()
  const shopData = store ? jsonLdText(shopJsonLd(store, await siteOrigin(), shopPhoto('bay.jpg'))) : null
  return (
    <div className={`sf ${display.variable} ${body.variable} ${mono.variable}`}>
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:bg-black focus:px-3 focus:py-2">Skip to the content</a>
      {store ? <Header store={store} /> : null}
      <div id="content">{children}</div>
      {store ? <Footer store={store} /> : null}
      {/* The shop's name, address, hours and prices in the form search engines and maps read. */}
      {shopData ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: shopData }} /> : null}
    </div>
  )
}
