import Link from 'next/link';
import { q, orgTimeZone } from '../../lib/server';
import { when, label } from '../../lib/format';
import { Page, Row, Empty, Meta, Section, Status } from '../../components/ui';
import { CheckInForm } from './CheckInForm';
import { ActionButton, pillClass } from '../../components/ActionButton';

type Appointment = {
  id: string; reference: string; startsAt: string; kind: string; status: string; concernText: string; requestedServices: string[] | null;
  shop: { id: string; code: string; name: string; timeZone: string } | null;
  customer: { id: string; displayName: string; contacts: { id: string; kind: string; label: string }[] } | null;
  vehicle: { id: string; label: string; vin: string; lastOdometer: number | null; lastOdometerUnit: string; recallChecks: { campaignCount: number; parkItAny: boolean }[] } | null;
  checkIn?: { id: string; reference: string; recallWarning: { count: number; doNotDrive: boolean } | null; repairOrder: { id: string; roNumber: string } | null } | null;
};
type Law = { requireOdometerIn: boolean; requireSignedWorkOrder: boolean; replacedPartsOfferRequired: boolean; replacedPartsOfferText: string; requiredNotices: { key: string; text: string; where: string }[] | null; pack: { code: string; name: string; verified: boolean } | null };

const APPOINTMENT = `id reference startsAt kind status concernText requestedServices shop { id code name timeZone } customer { id displayName contacts(where: { status: { equals: "active" } }, orderBy: { isPrimary: desc }) { id kind label } }
  vehicle { id label vin lastOdometer lastOdometerUnit recallChecks(orderBy: { checkedAt: desc }, take: 1) { campaignCount parkItAny } }`;

/**
 * The in-shop tablet check-in (a staff screen, not a customer page): concerns in the customer's words,
 * odometer in, a promised time and the customer's signature on the work order with the state's wording.
 */
