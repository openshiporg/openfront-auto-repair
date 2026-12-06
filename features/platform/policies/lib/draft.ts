/** Staff type dollars, percent, months and miles; the records hold whole cents and exact fractions. Nothing here goes through a float. */

/** "165" or "165.50" → "16550". Null when it is not an amount. */
export function dollarsToMinor(text: string): string | null {
  const m = String(text ?? '').trim().replace(/[$,]/g, '').match(/^(\d{1,7})(?:\.(\d{1,2}))?$/);
  return m ? String(BigInt(m[1]) * 100n + BigInt((m[2] ?? '').padEnd(2, '0') || '0')) : null;
}

/** "16550" → "165.50", for the input box. */
export function minorToDollars(minor: string | number | null | undefined): string {
  const v = BigInt(String(minor ?? '0') || '0');
  return `${v / 100n}.${String(v % 100n).padStart(2, '0')}`;
}

/** "8.75" (percent) → "0.087500" (fraction, six places). Null when it is not a percent from 0 to 100. */
export function percentToFraction(text: string): string | null {
  const m = String(text ?? '').trim().replace(/%$/, '').trim().match(/^(\d{1,3})(?:\.(\d{1,4}))?$/);
  if (!m) return null;
  const scaled = BigInt(m[1]) * 10000n + BigInt((m[2] ?? '').padEnd(4, '0') || '0'); // percent × 10^4 = fraction × 10^6
  if (scaled > 1000000n) return null;
  return `${scaled / 1000000n}.${String(scaled % 1000000n).padStart(6, '0')}`;
}

/** "0.087500" → "8.75", for the input box. */
export function fractionToPercent(fraction: string | null | undefined): string {
  const [whole = '0', frac = ''] = String(fraction ?? '0').split('.');
  const scaled = BigInt(whole || '0') * 1000000n + BigInt(frac.padEnd(6, '0').slice(0, 6) || '0');
  const text = `${scaled / 10000n}.${String(scaled % 10000n).padStart(4, '0')}`;
  return text.replace(/\.?0+$/, '') || '0';
}

/** "24" or "24,000" → 24000. Null when it is not a whole number in range. */
export function wholeNumber(text: string, max: number): number | null {
  const t = String(text ?? '').trim().replace(/,/g, '');
  if (!/^\d{1,9}$/.test(t)) return null;
  const n = Number(t);
  return n <= max ? n : null;
}

/** "2.5" → "2.500000" (a markup multiplier). Null when it is not a number from 1 to 99. */
export function multiplierText(text: string): string | null {
  const m = String(text ?? '').trim().replace(/^[x×]\s*/i, '').match(/^(\d{1,2})(?:\.(\d{1,4}))?$/);
  if (!m || BigInt(m[1]) < 1n) return null;
  return `${m[1]}.${(m[2] ?? '').padEnd(6, '0')}`;
}

/** "2.500000" → "2.5", for the input box. */
export function multiplierInput(value: string | null | undefined): string {
  const t = String(value ?? '').trim();
  return t.includes('.') ? t.replace(/0+$/, '').replace(/\.$/, '') : t;
}

export type RateRow = { id: string; name: string; rate: string; isDefault: boolean };
export type TaxRow = { id: string; name: string; taxable: boolean; percent: string };
export type TermRow = { id: string; name: string; months: string; miles: string };
/** One cost bracket: parts costing up to `upTo` dollars (empty on the last bracket: no upper limit) are sold at cost × `multiplier`. */
export type TierRow = { upTo: string; multiplier: string };
export type FeeRow = { id: string; name: string; unit: 'each' | 'flat' | 'percent'; amount: string; invoiceText: string };
export type ShopPolicyValue = { trustPercent: string; graceMinutes: string; promisedTimeRequired: boolean; orderLimit: string };
export type DraftInput =
  | { kind: 'labor_rates'; versionId: string; notes: string; rows: RateRow[] }
  | { kind: 'tax'; versionId: string; notes: string; rows: TaxRow[] }
  | { kind: 'warranty'; versionId: string; notes: string; rows: TermRow[] }
  | { kind: 'fees'; versionId: string; notes: string; rows: FeeRow[] }
  | { kind: 'parts_matrix'; versionId: string; notes: string; rows: TierRow[]; marginFloor: string }
  | { kind: 'shop_policy'; versionId: string; notes: string; rows: []; value: ShopPolicyValue };

type Update = { where: { id: string }; data: Record<string, unknown> };
/** `updates` change the rows of the version; `version` changes the version record itself. */
export type CheckedDraft = { ok: true; updates: Update[]; version: Record<string, unknown> } | { ok: false; error: string };

