'use server';

import { revalidatePath } from 'next/cache';
import { keystoneClient } from '@/features/dashboard/lib/keystoneClient';
import { checkDraft, type DraftInput } from '../lib/draft';

type Done = { ok: true } | { ok: false; error: string };

/** The record lists behind each kind of draft edited on the Policies page. Kinds without `rows` keep their values on the version itself. */
const LISTS: Record<string, { version: string; rows?: string; many?: string }> = {
  labor_rates: { version: 'LaborRateClassSetVersion', rows: 'LaborRateClass', many: 'updateLaborRateClasses' },
  tax: { version: 'TaxRuleSetVersion', rows: 'TaxRule', many: 'updateTaxRules' },
  warranty: { version: 'WarrantyTermSetVersion', rows: 'WarrantyTerm', many: 'updateWarrantyTerms' },
  fees: { version: 'FeePolicyVersion', rows: 'FeeRule', many: 'updateFeeRules' },
  parts_matrix: { version: 'PartsMatrixVersion' },
  shop_policy: { version: 'ShopPolicyVersion' },
};

/**
 * Saves a policy draft. Only a draft can change: the server refuses a published version, checks the
 * permission (canManagePolicies) and audits each change. Nothing takes effect until the draft is published.
 */
export async function savePolicyDraft(input: DraftInput): Promise<Done> {
  const lists = LISTS[input.kind];
  if (!lists) return { ok: false, error: 'This kind of policy is not edited here.' };
  const checked = checkDraft(input);
  if (!checked.ok) return checked;
  if (lists.rows && checked.updates.length) {
    const rows = await keystoneClient<{ items: ({ id: string } | null)[] | null }>(
      `mutation($data: [${lists.rows}UpdateArgs!]!) { items: ${lists.many}(data: $data) { id } }`, { data: checked.updates },
    );
    if (!rows.success) return { ok: false, error: rows.error || 'The draft was not saved.' };
    if ((rows.data?.items ?? []).some(r => !r)) return { ok: false, error: 'This version is published. Make a new draft to change it.' };
  }
  const version = await keystoneClient<{ item: { id: string } | null }>(
    `mutation($id: ID!, $data: ${lists.version}UpdateInput!) { item: update${lists.version}(where: { id: $id }, data: $data) { id } }`,
    { id: input.versionId, data: { ...checked.version, notes: String(input.notes ?? '').trim().slice(0, 500) } },
  );
  if (!version.success || !version.data?.item) return { ok: false, error: version.error || 'This version is published. Make a new draft to change it.' };
  revalidatePath('/dashboard/platform/policies');
  return { ok: true };
}
