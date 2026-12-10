import { getAdminMetaAction } from '@/features/dashboard/actions/getAdminMetaAction';
import { AdminMetaProvider } from '@/features/dashboard/hooks/useAdminMeta';

/** The record ("Models") pages edit any list, so they get every list's fields; the shop pages do not carry them. */
export default async function ListKeyLayout({ children }: { children: React.ReactNode }) {
  const response = await getAdminMetaAction();
  return <AdminMetaProvider initialData={response.success ? response.data : undefined}>{children}</AdminMetaProvider>;
}
