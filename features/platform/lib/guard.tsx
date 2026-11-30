import { q } from './server';
import { Page, Empty } from '../components/ui';
import { pagePermissions } from '@/features/dashboard/lib/sidebarAccess';
import { platformNavItems } from './navigation';

/** Which of these permissions the signed-in role holds (any permission name; a failed read holds none). */
export async function heldPermissions(names: readonly string[]): Promise<Set<string>> {
  if (!names.length) return new Set();
  try {
    const d: any = await q(`{ authenticatedItem { ... on User { role { ${[...new Set(names)].join(' ')} } } } }`);
    const role = d.authenticatedItem?.role ?? {};
    return new Set(names.filter(n => role[n] === true));
  } catch {
    return new Set();
  }
}

/**
 * A platform page opens only for a role that may read what it shows (the same rule as its menu link).
 * Otherwise it says so, instead of showing the refused records as "nothing" (QA r2 finding 4).
 */
export function guarded<P extends object>(slug: string, Screen: (props: P) => Promise<React.ReactNode> | React.ReactNode) {
  return async function GuardedPage(props: P) {
    const needs = pagePermissions(slug);
    if (needs && !(await heldPermissions(needs)).size) {
      const title = platformNavItems.find(i => i.href === `/platform/${slug}`)?.title ?? 'This page';
      return <Page title={title}><Empty>Your role is not allowed to view this page. Ask the shop owner if you need it.</Empty></Page>;
    }
    return <Screen {...props} />;
  };
}
