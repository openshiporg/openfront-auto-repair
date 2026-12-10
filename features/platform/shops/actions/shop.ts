'use server';

import { revalidatePath } from 'next/cache';
import { keystoneClient } from '@/features/dashboard/lib/keystoneClient';

import { checkShopContact, checkShopRegistrations, type ShopContactInput, type ShopRegistrationsInput } from '../lib/contact';

type Done = { ok: true } | { ok: false; error: string };

/**
 * Where the shop is, how to reach it and when it is open. The website, the booking times and the printed
 * estimates and invoices all read these. The server checks the permission (canManageShops) on both writes,
 * and both are audited.
 */
export async function saveShopContact(input: ShopContactInput): Promise<Done> {
  const checked = checkShopContact(input);
  if (!checked.ok) return checked;
  const { shop: shopData, hours } = checked;

  const now = await keystoneClient<{ shop: { calendar: { id: string } | null } | null }>(`query($id: ID!) { shop(where: { id: $id }) { calendar { id } } }`, { id: input.shopId });
  if (!now.success || !now.data?.shop) return { ok: false, error: now.error || 'Shop not found.' };
  const calendarId = now.data.shop.calendar?.id;
  if (!calendarId) return { ok: false, error: 'This shop has no calendar yet. Finish the shop setup first.' };

  const shop = await keystoneClient(
    `mutation($id: ID!, $data: ShopUpdateInput!) { updateShop(where: { id: $id }, data: $data) { id } }`,
    { id: input.shopId, data: shopData },
  );
  if (!shop.success) return { ok: false, error: shop.error || 'The shop was not saved.' };
  const calendar = await keystoneClient(
    `mutation($id: ID!, $data: ShopCalendarUpdateInput!) { updateShopCalendar(where: { id: $id }, data: $data) { id } }`,
    { id: calendarId, data: { weeklyHours: hours } },
  );
  if (!calendar.success) return { ok: false, error: `The address and phone were saved, but the opening hours were not: ${calendar.error || 'try again.'}` };

  for (const p of ['/dashboard/platform/shops', '/dashboard/platform/schedule', '/', '/about', '/book', '/services', '/prices']) revalidatePath(p);
  return { ok: true };
}

/** The registration numbers printed on estimates and invoices. Needs canManageShops on the server; audited like every shop edit. */
export async function saveShopRegistrations(input: ShopRegistrationsInput): Promise<Done> {
  const now = await keystoneClient<{ shop: { registrations: Record<string, unknown> | null } | null }>(`query($id: ID!) { shop(where: { id: $id }) { registrations } }`, { id: input.shopId });
  if (!now.success || !now.data?.shop) return { ok: false, error: now.error || 'Shop not found.' };
  const checked = checkShopRegistrations(input, now.data.shop.registrations);
  if (!checked.ok) return checked;
  const saved = await keystoneClient(
    `mutation($id: ID!, $data: ShopUpdateInput!) { updateShop(where: { id: $id }, data: $data) { id } }`,
    { id: input.shopId, data: { registrations: checked.registrations } },
  );
  if (!saved.success) return { ok: false, error: saved.error || 'The numbers were not saved.' };
  for (const p of ['/dashboard/platform/shops', '/dashboard/platform/website', '/', '/about']) revalidatePath(p);
  return { ok: true };
}
