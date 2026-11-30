'use client';

import * as React from 'react';
import { FormError, inputClass, labelClass, useCommand } from '../../components/useCommand';
import { pillClass } from '../../components/ActionButton';

type Editable = { id: string; version: number; kind: string; firstName: string; lastName: string; companyName: string; preferredChannel: string; notes: string; homeShopId: string };

/**
 * Change a customer's name, home shop, preferred channel and staff notes, or add a phone or email, from the
 * Customers page (QA r3 finding 1: "Edit" used to open the raw record form). The server checks the version,
 * so two people editing at once get "changed since you loaded it" instead of overwriting each other.
 */
export function EditCustomerForm({ customer, shops }: { customer: Editable; shops: { id: string; name: string }[] }) {
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState({ ...customer, newMobile: '', newEmail: '' });
  const save = useCommand<{ id: string }>('saveCustomer', ['/dashboard/platform/customers']);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm(f => ({ ...f, [k]: e.target.value }));

  if (!open) return <button type="button" className="inline-flex min-h-11 min-w-11 items-center justify-center text-xs underline md:min-h-0 md:min-w-0" onClick={() => { setForm({ ...customer, newMobile: '', newEmail: '' }); setOpen(true); }}>Edit</button>;
  return (
    <form
      className="w-full space-y-3 rounded-lg border p-4"
      onSubmit={e => {
        e.preventDefault();
        const contacts = [
          form.newMobile.trim() ? { kind: 'mobile', value: form.newMobile.trim(), isPrimary: false } : null,
          form.newEmail.trim() ? { kind: 'email', value: form.newEmail.trim(), isPrimary: false } : null,
        ].filter(Boolean);
        save.run({ input: {
          id: customer.id, expectedVersion: customer.version, kind: form.kind,
          firstName: form.firstName, lastName: form.lastName, companyName: form.companyName,
          homeShopId: form.homeShopId || null, preferredChannel: form.preferredChannel, notes: form.notes, contacts,
        } }, () => setOpen(false));
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className={labelClass}>Customer is<select className={inputClass} value={form.kind} onChange={set('kind')}><option value="person">A person</option><option value="business">A business</option></select></label>
        <label className={labelClass}>First name<input className={inputClass} value={form.firstName} onChange={set('firstName')} autoComplete="off" /></label>
        <label className={labelClass}>Last name<input className={inputClass} value={form.lastName} onChange={set('lastName')} autoComplete="off" /></label>
        <label className={labelClass}>Company<input className={inputClass} value={form.companyName} onChange={set('companyName')} autoComplete="off" /></label>
        <label className={labelClass}>Home shop<select className={inputClass} value={form.homeShopId} onChange={set('homeShopId')}><option value="">None</option>{shops.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label className={labelClass}>Reach them by<select className={inputClass} value={form.preferredChannel} onChange={set('preferredChannel')}><option value="sms">Text</option><option value="email">Email</option><option value="phone">Phone call</option></select></label>
        <label className={labelClass}>Add a mobile<input className={inputClass} inputMode="tel" placeholder="(916) 555-0100" value={form.newMobile} onChange={set('newMobile')} autoComplete="off" /></label>
        <label className={labelClass}>Add an email<input className={inputClass} type="email" value={form.newEmail} onChange={set('newEmail')} autoComplete="off" /></label>
      </div>
      <label className={labelClass}>Staff notes (never shown to the customer)<textarea className={`${inputClass} h-20 py-2`} value={form.notes} onChange={set('notes')} /></label>
      <FormError error={save.error} />
      <div className="flex gap-2">
        <button type="submit" disabled={save.pending} className={pillClass}>{save.pending ? 'Saving' : 'Save changes'}</button>
        <button type="button" className={`${pillClass} bg-transparent shadow-none`} onClick={() => { setOpen(false); save.reset(); }}>Cancel</button>
      </div>
    </form>
  );
}
