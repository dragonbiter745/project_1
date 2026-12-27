import { useState } from 'react';
import { Monitor } from 'lucide-react';
import { staffSignOut, type StaffUser } from '@foodcourt/firebase-client/staff';
import { ConfirmSheet, Skeleton } from '@foodcourt/ui';
import { useLocal } from '../lib/store';
import { KitchenLoginForm } from './KitchenLoginForm';
import { ShopDetailsForm } from './ShopDetailsForm';
import { SignOutKitchens } from './SignOutKitchens';
import { StaffPins } from './StaffPins';

/** Where the kitchen app lives (its own site and login); the owner passes this address to staff. */
const KITCHEN_URL = ((import.meta.env.VITE_VENDOR_URL as string | undefined) ?? 'https://vendor.getqrave.in').replace(/\/$/, '');

/** Settings, like the canvas (O5 / P4): shop details, the kitchen app's login, and the account. */
export function More({ staff, vendorId }: { staff: StaffUser; vendorId: string }) {
  const vendor = useLocal((s) => s.vendors.find((v) => v.id === vendorId) ?? null);
  const [copied, setCopied] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(KITCHEN_URL).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="space-y-4 md:space-y-5">
      <header>
        <h1 className="font-display text-[1.75rem] font-bold leading-none tracking-tight text-ink md:text-[2.125rem]">Settings</h1>
        <p className="mt-1 text-[0.8125rem] text-ink-3">Shop details, staff PINs, the kitchen login, and your account</p>
      </header>

      <div className="grid items-start gap-4 md:grid-cols-2 md:gap-5">
        <section className="rounded-[20px] bg-surface p-5 shadow-card ring-1 ring-inset ring-line/70 md:p-6" aria-labelledby="details-h">
          <h2 id="details-h" className="mb-4 text-[1.1875rem] font-bold tracking-tight text-ink">Shop details</h2>
          {vendor ? <ShopDetailsForm key={vendor.id} vendor={vendor} /> : <Skeleton className="h-64 w-full rounded-card" />}
        </section>

        <div className="space-y-4 md:space-y-5">
        <section className="rounded-[20px] bg-surface p-5 shadow-card ring-1 ring-inset ring-line/70 md:p-6" aria-labelledby="staff-h">
          <StaffPins />
        </section>
        <section className="rounded-[20px] bg-surface p-5 ring-2 ring-inset ring-ink md:p-6" aria-labelledby="kitchen-h">
          <h2 id="kitchen-h" className="text-[1.1875rem] font-bold tracking-tight text-ink">Kitchen app login</h2>
          <p className="mt-1.5 text-[0.8438rem] leading-relaxed text-ink-2">
            Your staff take and prepare orders in the kitchen app, a separate site on the counter tablet. You set its password here. The kitchen login cannot see your payouts or change the menu.
          </p>
          <div className="mt-4 flex items-center gap-3 rounded-[14px] bg-surface-2 p-3.5">
            <Monitor className="h-5 w-5 shrink-0 text-ink-2" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-[0.875rem] font-bold text-ink">Kitchen app address</p>
              <p className="truncate text-[0.8125rem] text-ink-3">{KITCHEN_URL.replace(/^https?:\/\//, '')}</p>
            </div>
            <button type="button" onClick={copy} className="pressable h-11 shrink-0 rounded-[12px] bg-surface px-4 text-[0.875rem] font-bold text-ink ring-1 ring-inset ring-line-strong">
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <div className="mt-4">
            <KitchenLoginForm />
          </div>
          <SignOutKitchens />
        </section>
        </div>
      </div>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-surface p-5 shadow-card ring-1 ring-inset ring-line/70 md:px-6">
        <div className="min-w-0">
          <p className="text-[0.8125rem] text-ink-3">Signed in to shop admin as</p>
          <p className="break-all text-[1.0625rem] font-bold text-ink">{staff.email}</p>
        </div>
        <button type="button" onClick={() => setLeaving(true)} className="pressable h-11 rounded-[12px] bg-surface px-5 text-[0.9375rem] font-bold text-ink ring-1 ring-inset ring-ink">
          Sign out
        </button>
      </section>
      <ConfirmSheet open={leaving} title="Sign out of shop admin?" body="The kitchen screen stays signed in." yes="Sign out" no="Stay" onYes={() => void staffSignOut()} onClose={() => setLeaving(false)} />
    </div>
  );
}
