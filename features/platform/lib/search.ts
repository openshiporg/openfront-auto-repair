/**
 * What staff type in a search box, turned into list filters. Only stored columns are filtered:
 * a computed field (a vehicle's "label") cannot be, and asking for it fails the whole page.
 */
type Where = Record<string, unknown>;

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).slice(0, 6);
const has = (v: string) => ({ contains: v, mode: 'insensitive' });

/** Vehicles: every word must match the VIN, a plate, the year, make, model or trim, or a current owner's name. */
export function vehicleSearch(text: string): Where {
  const all = words(text.slice(0, 60));
  const active = { status: { equals: 'active' } };
  if (!all.length) return active;
  return {
    ...active,
    AND: all.map(w => ({
      OR: [
        { vin: { contains: w.toUpperCase() } },
        { plates: { some: { plate: { contains: w.toUpperCase().replace(/[^A-Z0-9]/g, '') || w.toUpperCase() } } } },
        { make: has(w) }, { model: has(w) }, { trim: has(w) },
        ...(/^(19|20)\d{2}$/.test(w) ? [{ year: { equals: Number(w) } }] : []),
        { ownerships: { some: { endedAt: null, OR: [{ customer: { displayName: has(w) } }, { businessAccount: { name: has(w) } }] } } },
      ],
    })),
  };
}

/**
 * Customers: a phone number (or its last four digits) finds whoever holds it; anything else is a name, word by word.
 * Phone numbers are stored masked for search (•••-•••-0142), so the match is on the last four digits.
 */
export function customerSearch(text: string): Where {
  const t = text.trim().slice(0, 80);
  const active = { status: { equals: 'active' } };
  if (!t) return active;
  const digits = t.replace(/\D/g, '');
  if (digits.length >= 4 && /^[\d\s().+-]+$/.test(t)) {
    return { ...active, contacts: { some: { kind: { in: ['mobile', 'landline'] }, status: { equals: 'active' }, label: { endsWith: digits.slice(-4) } } } };
  }
  return { ...active, AND: words(t).map(w => ({ OR: [{ displayName: has(w) }, { companyName: has(w) }, { firstName: has(w) }, { lastName: has(w) }] })) };
}
