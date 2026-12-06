'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { cn } from '@/lib/utils';
import { FormError, inputClass, labelClass } from '../../components/useCommand';
import { pillClass } from '../../components/ActionButton';
import { savePolicyDraft } from '../actions/draft';
import type { DraftInput, RateRow, TaxRow, TermRow } from '../lib/draft';

type Props = { versionId: string; notes: string } & (
  | { kind: 'labor_rates'; rows: RateRow[] }
  | { kind: 'tax'; rows: TaxRow[] }
  | { kind: 'warranty'; rows: TermRow[] }
);
const check = 'flex min-h-11 items-center gap-2 text-sm md:min-h-0';
const line = 'grid items-end gap-x-3 gap-y-2 border-b py-2 last:border-b-0';

/** The rows of a policy draft in the units staff use: dollars an hour, percent, months and miles. Saved through savePolicyDraft. */
export function DraftForm(props: Props) {
  const router = useRouter();
  const [rows, setRows] = React.useState<any[]>(props.rows);
  const [notes, setNotes] = React.useState(props.notes);
  const [pending, start] = React.useTransition();
  const [error, setError] = React.useState('');
  const [saved, setSaved] = React.useState(false);
  const set = (id: string, patch: Record<string, unknown>) => { setSaved(false); setRows(o => o.map(r => (r.id === id ? { ...r, ...patch } : r))); };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setSaved(false);
    start(async () => {
      const r = await savePolicyDraft({ kind: props.kind, versionId: props.versionId, notes, rows } as DraftInput);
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
      <label className={labelClass}>What changed and why<input maxLength={500} className={inputClass} value={notes} onChange={e => { setSaved(false); setNotes(e.target.value); }} /></label>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <button type="submit" disabled={pending} className={cn(pillClass, 'bg-primary text-primary-foreground')}>{pending ? 'Saving' : 'Save draft'}</button>
        {saved ? <span role="status" className="text-sm text-emerald-700 dark:text-emerald-400">Saved. Publish it to put it in force.</span> : null}
      </div>
      <FormError error={error} />
    </form>
  );
}