export default async function CheckInPage({ searchParams }: { searchParams?: Promise<{ appointment?: string }> }) {
  const params = (await searchParams) ?? {};
  const tz = await orgTimeZone();
  const since = new Date(Date.now() - 12 * 3_600_000).toISOString();
  const until = new Date(Date.now() + 4 * 86_400_000).toISOString();
  const data = await q<{ due: Appointment[]; selected?: Appointment | null; recent: { id: string; reference: string; at: string; signerName: string; signedAt: string | null; shop: { name: string } | null; customer: { displayName: string } | null; vehicle: { label: string } | null; recallWarning: { count: number; doNotDrive: boolean } | null }[] }>(`query(${params.appointment ? '$id: ID!, ' : ''}$since: DateTime!, $until: DateTime!) {
    due: appointments(where: { status: { in: ["requested", "confirmed"] }, startsAt: { gte: $since, lte: $until }, customer: { id: { not: null } } }, orderBy: { startsAt: asc }, take: 30) { ${APPOINTMENT} }
    ${params.appointment ? `selected: appointment(where: { id: $id }) { ${APPOINTMENT} checkIn { id reference recallWarning repairOrder { id roNumber } } }` : ''}
    recent: checkIns(orderBy: { at: desc }, take: 8) { id reference at signerName signedAt shop { name } customer { displayName } vehicle { label } recallWarning }
  }`, { ...(params.appointment ? { id: params.appointment } : {}), since, until });

  const a = data.selected && ['requested', 'confirmed'].includes(data.selected.status) ? data.selected : null;
  // Just checked in: the page reloads after the save, so the confirmation is shown from the record, not from the form.
  const arrived = !a && data.selected?.status === 'arrived' && data.selected.checkIn ? data.selected : null;
  let law: Law | null = null;
  if (a?.shop) {
    const l = await q<{ shop: { jurisdictionPolicy: Law | null } | null }>(`query($id: ID!) { shop(where: { id: $id }) { jurisdictionPolicy { requireOdometerIn requireSignedWorkOrder replacedPartsOfferRequired replacedPartsOfferText requiredNotices pack { code name verified } } } }`, { id: a.shop.id });
    law = l.shop?.jurisdictionPolicy ?? null;
  }

  return (
    <Page title="Check-in">
      {a && a.customer && a.vehicle && a.shop ? (
        <Section title={`${a.reference} · ${a.shop.name}`} aside={<Link href="/dashboard/platform/check-in" className="inline-flex min-h-11 items-center text-xs underline md:min-h-0">Back to the list</Link>}>
          {law?.pack && !law.pack.verified ? (
            <div role="note" className="rounded-lg border border-amber-500/60 bg-amber-500/5 p-3 text-sm">
              The {law.pack.name} rules are a draft that has not been checked against the regulations. Check the work-order wording with the state before relying on it.
            </div>
          ) : null}
          <CheckInForm
            appointment={{ id: a.id, shopId: a.shop.id, customerId: a.customer.id, customerName: a.customer.displayName, vehicleId: a.vehicle.id, vehicleLabel: a.vehicle.label, vin: a.vehicle.vin, lastOdometer: a.vehicle.lastOdometer, unit: a.vehicle.lastOdometerUnit || 'mi', concern: a.concernText, services: a.requestedServices ?? [], waiter: a.kind === 'waiter', contacts: a.customer.contacts.filter(c => c.kind !== 'landline').map(c => ({ id: c.id, channel: c.kind === 'email' ? 'email' : 'sms', label: c.kind === 'email' ? 'Email' : 'Text messages' })), timeZone: a.shop.timeZone, recall: a.vehicle.recallChecks[0] ?? null }}
            law={{ requireOdometerIn: law?.requireOdometerIn ?? true, requireSignedWorkOrder: law?.requireSignedWorkOrder ?? true, notices: (law?.requiredNotices ?? []).filter(n => n.where === 'work_order').map(n => n.text), replacedPartsOfferText: law?.replacedPartsOfferRequired ? law.replacedPartsOfferText : '' }}
          />
        </Section>
      ) : arrived?.checkIn ? (
        <Section title={`${arrived.reference} · ${arrived.shop?.name ?? ''}`}>
          <div className="space-y-3 rounded-lg border p-4" role="status">
            <p className="text-lg font-semibold">Checked in: {arrived.checkIn.reference}</p>
            <p className="text-sm">{arrived.customer?.displayName} · {arrived.vehicle?.label}. The signed work order is stored with the check-in.</p>
            {arrived.checkIn.recallWarning ? <p className={`text-sm font-medium ${arrived.checkIn.recallWarning.doNotDrive ? 'text-red-600' : 'text-amber-600'}`}>Tell the customer: {arrived.checkIn.recallWarning.count} possible recall{arrived.checkIn.recallWarning.count === 1 ? '' : 's'} on this vehicle{arrived.checkIn.recallWarning.doNotDrive ? ', including one that says do not drive or park outside' : ''}.</p> : null}
            <div className="flex flex-wrap gap-2">
              {arrived.checkIn.repairOrder
                ? <Link className={pillClass} href={`/dashboard/platform/repair-orders/${arrived.checkIn.repairOrder.id}`}>Go to {arrived.checkIn.repairOrder.roNumber}</Link>
                : <ActionButton op="openShopRepairOrder" vars={{ input: { checkInId: arrived.checkIn.id } }} goTo="/dashboard/platform/repair-orders/{id}" className="bg-primary text-primary-foreground">Open repair order</ActionButton>}
              <Link className={pillClass} href="/dashboard/platform/check-in">Next customer</Link>
            </div>
          </div>
        </Section>
      ) : (
        <Section title="Due in (the next 4 days)">
          {data.due.length ? data.due.map(x => (
            <Row key={x.id}>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{x.customer?.displayName}</span>
                  <span className="font-mono text-xs text-muted-foreground">{x.shop?.name} · {x.reference}</span>
                  {x.vehicle?.recallChecks[0]?.parkItAny ? <span className="font-mono text-xs text-red-600">RECALL: PARK OUTSIDE</span> : x.vehicle?.recallChecks[0]?.campaignCount ? <span className="font-mono text-xs text-amber-600">{x.vehicle.recallChecks[0].campaignCount} recalls</span> : null}
                </div>
                <Meta>{when(x.startsAt, x.shop?.timeZone ?? tz)} · {label(x.kind)} · {x.vehicle?.label ?? 'vehicle not chosen'}</Meta>
              </div>
              <div className="flex items-center gap-3">
                <Status value={x.status} />
                {x.vehicle ? <Link className="inline-flex h-8 max-md:h-11 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground" href={`/dashboard/platform/check-in?appointment=${x.id}`}>Check in</Link> : <Meta>Add the vehicle on the Schedule first</Meta>}
              </div>
            </Row>
          )) : <Empty>Nobody is due in. Book from the Schedule.</Empty>}
        </Section>
      )}

      <Section title="Recent check-ins">
        {data.recent.length ? data.recent.map(c => (
          <Row key={c.id}>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-sm">{c.reference}</span><span className="font-medium">{c.customer?.displayName}</span></div>
              <Meta>{c.vehicle?.label} · {when(c.at, tz)} · {c.signedAt ? `signed by ${c.signerName}` : 'not signed'}</Meta>
            </div>
            {c.recallWarning ? <span className={`font-mono text-xs ${c.recallWarning.doNotDrive ? 'text-red-600' : 'text-amber-600'}`}>{c.recallWarning.count} recall{c.recallWarning.count === 1 ? '' : 's'} flagged</span> : <Meta>No recall flags</Meta>}
          </Row>
        )) : <Empty>No check-ins yet.</Empty>}
      </Section>
    </Page>
  );
}
