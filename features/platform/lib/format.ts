/**
 * Display formatting for exact values. Inputs are the strings GraphQL returns for bigInt and
 * decimal fields; nothing here turns money into a float.
 */

const group = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')

function splitDecimal(value: string) {
  const text = value.trim()
  const negative = text.startsWith('-')
  const [whole = '0', fraction = ''] = text.replace(/^[+-]/, '').split('.')
  return { negative, whole: whole.replace(/^0+(?=\d)/, '') || '0', fraction }
}

/**
 * A money string GraphQL returned, as a bigint; null when the reader may not see it (role-hidden cost comes back null)
 * or it is not a whole number. Screens add these up, so they must never call BigInt(null) (review r3 N2).
 */
export function minorOrNull(minor: string | bigint | null | undefined): bigint | null {
  if (typeof minor === 'bigint') return minor
  if (minor === null || minor === undefined) return null
  const text = String(minor).trim()
  return /^-?\d+$/.test(text) ? BigInt(text) : null
}

/** Sum of money strings; null when any of them is hidden, so a partial total is never shown as the whole. */
export function sumMinorOrNull<T>(rows: T[], pick: (row: T) => string | bigint | null | undefined): bigint | null {
  let total = 0n
  for (const row of rows) {
    const v = minorOrNull(pick(row))
    if (v === null) return null
    total += v
  }
  return total
}

/** Minor units ("123456") → "$1,234.56". */
export function money(minor: string | bigint | null | undefined, currency = 'USD', digits = 2) {
  if (minor === null || minor === undefined || minor === '') return '—'
  const text = String(minor)
  if (!/^-?\d+$/.test(text)) return '—'
  const negative = text.startsWith('-')
  const abs = text.replace('-', '').padStart(digits + 1, '0')
  const whole = abs.slice(0, abs.length - digits)
  const fraction = digits ? `.${abs.slice(-digits)}` : ''
  const symbol = currency === 'USD' ? '$' : `${currency} `
  return `${negative ? '−' : ''}${symbol}${group(whole.replace(/^0+(?=\d)/, ''))}${fraction}`
}

/** An exact decimal string trimmed to at most `maxPlaces` (truncating display only) and at least `minPlaces`. */
export function decimalText(value: string | null | undefined, options: { minPlaces?: number; maxPlaces?: number; prefix?: string } = {}) {
  if (value === null || value === undefined || value === '') return '—'
  if (!/^[+-]?\d*(\.\d*)?$/.test(String(value).trim())) return '—'
  const { negative, whole, fraction } = splitDecimal(String(value))
  const max = options.maxPlaces ?? 10
  const min = options.minPlaces ?? 0
  let f = fraction.slice(0, max).replace(/0+$/, '')
  if (f.length < min) f = f.padEnd(min, '0')
  const isZero = /^0*$/.test(whole + f)
  return `${negative && !isZero ? '−' : ''}${options.prefix ?? ''}${group(whole)}${f ? `.${f}` : ''}`
}

/** Labor time from integer centi-hours: 125 → "1.25 h". */
export function hours(centi: number | null | undefined) {
  if (centi === null || centi === undefined) return '—'
  const sign = centi < 0 ? '-' : ''
  const abs = Math.abs(centi)
  return `${sign}${decimalText(`${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, '0')}`, { maxPlaces: 2 })} h`
}

/** A quantity from integer milli-units: 5700 → "5.7". */
export function milli(value: number | null | undefined) {
  if (value === null || value === undefined) return '—'
  const sign = value < 0 ? '-' : ''
  const abs = Math.abs(value)
  return decimalText(`${sign}${Math.trunc(abs / 1000)}.${String(abs % 1000).padStart(3, '0')}`, { maxPlaces: 3 })
}

/** A fraction stored as an exact decimal string ("0.0875") shown as a percentage ("8.75%"). */
export function percent(value: string | null | undefined) {
  if (value === null || value === undefined || value === '') return '—'
  const m = String(value).trim().match(/^(-?)(\d*)\.?(\d*)$/)
  if (!m) return '—'
  const digits = (m[3] || '').padEnd(2, '0')
  const whole = `${m[2] || '0'}${digits.slice(0, 2)}`.replace(/^0+(?=\d)/, '')
  return `${decimalText(`${m[1]}${whole}.${digits.slice(2)}`, { maxPlaces: 4 })}%`
}

export function when(iso: string | null | undefined, tz = 'America/Los_Angeles', style: 'full' | 'time' | 'day' | 'seconds' = 'full') {
  if (!iso) return ''
  // A calendar day (2026-12-08) has no time zone: read it as that day, not as midnight UTC shifted back.
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) tz = 'UTC'
  const d = new Date(iso)
  const opts: Intl.DateTimeFormatOptions =
    style === 'time' ? { hour: 'numeric', minute: '2-digit' }
    : style === 'seconds' ? { hour: 'numeric', minute: '2-digit', second: '2-digit' }
    : style === 'day' ? { weekday: 'short', month: 'short', day: 'numeric' }
    : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: style === 'day' ? undefined : 'short', ...opts }).format(d)
}

/** "7:30 AM" for a stored "07:30". */
export function clock(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

export const label = (value: string | null | undefined) => (value || '').replaceAll('_', ' ')

/** The kinds of money line a day's export is made of, as a bookkeeper reads them (keys from features/keystone/lib/accounting.ts). */
const MONEY_LINES: Record<string, string> = {
  'sales.labor': 'Labor sales', 'sales.parts': 'Parts and tire sales', 'sales.fees': 'Fees (tire, battery, shop)', 'sales.sublet': 'Sublet sales',
  'sales.discounts': 'Discounts', 'sales.tax': 'Sales tax collected', accounts_receivable: 'Accounts receivable', deposits: 'Customer deposits',
  refunds: 'Refunds paid', credit_memos: 'Credit memos', 'tender.cash': 'Cash received', 'tender.check': 'Checks received', 'tender.card': 'Card payments received',
  'tender.ach': 'Bank transfers received', 'tender.financing': 'Financing received', 'tender.other': 'Other payments received',
}
export const moneyLineLabel = (key: string) => MONEY_LINES[key] ?? label(key).replaceAll('.', ': ')

/** A calendar day typed in an address (YYYY-MM-DD), or null when it is not a real day: 2026-13-45 is not. */
export function realDay(text: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text ?? ''));
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number(m[1]) >= 2000 && Number(m[1]) <= 2100 && d.toISOString().slice(0, 10) === m[0] ? m[0] : null;
}
