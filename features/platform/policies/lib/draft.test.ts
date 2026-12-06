import { describe, expect, it } from 'vitest'
import { checkDraft, dollarsToMinor, fractionToPercent, minorToDollars, multiplierInput, multiplierText, percentToFraction, wholeNumber } from './draft'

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
    expect(checkDraft({ kind: 'labor_rates', versionId: 'v', notes: '', rows })).toEqual({ ok: true, version: {}, updates: [
      { where: { id: 'a' }, data: { name: 'General repair', rateMinor: '16600', isDefault: true } },
      { where: { id: 'b' }, data: { name: 'Diagnostic', rateMinor: '18500', isDefault: false } },
    ] })
    expect(checkDraft({ kind: 'labor_rates', versionId: 'v', notes: '', rows: rows.map(r => ({ ...r, isDefault: true })) })).toEqual({ ok: false, error: 'Choose exactly one rate as the default.' })
    expect(checkDraft({ kind: 'labor_rates', versionId: 'v', notes: '', rows: [{ ...rows[0], rate: '0' }] }).ok).toBe(false)
    expect(checkDraft({ kind: 'labor_rates', versionId: 'v', notes: '', rows: [rows[0], { ...rows[1], id: 'a' }] }).ok).toBe(false)
  })
  it('checks tax and warranty rows', () => {
    expect(checkDraft({ kind: 'tax', versionId: 'v', notes: '', rows: [{ id: 'a', name: 'Parts', taxable: true, percent: '8.75' }, { id: 'b', name: 'Repair labor', taxable: false, percent: 'x' }] })).toEqual({ ok: true, version: {}, updates: [
      { where: { id: 'a' }, data: { taxable: true, rate: '0.087500' } }, { where: { id: 'b' }, data: { taxable: false, rate: '0.000000' } },
    ] })
    expect(checkDraft({ kind: 'tax', versionId: 'v', notes: '', rows: [{ id: 'a', name: 'Parts', taxable: true, percent: 'eight' }] })).toEqual({ ok: false, error: 'Enter the tax rate for Parts as a percent, for example 8.75.' })
    expect(checkDraft({ kind: 'warranty', versionId: 'v', notes: '', rows: [{ id: 'a', name: 'Standard', months: '24', miles: '24,000' }] })).toEqual({ ok: true, version: {}, updates: [{ where: { id: 'a' }, data: { name: 'Standard', months: 24, miles: 24000 } }] })
    expect(checkDraft({ kind: 'warranty', versionId: 'v', notes: '', rows: [{ id: 'a', name: 'Standard', months: '', miles: '1' }] }).ok).toBe(false)
  })
  it('reads markup multipliers', () => {
    expect(multiplierText('2.5')).toBe('2.500000')
    expect(multiplierText('x1.35')).toBe('1.350000')
    expect(multiplierText('0.9')).toBeNull()
    expect(multiplierText('two')).toBeNull()
    expect(multiplierInput('2.500000')).toBe('2.5')
    expect(multiplierInput('2.000000')).toBe('2')
  })
  it('builds parts markup brackets that join end to start', () => {
    const rows = [{ upTo: '10', multiplier: '2.5' }, { upTo: '50.00', multiplier: '2' }, { upTo: '', multiplier: '1.35' }]
    expect(checkDraft({ kind: 'parts_matrix', versionId: 'v', notes: '', rows, marginFloor: '30' })).toEqual({ ok: true, updates: [], version: { marginFloorPct: '0.300000', tiers: [
      { minCostMinor: '0', maxCostMinor: '1000', multiplier: '2.500000' }, { minCostMinor: '1000', maxCostMinor: '5000', multiplier: '2.000000' }, { minCostMinor: '5000', maxCostMinor: null, multiplier: '1.350000' },
    ] } })
    expect(checkDraft({ kind: 'parts_matrix', versionId: 'v', notes: '', rows: [{ upTo: '50', multiplier: '2' }, { upTo: '10', multiplier: '2' }, { upTo: '', multiplier: '1.5' }], marginFloor: '30' })).toEqual({ ok: false, error: 'Bracket 2 must end at a higher cost than it starts. Enter dollars, for example 50.00.' })
    expect(checkDraft({ kind: 'parts_matrix', versionId: 'v', notes: '', rows, marginFloor: '100' }).ok).toBe(false)
  })
  it('checks fees by their unit', () => {
    expect(checkDraft({ kind: 'fees', versionId: 'v', notes: '', rows: [
      { id: 'a', name: 'ca tire fee', unit: 'each', amount: '1.75', invoiceText: 'California tire fee' },
      { id: 'b', name: 'haz waste', unit: 'flat', amount: '4', invoiceText: 'Waste disposal' },
      { id: 'c', name: 'shop supplies', unit: 'percent', amount: '3.5', invoiceText: 'Shop supplies' },
    ] })).toEqual({ ok: true, version: {}, updates: [
      { where: { id: 'a' }, data: { invoiceText: 'California tire fee', perUnitMinor: '175' } },
      { where: { id: 'b' }, data: { invoiceText: 'Waste disposal', flatMinor: '400' } },
      { where: { id: 'c' }, data: { invoiceText: 'Shop supplies', percent: '0.035000' } },
    ] })
    expect(checkDraft({ kind: 'fees', versionId: 'v', notes: '', rows: [{ id: 'a', name: 'x', unit: 'each', amount: 'free', invoiceText: 'Tire fee' }] })).toEqual({ ok: false, error: 'Enter Tire fee in dollars, for example 1.75.' })
  })
  it('checks the shop policy values', () => {
    expect(checkDraft({ kind: 'shop_policy', versionId: 'v', notes: '', rows: [], value: { trustPercent: '70', graceMinutes: '30', promisedTimeRequired: true, orderLimit: '0' } })).toEqual({ ok: true, updates: [], version: { diagnosisTrustThreshold: '0.7000', noShowGraceMinutes: 30, promisedTimeRequired: true, agentOrderLimitMinor: '0' } })
    expect(checkDraft({ kind: 'shop_policy', versionId: 'v', notes: '', rows: [], value: { trustPercent: '72.5', graceMinutes: '15', promisedTimeRequired: false, orderLimit: '250' } })).toMatchObject({ ok: true, version: { diagnosisTrustThreshold: '0.7250', agentOrderLimitMinor: '25000' } })
    expect(checkDraft({ kind: 'shop_policy', versionId: 'v', notes: '', rows: [], value: { trustPercent: '120', graceMinutes: '30', promisedTimeRequired: true, orderLimit: '0' } }).ok).toBe(false)
    expect(checkDraft({ kind: 'shop_policy', versionId: 'v', notes: '', rows: [], value: { trustPercent: '70', graceMinutes: '600', promisedTimeRequired: true, orderLimit: '0' } }).ok).toBe(false)
  })
})
