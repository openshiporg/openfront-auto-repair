import { keystoneContext } from '@/features/keystone/context'
import { getInvoicePdf } from '@/features/keystone/public/handlers'

export const dynamic = 'force-dynamic'

/** The customer's own copy of the invoice, opened from the invoice link. */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  return getInvoicePdf(keystoneContext.sudo().prisma, request, (await params).token)
}