/** A draft as typed, checked and turned into record updates, or the one thing to correct. */
export function checkDraft(input: DraftInput): CheckedDraft {
  const updates: Update[] = [];
  const version: Record<string, unknown> = {};
  if (input.kind === 'shop_policy') {
    const v = input.value;
    const six = percentToFraction(v?.trustPercent ?? '');
    if (six === null || !six.endsWith('00')) return { ok: false, error: 'Enter the diagnosis confidence as a percent from 0 to 100, for example 70.' };
    const grace = wholeNumber(v.graceMinutes, 240);
    if (grace === null) return { ok: false, error: 'Enter the no-show wait in whole minutes, at most 240.' };
    const limit = dollarsToMinor(v.orderLimit || '0');
    if (limit === null) return { ok: false, error: 'Enter the assistant order limit in dollars, or 0 for never.' };
    return { ok: true, updates, version: { diagnosisTrustThreshold: six.slice(0, -2), noShowGraceMinutes: grace, promisedTimeRequired: Boolean(v.promisedTimeRequired), agentOrderLimitMinor: limit } };
  }
  if (!Array.isArray(input.rows) || !input.rows.length) return { ok: false, error: 'This draft has no rows to save.' };
  if (input.kind === 'parts_matrix') {
    const floor = percentToFraction(input.marginFloor);
    if (floor === null || floor === '1.000000') return { ok: false, error: 'Enter the lowest allowed margin as a percent below 100, for example 30.' };
    const tiers: { minCostMinor: string; maxCostMinor: string | null; multiplier: string }[] = [];
    let from = '0';
    for (const [i, r] of input.rows.entries()) {
      const last = i === input.rows.length - 1;
      const multiplier = multiplierText(r.multiplier);
      if (multiplier === null) return { ok: false, error: `Enter the markup for bracket ${i + 1} as a number of 1 or more, for example 2.5.` };
      const top = last ? null : dollarsToMinor(r.upTo);
      if (!last && (top === null || BigInt(top) <= BigInt(from))) return { ok: false, error: `Bracket ${i + 1} must end at a higher cost than it starts. Enter dollars, for example 50.00.` };
      tiers.push({ minCostMinor: from, maxCostMinor: top, multiplier });
      if (top !== null) from = top;
    }
    return { ok: true, updates, version: { tiers, marginFloorPct: floor } };
  }
  if (input.kind === 'labor_rates') {
    if (input.rows.filter(r => r.isDefault).length !== 1) return { ok: false, error: 'Choose exactly one rate as the default.' };
    for (const r of input.rows) {
      const name = String(r.name ?? '').trim().slice(0, 80);
      if (!name) return { ok: false, error: 'Every rate needs a name.' };
      const rateMinor = dollarsToMinor(r.rate);
      if (rateMinor === null || rateMinor === '0') return { ok: false, error: `Enter the hourly rate for ${name} in dollars, for example 165.00.` };
      updates.push({ where: { id: r.id }, data: { name, rateMinor, isDefault: Boolean(r.isDefault) } });
    }
  } else if (input.kind === 'tax') {
    for (const r of input.rows) {
      const rate = r.taxable ? percentToFraction(r.percent) : '0.000000';
      if (rate === null) return { ok: false, error: `Enter the tax rate for ${r.name} as a percent, for example 8.75.` };
      updates.push({ where: { id: r.id }, data: { taxable: Boolean(r.taxable), rate } });
    }
  } else if (input.kind === 'warranty') {
    for (const r of input.rows) {
      const name = String(r.name ?? '').trim().slice(0, 120);
      if (!name) return { ok: false, error: 'Every warranty term needs a name.' };
      const months = wholeNumber(r.months, 600);
      const miles = wholeNumber(r.miles, 1000000);
      if (months === null || miles === null) return { ok: false, error: `Enter months and miles for ${name} as whole numbers.` };
      updates.push({ where: { id: r.id }, data: { name, months, miles } });
    }
  } else if (input.kind === 'fees') {
    for (const r of input.rows) {
      const invoiceText = String(r.invoiceText ?? '').trim().slice(0, 200);
      if (!invoiceText) return { ok: false, error: 'Every fee needs the words printed on the invoice.' };
      if (r.unit === 'percent') {
        const percent = percentToFraction(r.amount);
        if (percent === null) return { ok: false, error: `Enter ${invoiceText} as a percent, for example 3.5.` };
        updates.push({ where: { id: r.id }, data: { invoiceText, percent } });
      } else {
        const amount = dollarsToMinor(r.amount);
        if (amount === null) return { ok: false, error: `Enter ${invoiceText} in dollars, for example 1.75.` };
        updates.push({ where: { id: r.id }, data: { invoiceText, [r.unit === 'each' ? 'perUnitMinor' : 'flatMinor']: amount } });
      }
    }
  } else return { ok: false, error: 'This kind of policy is not edited here.' };
  if (new Set(updates.map(u => u.where.id)).size !== updates.length || updates.some(u => !u.where.id)) return { ok: false, error: 'The rows were not understood. Reload the page and try again.' };
  return { ok: true, updates, version };
}
