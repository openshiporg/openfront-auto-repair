export type DayHours = { dow: number; open: string; close: string };
export type ShopContactInput = { shopId: string; addressLine1: string; addressLine2: string; city: string; region: string; postalCode: string; phone: string; email: string; hours: DayHours[] };

const clean = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "(916) 555-0142" → "+19165550142". US numbers; a number already written with + is kept as its digits. Empty stays empty; anything else is refused (null). */
export function toE164(text: string): string | null {
  const digits = text.replace(/\D/g, '');
  if (!digits) return '';
  if (text.trim().startsWith('+') && digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return null;
}

type Checked =
  | { ok: true; shop: { addressLine1: string; addressLine2: string; city: string; region: string; postalCode: string; phone: string; email: string }; hours: DayHours[] }
  | { ok: false; error: string };

/** What staff typed for a shop, checked and put in the stored form, or the one thing to correct. */
export function checkShopContact(input: ShopContactInput): Checked {
  const phone = toE164(clean(input.phone, 30));
  if (phone === null) return { ok: false, error: 'Enter the phone number with its area code: 10 digits.' };
  const region = clean(input.region, 2).toUpperCase();
  if (region && !/^[A-Z]{2}$/.test(region)) return { ok: false, error: 'Enter the state as two letters, for example CA.' };
  const email = clean(input.email, 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'Enter a full email address, or leave it empty.' };
  const addressLine1 = clean(input.addressLine1, 200);
  const city = clean(input.city, 100);
  if (!addressLine1 || !city) return { ok: false, error: 'Enter the street address and the city.' };

  const hours: DayHours[] = [];
  for (const h of Array.isArray(input.hours) ? input.hours : []) {
    const dow = Number(h?.dow);
    if (!Number.isInteger(dow) || dow < 0 || dow > 6 || hours.some(x => x.dow === dow)) return { ok: false, error: 'The opening hours were not understood. Reload the page and try again.' };
    if (!CLOCK.test(String(h.open)) || !CLOCK.test(String(h.close))) return { ok: false, error: `Enter both an opening and a closing time for ${DAY[dow]}, or mark it closed.` };
    if (h.close <= h.open) return { ok: false, error: `${DAY[dow]} closes before it opens. Check the two times.` };
    hours.push({ dow, open: h.open, close: h.close });
  }
  hours.sort((a, b) => a.dow - b.dow);
  return { ok: true, shop: { addressLine1, addressLine2: clean(input.addressLine2, 200), city, region, postalCode: clean(input.postalCode, 12), phone, email }, hours };
}
