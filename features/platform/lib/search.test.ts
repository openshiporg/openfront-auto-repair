import { describe, expect, it } from 'vitest'
import { customerSearch, vehicleSearch } from './search'

describe('dashboard search filters', () => {
  it('lists every active record when the box is empty', () => {
    expect(vehicleSearch('  ')).toEqual({ status: { equals: 'active' } })
    expect(customerSearch('')).toEqual({ status: { equals: 'active' } })
  })
  it('never filters vehicles on the computed label', () => {
    expect(JSON.stringify(vehicleSearch('2016 honda accord'))).not.toContain('label')
  })
  it('matches each vehicle word against VIN, plate, year, make, model, trim or owner', () => {
    const w = vehicleSearch('2016 honda') as { AND: { OR: Record<string, unknown>[] }[] }
    expect(w.AND).toHaveLength(2)
    expect(w.AND[0].OR).toContainEqual({ year: { equals: 2016 } })
    expect(w.AND[1].OR).toContainEqual({ make: { contains: 'honda', mode: 'insensitive' } })
    expect(w.AND[1].OR).toContainEqual({ vin: { contains: 'HONDA' } })
    expect(w.AND[1].OR.some(o => 'year' in o)).toBe(false)
    expect(JSON.stringify(vehicleSearch('8abc-123'))).toContain('"plate":{"contains":"8ABC123"}')
  })
  it('finds a customer by phone on the last four digits', () => {
    const byPhone = { status: { equals: 'active' }, contacts: { some: { kind: { in: ['mobile', 'landline'] }, status: { equals: 'active' }, label: { endsWith: '3687' } } } }
    expect(customerSearch('(916) 555-3687')).toEqual(byPhone)
    expect(customerSearch('3687')).toEqual(byPhone)
  })
  it('treats anything else as a name, word by word', () => {
    const w = customerSearch('renata vas') as { AND: { OR: Record<string, unknown>[] }[] }
    expect(w.AND).toHaveLength(2)
    expect(w.AND[1].OR).toContainEqual({ lastName: { contains: 'vas', mode: 'insensitive' } })
    expect(JSON.stringify(customerSearch('Unit 12'))).toContain('displayName')
    expect(JSON.stringify(customerSearch('123'))).toContain('displayName')
  })
})
