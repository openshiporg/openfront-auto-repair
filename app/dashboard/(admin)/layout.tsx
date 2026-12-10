export const dynamic = 'force-dynamic';

import { DashboardLayout } from '@/features/dashboard/components/DashboardLayout';
import { getAuthenticatedUser } from '@/features/dashboard/actions';
import { getAdminMetaNavAction } from '@/features/dashboard/actions/getAdminMetaAction';

export default async function ListLayout({ children }: { children: React.ReactNode }) {
  // The menu needs only the lists; the record pages load the full admin meta in their own layout ([listKey]/layout.tsx)
  const [adminMetaResponse, userResponse] = await Promise.all([
    getAdminMetaNavAction(),
    getAuthenticatedUser()
  ]);
  
  const adminMeta = adminMetaResponse.success ? adminMetaResponse.data : null;
  const user = userResponse.success && userResponse.data?.authenticatedItem
    ? { ...userResponse.data.authenticatedItem, menuItemsCount: userResponse.data.usersCount > 1 ? userResponse.data.usersCount : 0, brandName: userResponse.data.organizationSettings?.displayName ?? null }
    : null;

  return (
    <DashboardLayout adminMeta={adminMeta} authenticatedItem={user}>
      {children}
    </DashboardLayout>
  );
}