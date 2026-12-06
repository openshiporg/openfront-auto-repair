'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { cn } from '@/lib/utils';
import { FormError, inputClass, labelClass } from '../../components/useCommand';
import { pillClass } from '../../components/ActionButton';
import { savePolicyDraft } from '../actions/draft';
import type { DraftInput, FeeRow, RateRow, ShopPolicyValue, TaxRow, TermRow, TierRow } from '../lib/draft';

type Props = { versionId: string; notes: string } & (
  | { kind: 'labor_rates'; rows: RateRow[] }
  | { kind: 'tax'; rows: TaxRow[] }
  | { kind: 'warranty'; rows: TermRow[] }
  | { kind: 'fees'; rows: FeeRow[] }
  | { kind: 'parts_matrix'; rows: TierRow[]; marginFloor: string }
  | { kind: 'shop_policy'; rows: []; value: ShopPolicyValue }
);
const FEE_UNIT = { each: 'Dollars each', flat: 'Dollars per repair order', percent: 'Percent' } as const;
const check = 'flex min-h-11 items-center gap-2 text-sm md:min-h-0';
const line = 'grid items-end gap-x-3 gap-y-2 border-b py-2 last:border-b-0';

/** A policy draft in the units staff use: dollars, percent, months, miles and minutes. Saved through savePolicyDraft. */
export function DraftForm(props: Props) {
  const router = useRouter();
  const [rows, setRows] = React.useState<any[]>(props.rows);
  const [notes, setNotes] = React.useState(props.notes);
  const [floor, setFloor] = React.useState(props.kind === 'parts_matrix' ? props.marginFloor : '');
  const [policy, setPolicy] = React.useState<ShopPolicyValue>(props.kind === 'shop_policy' ? props.value : { trustPercent: '', graceMinutes: '', promisedTimeRequired: true, orderLimit: '' });
  const setAt = (i: number, patch: Record<string, unknown>) => { setSaved(false); setRows(o => o.map((r, n) => (n === i ? { ...r, ...patch } : r))); };
  const setP = (patch: Partial<ShopPolicyValue>) => { setSaved(false); setPolicy(o => ({ ...o, ...patch })); };
  const [pending, start] = React.useTransition();
  const [error, setError] = React.useState('');
  const [saved, setSaved] = React.useState(false);
  const set = (id: string, patch: Record<string, unknown>) => { setSaved(false); setRows(o => o.map(r => (r.id === id ? { ...r, ...patch } : r))); };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setSaved(false);
    start(async () => {
      const r = await savePolicyDraft({ kind: props.kind, versionId: props.versionId, notes, rows, marginFloor: floor, value: policy } as DraftInput);
      if (!r.ok) { setError(r.error); return; }
      setSaved(true); router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      {props.kind === 'labor_rates' ? (rows as RateRow[]).map(r => (
        <div key={r.id} className={cn(line, 'grid-cols-2 sm:grid-cols-[minmax(0,1fr)_9rem_auto]')}>
          <label className={cn(labelClass, 'col-span-2 sm:col-span-1')}>Rate name<input required maxLength={80} className={inputClass} value={r.name} onChange={e => set(r.id, { name: e.target.value })} /></label>
          <label className={labelClass}>Dollars an hour<input required inputMode="decimal" className={inputClass} value={r.rate} onChange={e => set(r.id, { rate: e.target.value })} /></label>
          <label className={check}><input type="radio" name={`default-${props.versionId}`} className="size-4" checked={r.isDefault} onChange={() => { setSaved(false); setRows(o => o.map(x => ({ ...x, isDefault: x.id === r.id }))); }} />Default</label>
        </div>
      )) : null}
      {props.kind === 'tax' ? (rows as TaxRow[]).map(r => (
        <div key={r.id} className={cn(line, 'grid-cols-[minmax(0,1fr)_7rem] items-center')}>
          <label className={check}><input type="checkbox" className="size-4" checked={r.taxable} onChange={e => set(r.id, { taxable: e.target.checked })} />{r.name} is taxed</label>
          {r.taxable
            ? <label className={labelClass}>Percent<input required inputMode="decimal" aria-label={`${r.name} tax percent`} className={inputClass} value={r.percent} onChange={e => set(r.id, { percent: e.target.value })} /></label>
            : <span className="text-right text-sm text-muted-foreground">Not taxed</span>}
        </div>
      )) : null}
      {props.kind === 'warranty' ? (rows as TermRow[]).map(r => (
        <div key={r.id} className={cn(line, 'grid-cols-2 sm:grid-cols-[minmax(0,1fr)_7rem_8rem]')}>
          <label className={cn(labelClass, 'col-span-2 sm:col-span-1')}>Warranty name<input required maxLength={120} className={inputClass} value={r.name} onChange={e => set(r.id, { name: e.target.value })} /></label>
          <label className={labelClass}>Months<input required inputMode="numeric" className={inputClass} value={r.months} onChange={e => set(r.id, { months: e.target.value })} /></label>
          <label className={labelClass}>Miles<input required inputMode="numeric" className={inputClass} value={r.miles} onChange={e => set(r.id, { miles: e.target.value })} /></label>
        </div>
      )) : null}
      {props.kind === 'fees' ? (rows as FeeRow[]).map(r => (
        <div key={r.id} className={cn(line, 'grid-cols-1 sm:grid-cols-[minmax(0,1fr)_11rem]')}>
          <label className={labelClass}>Words on the invoice<input required maxLength={200} className={inputClass} value={r.invoiceText} onChange={e => set(r.id, { invoiceText: e.target.value })} /></label>
          <label className={labelClass}>{FEE_UNIT[r.unit]}<input required inputMode="decimal" className={inputClass} value={r.amount} onChange={e => set(r.id, { amount: e.target.value })} /></label>
        </div>
      )) : null}
      {props.kind === 'parts_matrix' ? (
        <>
          <p className="text-xs text-muted-foreground">A part is sold at its cost times the markup of the bracket its cost falls in.</p>
          {(rows as TierRow[]).map((r, i) => {
            const last = i === rows.length - 1;
            const from = i === 0 ? '0.00' : (rows as TierRow[])[i - 1].upTo || '?';
            return (
              <div key={i} className={cn(line, 'grid-cols-2 sm:grid-cols-[minmax(0,1fr)_9rem_9rem] sm:items-end')}>
                <span className="col-span-2 text-sm sm:col-span-1 sm:pb-2">{last ? `Parts costing $${from} or more` : `Parts costing from $${from}`}</span>
                {last
                  ? <span className="text-sm text-muted-foreground sm:pb-2">No upper limit</span>
                  : <label className={labelClass}>Up to, dollars<input required inputMode="decimal" aria-label={`Bracket ${i + 1} up to, dollars`} className={inputClass} value={r.upTo} onChange={e => setAt(i, { upTo: e.target.value })} /></label>}
                <label className={labelClass}>Markup, times cost<input required inputMode="decimal" aria-label={`Bracket ${i + 1} markup, times cost`} className={inputClass} value={r.multiplier} onChange={e => setAt(i, { multiplier: e.target.value })} /></label>
              </div>
            );
          })}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={pillClass} onClick={() => { setSaved(false); setRows(o => [...o.slice(0, -1), { upTo: '', multiplier: o.at(-1)?.multiplier ?? '1.5' }, o.at(-1) ?? { upTo: '', multiplier: '1.5' }]); }}>Add a bracket</button>
            {rows.length > 1 ? <button type="button" className={pillClass} onClick={() => { setSaved(false); setRows(o => [...o.slice(0, -2), o.at(-1)]); }}>Remove the last limit</button> : null}
          </div>
          <label className={cn(labelClass, 'sm:max-w-xs')}>Lowest margin without a manager, percent<input required inputMode="decimal" className={inputClass} value={floor} onChange={e => { setSaved(false); setFloor(e.target.value); }} /></label>
        </>
      ) : null}
      {props.kind === 'shop_policy' ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={labelClass}>Confidence a diagnosis needs before it is offered, percent<input required inputMode="decimal" className={inputClass} value={policy.trustPercent} onChange={e => setP({ trustPercent: e.target.value })} /></label>
          <label className={labelClass}>Minutes to wait before a no-show<input required inputMode="numeric" className={inputClass} value={policy.graceMinutes} onChange={e => setP({ graceMinutes: e.target.value })} /></label>
          <label className={labelClass}>Assistants may order parts up to, dollars (0 is never)<input required inputMode="decimal" className={inputClass} value={policy.orderLimit} onChange={e => setP({ orderLimit: e.target.value })} /></label>
          <label className={cn(check, 'sm:self-end')}><input type="checkbox" className="size-4" checked={policy.promisedTimeRequired} onChange={e => setP({ promisedTimeRequired: e.target.checked })} />A promised time is required at check-in</label>
        </div>
      ) : null}
      <label className={labelClass}>What changed and why<input maxLength={500} className={inputClass} value={notes} onChange={e => { setSaved(false); setNotes(e.target.value); }} /></label>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <button type="submit" disabled={pending} className={cn(pillClass, 'bg-primary text-primary-foreground')}>{pending ? 'Saving' : 'Save draft'}</button>
        {saved ? <span role="status" className="text-sm text-emerald-700 dark:text-emerald-400">Saved. Publish it to put it in force.</span> : null}
      </div>
      <FormError error={error} />
    </form>
  );
}
