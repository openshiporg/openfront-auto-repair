'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { cn } from '@/lib/utils';
import { FormError, inputClass, labelClass } from '../../components/useCommand';
import { pillClass } from '../../components/ActionButton';
import { saveShopContact, saveShopRegistrations } from '../actions/shop';
import { REGISTRATION_FIELDS, type DayHours } from '../lib/contact';

// Monday first, the way a shop reads its week.
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
type Row = { open: boolean; from: string; to: string };
export type ShopFormValue = { addressLine1: string; addressLine2: string; city: string; region: string; postalCode: string; phone: string; email: string };

/** Address, phone, email and the opening hours day by day. Saved through saveShopContact; the server checks the permission. */
export function ShopForm({ shopId, value, hours }: { shopId: string; value: ShopFormValue; hours: DayHours[] }) {
  const router = useRouter();
  const [v, setV] = React.useState(value);
  const [days, setDays] = React.useState<Record<number, Row>>(() => Object.fromEntries(WEEK.map(dow => {
    const h = hours.find(x => x.dow === dow);
    return [dow, { open: Boolean(h), from: h?.open ?? '08:00', to: h?.close ?? '17:00' }];
  })));
  const [pending, start] = React.useTransition();
  const [error, setError] = React.useState('');
  const [saved, setSaved] = React.useState(false);
  const set = (patch: Partial<ShopFormValue>) => { setSaved(false); setV(o => ({ ...o, ...patch })); };
  const setDay = (dow: number, patch: Partial<Row>) => { setSaved(false); setDays(o => ({ ...o, [dow]: { ...o[dow], ...patch } })); };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setSaved(false);
    start(async () => {
      const r = await saveShopContact({ shopId, ...v, hours: WEEK.filter(dow => days[dow].open).map(dow => ({ dow, open: days[dow].from, close: days[dow].to })) });
      if (!r.ok) { setError(r.error); return; }
      setSaved(true); router.refresh();
    });
  }

  return (
    <form className="grid gap-3 md:grid-cols-2" onSubmit={submit}>
      <label className={labelClass}>Street address<input required maxLength={200} autoComplete="address-line1" className={inputClass} value={v.addressLine1} onChange={e => set({ addressLine1: e.target.value })} /></label>
      <label className={labelClass}>Suite or unit<input maxLength={200} autoComplete="address-line2" className={inputClass} value={v.addressLine2} onChange={e => set({ addressLine2: e.target.value })} /></label>
      <label className={labelClass}>City<input required maxLength={100} autoComplete="address-level2" className={inputClass} value={v.city} onChange={e => set({ city: e.target.value })} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className={labelClass}>State<input maxLength={2} autoComplete="address-level1" className={cn(inputClass, 'uppercase')} value={v.region} onChange={e => set({ region: e.target.value })} /></label>
        <label className={labelClass}>ZIP code<input maxLength={12} inputMode="numeric" autoComplete="postal-code" className={inputClass} value={v.postalCode} onChange={e => set({ postalCode: e.target.value })} /></label>
      </div>
      <label className={labelClass}>Phone<input type="tel" maxLength={30} autoComplete="tel" className={inputClass} value={v.phone} onChange={e => set({ phone: e.target.value })} /></label>
      <label className={labelClass}>Email<input type="email" maxLength={200} autoComplete="email" className={inputClass} value={v.email} onChange={e => set({ email: e.target.value })} /></label>

      <fieldset className="space-y-1 md:col-span-2">
        <legend className="text-xs font-medium text-muted-foreground">Opening hours</legend>
        {WEEK.map(dow => (
          <div key={dow} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b py-1.5 last:border-b-0 sm:grid-cols-[9rem_minmax(0,1fr)]">
            <label className="flex min-h-11 items-center gap-2 text-sm md:min-h-0"><input type="checkbox" className="size-4" checked={days[dow].open} onChange={e => setDay(dow, { open: e.target.checked })} />{DAY[dow]}</label>
            {days[dow].open ? (
              <div className="col-span-2 flex items-center gap-2 sm:col-span-1">
                <input type="time" required aria-label={`${DAY[dow]} opens`} className={cn(inputClass, 'w-auto')} value={days[dow].from} onChange={e => setDay(dow, { from: e.target.value })} />
                <span className="text-sm text-muted-foreground">to</span>
                <input type="time" required aria-label={`${DAY[dow]} closes`} className={cn(inputClass, 'w-auto')} value={days[dow].to} onChange={e => setDay(dow, { to: e.target.value })} />
              </div>
            ) : <span className="text-sm text-muted-foreground">Closed</span>}
          </div>
        ))}
      </fieldset>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 md:col-span-2">
        <button type="submit" disabled={pending} className={cn(pillClass, 'bg-primary text-primary-foreground')}>{pending ? 'Saving' : 'Save'}</button>
        {saved ? <span role="status" className="text-sm text-emerald-700 dark:text-emerald-400">Saved</span> : null}
      </div>
      <div className="md:col-span-2"><FormError error={error} /></div>
    </form>
  );
}

export type ShopRegistrationsValue = { barArd: string; epaId: string; sellerPermit: string; tireFeeAccount: string };

/** The shop's own registration numbers, as printed on estimates and invoices. An empty one is not printed. */
export function ShopRegistrationsForm({ shopId, value }: { shopId: string; value: ShopRegistrationsValue }) {
  const router = useRouter();
  const [v, setV] = React.useState(value);
  const [pending, start] = React.useTransition();
  const [error, setError] = React.useState('');
  const [saved, setSaved] = React.useState(false);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setSaved(false);
    start(async () => {
      const r = await saveShopRegistrations({ shopId, ...v });
      if (!r.ok) { setError(r.error); return; }
      setSaved(true); router.refresh();
    });
  }

  return (
    <form className="grid gap-3 md:grid-cols-2" onSubmit={submit}>
      {REGISTRATION_FIELDS.map(([key, label]) => (
        <label key={key} className={labelClass}>{label}<input maxLength={40} autoComplete="off" className={inputClass} value={v[key]} onChange={e => { setSaved(false); setV(o => ({ ...o, [key]: e.target.value })); }} /></label>
      ))}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 md:col-span-2">
        <button type="submit" disabled={pending} className={cn(pillClass, 'bg-primary text-primary-foreground')}>{pending ? 'Saving' : 'Save'}</button>
        {saved ? <span role="status" className="text-sm text-emerald-700 dark:text-emerald-400">Saved</span> : null}
      </div>
      <div className="md:col-span-2"><FormError error={error} /></div>
    </form>
  );
}
