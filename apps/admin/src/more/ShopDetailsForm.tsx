import { useState } from 'react';
import { Field, FormError, inputClass } from '@foodcourt/finance-ui';
import { deleteShopImage, shopAdmin } from '@foodcourt/firebase-client/shop-admin';
import { getIstDateKey, type Vendor } from '@foodcourt/shared';
import { run } from '@foodcourt/ui';
import { PhotoField } from '../menu/PhotoField';
import { SAVE_BUTTON } from '../menu/formStyles';
import { HolidayFields, WeekFields, type Week } from './HoursFields';

/** Logo, hours (with days off and holidays), waiting time, where the counter is, and the numbers the law wants shown. */
export function ShopDetailsForm({ vendor }: { vendor: Vendor }) {
  const [logo, setLogo] = useState<string | null>(vendor.logoUrl ?? null);
  const [open, setOpen] = useState(vendor.hours?.open ?? '09:00');
  const [close, setClose] = useState(vendor.hours?.close ?? '22:00');
  const [week, setWeek] = useState<Week>(vendor.hours?.week ?? {});
  const [holidays, setHolidays] = useState<string[]>((vendor.hours?.holidays ?? []).filter((d) => d >= getIstDateKey()));
  const [prep, setPrep] = useState(String(vendor.defaultPrepMin ?? 10));
  const [counterNote, setCounterNote] = useState(vendor.counterNote ?? '');
  const [fssai, setFssai] = useState(vendor.fssai ?? '');
  const [gstin, setGstin] = useState(vendor.gstin ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const save = async () => {
    const defaultPrepMin = Number(prep);
    if (!open || !close) return setError('Choose opening and closing time.');
    if (open === close) return setError('Opening and closing time cannot be the same.');
    if (Object.values(week).some((d) => d && (!d.open || !d.close || d.open === d.close))) return setError('Check the days with different times: opening and closing cannot be empty or the same.');
    if (Object.values(week).filter((d) => d === null).length === 7) return setError('Every day is marked closed. Leave at least one day open.');
    if (!Number.isInteger(defaultPrepMin) || defaultPrepMin < 1 || defaultPrepMin > 120) return setError('Preparation time must be between 1 and 120 minutes.');
    if (fssai && !/^\d{14}$/.test(fssai)) return setError('An FSSAI number has 14 digits.');
    setError('');
    setSaving(true);
    const ok = await run(shopAdmin({ action: 'UPDATE_SETTINGS', open, close, week, holidays, defaultPrepMin, fulfilmentMode: 'pickup', logoUrl: logo, counterNote: counterNote.trim(), fssai, gstin: gstin.trim().toUpperCase() }));
    setSaving(false);
    if (ok) {
      if (vendor.logoUrl && vendor.logoUrl !== logo) void deleteShopImage(vendor.logoUrl);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    }
  };

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <PhotoField vendorId={vendor.id} value={logo} onChange={setLogo} label="Logo" shape="round" />
      <Field label="Where is your counter?" hint="Customers see this on their order, so they know where to go.">
        {(id) => <input id={id} className={inputClass} value={counterNote} maxLength={80} onChange={(e) => setCounterNote(e.target.value)} placeholder="Ground floor, next to the stairs" autoComplete="off" />}
      </Field>
      <div>
        <p className="mb-1.5 text-sm font-medium text-ink">Usual hours</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Opens at">{(id) => <input id={id} type="time" className={inputClass} value={open} onChange={(e) => setOpen(e.target.value)} />}</Field>
          <Field label="Closes at">{(id) => <input id={id} type="time" className={inputClass} value={close} onChange={(e) => setClose(e.target.value)} />}</Field>
        </div>
      </div>
      <WeekFields usual={{ open, close }} week={week} onChange={setWeek} />
      <HolidayFields days={holidays} onChange={setHolidays} />
      <Field label="Usual waiting time (minutes)" hint="Counted from when the kitchen accepts. The kitchen can change it on a busy day, or add minutes to one order.">
        {(id) => <input id={id} className={inputClass} inputMode="numeric" value={prep} onChange={(e) => setPrep(e.target.value.replace(/\D/g, '').slice(0, 3))} />}
      </Field>
      <Field label="FSSAI licence number" hint="14 digits, from your food licence. Shown to customers with your menu.">
        {(id) => <input id={id} className={inputClass} inputMode="numeric" value={fssai} onChange={(e) => setFssai(e.target.value.replace(/\D/g, '').slice(0, 14))} autoComplete="off" />}
      </Field>
      <Field label="GSTIN (if you have one)">
        {(id) => <input id={id} className={inputClass} value={gstin} maxLength={15} onChange={(e) => setGstin(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} autoComplete="off" />}
      </Field>
      <FormError text={error} />
      <button type="submit" disabled={saving} className={SAVE_BUTTON}>
        {saving ? 'Saving…' : saved ? 'Saved' : 'Save shop details'}
      </button>
    </form>
  );
}
