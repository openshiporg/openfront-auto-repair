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

export type RateRow = { id: string; name: string; rate: string; isDefault: boolean };
export type TaxRow = { id: string; name: string; taxable: boolean; percent: string };
export type TermRow = { id: string; name: string; months: string; miles: string };
export type DraftInput =
  | { kind: 'labor_rates'; versionId: string; notes: string; rows: RateRow[] }
  | { kind: 'tax'; versionId: string; notes: string; rows: TaxRow[] }
  | { kind: 'warranty'; versionId: string; notes: string; rows: TermRow[] };

export type CheckedDraft = { ok: true; updates: { where: { id: string }; data: Record<string, unknown> }[] } | { ok: false; error: string };

/** The rows of a draft as typed, checked and turned into record updates, or the one thing to correct. */
export function checkDraft(input: DraftInput): CheckedDraft {
  const updates: { where: { id: string }; data: Record<string, unknown> }[] = [];
  if (!Array.isArray(input.rows) || !input.rows.length) return { ok: false, error: 'This draft has no rows to save.' };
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
  } else return { ok: false, error: 'This kind of policy is not edited here.' };
  if (new Set(updates.map(u => u.where.id)).size !== updates.length || updates.some(u => !u.where.id)) return { ok: false, error: 'The rows were not understood. Reload the page and try again.' };
  return { ok: true, updates };
}
