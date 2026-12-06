import { describe, expect, it } from 'vitest'
import { checkDraft, dollarsToMinor, fractionToPercent, minorToDollars, percentToFraction, wholeNumber } from './draft'

describe('policy draft form values', () => {
  it('turns dollars into whole cents and back', () => {
    expect(dollarsToMinor('165')).toBe('16500')
    expect(dollarsToMinor('$1,165.5')).toBe('116550')
    expect(dollarsToMinor('165.505')).toBeNull()
    expect(dollarsToMinor('abc')).toBeNull()
    expect(minorToDollars('16550')).toBe('165.50')
    expect(minorToDollars('5')).toBe('0.05')
  })
  it('turns a percent into a six-place fraction and back', () => {
    expect(percentToFraction('8.75')).toBe('0.087500')
    expect(percentToFraction('7.975%')).toBe('0.079750')
    expect(percentToFraction('0')).toBe('0.000000')
    expect(percentToFraction('100')).toBe('1.000000')
    expect(percentToFraction('100.01')).toBeNull()
    expect(percentToFraction('-1')).toBeNull()
    expect(fractionToPercent('0.087500')).toBe('8.75')
    expect(fractionToPercent('0.079750')).toBe('7.975')
    expect(fractionToPercent('0.000000')).toBe('0')
    expect(fractionToPercent('0.100000')).toBe('10')
  })
  it('reads whole numbers with commas', () => {
    expect(wholeNumber('24,000', 1000000)).toBe(24000)
    expect(wholeNumber('2.5', 600)).toBeNull()
    expect(wholeNumber('601', 600)).toBeNull()
  })
  it('checks labor rates', () => {
    const rows = [{ id: 'a', name: ' General repair ', rate: '166.00', isDefault: true }, { id: 'b', name: 'Diagnostic', rate: '185', isDefault: false }]
    expect(checkDraft({ kind: 'labor_rates', versionId: 'v', notes: '', rows })).toEqual({ ok: true, updates: [
      { where: { id: 'a' }, data: { name: 'General repair', rateMinor: '16600', isDefault: true } },
      { where: { id: 'b' }, data: { name: 'Diagnostic', rateMinor: '18500', isDefault: false } },
    ] })
    expect(checkDraft({ kind: 'labor_rates', versionId: 'v', notes: '', rows: rows.map(r => ({ ...r, isDefault: true })) })).toEqual({ ok: false, error: 'Choose exactly one rate as the default.' })
    expect(checkDraft({ kind: 'labor_rates', versionId: 'v', notes: '', rows: [{ ...rows[0], rate: '0' }] }).ok).toBe(false)
    expect(checkDraft({ kind: 'labor_rates', versionId: 'v', notes: '', rows: [rows[0], { ...rows[1], id: 'a' }] }).ok).toBe(false)
  })
  it('checks tax and warranty rows', () => {
    expect(checkDraft({ kind: 'tax', versionId: 'v', notes: '', rows: [{ id: 'a', name: 'Parts', taxable: true, percent: '8.75' }, { id: 'b', name: 'Repair labor', taxable: false, percent: 'x' }] })).toEqual({ ok: true, updates: [
      { where: { id: 'a' }, data: { taxable: true, rate: '0.087500' } }, { where: { id: 'b' }, data: { taxable: false, rate: '0.000000' } },
    ] })
    expect(checkDraft({ kind: 'tax', versionId: 'v', notes: '', rows: [{ id: 'a', name: 'Parts', taxable: true, percent: 'eight' }] })).toEqual({ ok: false, error: 'Enter the tax rate for Parts as a percent, for example 8.75.' })
    expect(checkDraft({ kind: 'warranty', versionId: 'v', notes: '', rows: [{ id: 'a', name: 'Standard', months: '24', miles: '24,000' }] })).toEqual({ ok: true, updates: [{ where: { id: 'a' }, data: { name: 'Standard', months: 24, miles: 24000 } }] })
    expect(checkDraft({ kind: 'warranty', versionId: 'v', notes: '', rows: [{ id: 'a', name: 'Standard', months: '', miles: '1' }] }).ok).toBe(false)
  })
})
