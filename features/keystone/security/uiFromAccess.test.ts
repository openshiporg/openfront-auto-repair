import { describe, expect, it } from 'vitest'
import { uiFromAccess } from './uiFromAccess'

const owner = { data: { role: { canManageCustomers: true } } }
const tech = { data: { role: { canReadRepairOrders: true } } }
const may = ({ session }: any) => session?.data?.role?.canManageCustomers === true

describe('uiFromAccess', () => {
  const models = uiFromAccess({
    Customer: { access: { operation: { query: () => true, create: may, update: may, delete: () => false } }, fields: {} } as any,
    Role: { access: { operation: { query: () => true, create: may, update: may, delete: may } }, ui: { hideDelete: false }, fields: {} } as any,
  })
  it('hides Create, Delete and editing from a session the API refuses', async () => {
    const ui = models.Customer.ui
    expect(await ui.hideCreate({ session: tech, context: {} })).toBe(true)
    expect(await ui.hideDelete({ session: owner, context: {} })).toBe(true)
    expect(await ui.itemView.defaultFieldMode({ session: tech, context: {} })).toBe('read')
  })
  it('offers them to a session the API allows', async () => {
    const ui = models.Customer.ui
    expect(await ui.hideCreate({ session: owner, context: {} })).toBe(false)
    expect(await ui.itemView.defaultFieldMode({ session: owner, context: {} })).toBe('edit')
  })
  it('leaves a list that sets its own rule alone', () => {
    expect(models.Role.ui.hideDelete).toBe(false)
  })
})
