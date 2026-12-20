import { ServicePage } from '@/features/storefront/screens/InfoPages'
import { getStorefront, shopPhoto } from '@/features/storefront/lib/data'
import { serviceDescription } from '@/features/storefront/lib/seo'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const store = await getStorefront()
  const service = store?.services.find(s => s.slug === slug)
  if (!store || !service) return { title: 'Service' }
  const description = serviceDescription(store, service)
  const title = `${service.name} · ${store.shop.name}`
  const photo = shopPhoto('bay.jpg')
  return {
    title: service.name,
    description,
    alternates: { canonical: `/services/${service.slug}` },
    openGraph: { type: 'website', siteName: store.shop.name, title, description, url: `/services/${service.slug}`, ...(photo ? { images: [{ url: photo }] } : {}) },
    twitter: { card: photo ? 'summary_large_image' : 'summary', title, description, ...(photo ? { images: [photo] } : {}) },
  }
}

export default async function Page({ params, searchParams }: {
  params: Promise<{ slug: string }>
  searchParams?: Promise<{ from?: string | string[] }>
}) {
  return <ServicePage slug={(await params).slug} fromCatalog={(await searchParams)?.from === 'services'} />
}
