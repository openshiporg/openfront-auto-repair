/**
 * Sidebar filtering from capabilities the session already has: the role's
 * canAccessDashboard flag and Keystone's per-session list `isHidden` from admin meta.
 * Plain module: no 'use server' / 'use client', no @/ imports.
 */

type SidebarList = { path: string; isHidden?: boolean | null }

const PARTS = ['canManageParts', 'canOrderParts', 'canReceiveParts', 'canApproveSupplierInvoice', 'canApproveStockAdjustment', 'canManageTireRegistrations', 'canReadRepairOrders'] as const
const LABOR = ['canClockSelf', 'canManageTime', 'canApproveTime', 'canClosePayPeriod', 'canReadTechPay', 'canManageComebacks', 'canApproveGoodwill', 'canReadRepairOrders'] as const
const MONEY = ['canTakePayments', 'canFinalizeInvoices', 'canReadFinancials', 'canCloseDay'] as const

/** Pages that need a permission the role may lack: the link is shown, and the page opens, only when the role holds one of them.
 *  Each set is the read rule of the records the page shows (features/keystone/models), so a refused read is never shown as "nothing". */
export const PLATFORM_PAGE_PERMISSIONS = {
  audit: ['canReadAudit'],
  'day-close': ['canCloseDay', 'canReadFinancials'],
  statements: ['canReadFinancials'],
  reports: ['canReadReports', 'canReadFinancials'],
  accounting: ['canCloseDay', 'canReadFinancials'],
  imports: ['canManageIntegrations'],
  integrations: ['canManageIntegrations'],
  messages: ['canMessageCustomers', 'canManageCustomers', 'canManageCampaigns'],
  campaigns: ['canManageCampaigns', 'canMessageCustomers'],
  accounts: ['canReadRepairOrders', 'canManageCustomers'],
  website: ['canManagePolicies', 'canManageShops'],
  board: ['canReadRepairOrders'],
  'repair-orders': ['canReadRepairOrders'],
  inspections: ['canReadRepairOrders', 'canPerformInspections'],
  'check-in': ['canReadRepairOrders', 'canManageSchedule'],
  schedule: ['canReadRepairOrders', 'canManageSchedule'],
  customers: ['canReadRepairOrders', 'canManageCustomers', 'canReadCustomerPII'],
  vehicles: ['canReadRepairOrders', 'canManageCustomers'],
  'follow-ups': ['canMessageCustomers', 'canManageCustomers', 'canManageCampaigns', 'canReadRepairOrders'],
  receivables: [...MONEY],
  parts: [...PARTS], 'purchase-orders': [...PARTS], stock: [...PARTS], cores: [...PARTS], 'supplier-invoices': [...PARTS], tires: [...PARTS],
  time: [...LABOR], technicians: [...LABOR], 'pay-periods': [...LABOR], comebacks: [...LABOR],
  diagnosis: ['canDiagnose', 'canReadRepairOrders', 'canConfirmProposals'],
  proposals: ['canConfirmProposals', 'canManageAgents'],
  // Assistants are set up by whoever manages them and used by whoever confirms their plans or diagnoses; other roles are refused the
  // records on the server, so the page would tell them the shop has none.
  agents: ['canManageAgents', 'canApproveAgentAutonomy', 'canConfirmProposals', 'canDiagnose'],
} as const satisfies Record<string, readonly string[]>

export type PagePermission = (typeof PLATFORM_PAGE_PERMISSIONS)[keyof typeof PLATFORM_PAGE_PERMISSIONS][number]
/** Every permission the menu looks at, for the signed-in user query. */
export const NAV_PERMISSIONS = [...new Set(Object.values(PLATFORM_PAGE_PERMISSIONS).flat())] as PagePermission[]

/** The permissions a platform page needs (any one of them), or none for pages every dashboard user may open. */
export function pagePermissions(slug: string): readonly PagePermission[] | undefined {
  return (PLATFORM_PAGE_PERMISSIONS as Record<string, readonly PagePermission[]>)[slug]
}

type SidebarUser = { role?: ({ canAccessDashboard?: boolean | null; canManageRoles?: boolean | null; canManageOrganization?: boolean | null } & Partial<Record<PagePermission, boolean | null>>) | null } | null | undefined

/** Only an explicit false hides navigation; an unknown user is left to the middleware. */
export function canUseDashboardNav(user: SidebarUser) {
  return user?.role?.canAccessDashboard !== false
}

/**
 * The raw record lists ("Models") are for whoever administers the system: a role that manages roles or the
 * organisation (the owner, the first account). Everyone else works from the shop pages above them.
 */
export function canSeeModels(user: SidebarUser) {
  return canUseDashboardNav(user) && Boolean(user?.role?.canManageRoles || user?.role?.canManageOrganization)
}

export function visibleSidebarLists<T extends SidebarList>(lists: T[], user: SidebarUser): T[] {
  if (!canUseDashboardNav(user)) return []
  return lists.filter((list) => !list.isHidden)
}

/**
 * A platform page whose first segment is a list path follows that list's visibility;
 * pages that are not tied to one list stay visible to dashboard users.
 */
export function visiblePlatformItems<T extends { href: string }>(
  items: T[],
  lists: SidebarList[],
  user: SidebarUser
): T[] {
  if (!canUseDashboardNav(user)) return []
  const hiddenPaths = new Set(lists.filter((list) => list.isHidden).map((list) => list.path))
  return items.filter((item) => {
    const slug = item.href.split('/platform/')[1]?.split(/[/?#]/)[0]
    if (slug && hiddenPaths.has(slug)) return false
    const needs = slug ? pagePermissions(slug) : undefined
    return !needs || needs.some((name) => user?.role?.[name] === true)
  })
}
