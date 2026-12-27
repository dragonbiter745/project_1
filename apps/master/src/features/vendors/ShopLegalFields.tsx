import type { ReactNode } from 'react';

export interface LegalValues {
  fssai: string;
  gstin: string;
  ownerName: string;
  ownerPhone: string;
  legalName: string;
  address: string;
  bankHolder: string;
  bankAccount: string;
  ifsc: string;
  upiId: string;
}
export const EMPTY_DETAILS: LegalValues = { fssai: '', gstin: '', ownerName: '', ownerPhone: '', legalName: '', address: '', bankHolder: '', bankAccount: '', ifsc: '', upiId: '' };

/** The first thing wrong, in words, or null. Everything may be left empty and filled in later. The server checks again. */
export function detailsReady(v: LegalValues): string | null {
  if (v.fssai && !/^\d{14}$/.test(v.fssai)) return 'The food licence (FSSAI) number has 14 digits.';
  if (v.gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v.gstin)) return 'That GST number does not look right. It has 15 letters and digits.';
  if (v.ownerPhone && !/^[6-9]\d{9}$/.test(v.ownerPhone)) return "The owner's phone number has 10 digits.";
  if (v.bankAccount && !/^\d{9,18}$/.test(v.bankAccount)) return 'A bank account number has 9 to 18 digits.';
  if (v.ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(v.ifsc)) return 'That IFSC code does not look right. It looks like HDFC0001234.';
  if (v.bankAccount && !v.ifsc) return 'Add the IFSC code for that bank account.';
  if (v.upiId && !/^[\w.-]{2,60}@[A-Za-z]{2,30}$/.test(v.upiId)) return 'That UPI ID does not look right.';
  return null;
}

const input = 'h-12 w-full rounded-field bg-surface px-3.5 text-base text-ink ring-1 ring-inset ring-line-strong outline-none placeholder:text-ink-3 focus:ring-2 focus:ring-accent/60';

function Line({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-ink">{label}</span>
      <span className="mt-1.5 block">{children}</span>
      {hint && <span className="mt-1 block text-[0.8125rem] text-ink-3">{hint}</span>}
    </label>
  );
}

/** Licence, GST, owner and bank: folded away when adding a shop, open when editing one. */
export function ShopLegalFields({ values: v, onChange, open = false }: { values: LegalValues; onChange: (v: LegalValues) => void; open?: boolean }) {
  const set = (k: keyof LegalValues, clean: (t: string) => string = (t) => t) => (e: { target: { value: string } }) => onChange({ ...v, [k]: clean(e.target.value) });
  const digits = (max: number) => (t: string) => t.replace(/\D/g, '').slice(0, max);
  const code = (max: number) => (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, max);
  return (
    <details open={open || undefined} className="group rounded-field ring-1 ring-inset ring-line-strong">
      <summary className="flex min-h-12 cursor-pointer items-center px-3.5 text-sm font-semibold text-ink">Licence, GST and bank details {!open && <span className="ml-1 font-normal text-ink-3">(can wait)</span>}</summary>
      <div className="space-y-4 px-3.5 pb-4 pt-1">
        <Line label="Food licence number (FSSAI)" hint="14 digits. Customers see it with the menu.">
          <input inputMode="numeric" autoComplete="off" value={v.fssai} onChange={set('fssai', digits(14))} className={input} />
        </Line>
        <Line label="GST number (if they have one)">
          <input autoComplete="off" value={v.gstin} onChange={set('gstin', code(15))} className={input} />
        </Line>
        <div className="grid gap-4 sm:grid-cols-2">
          <Line label="Owner's name">
            <input autoComplete="off" maxLength={80} value={v.ownerName} onChange={set('ownerName')} className={input} />
          </Line>
          <Line label="Owner's phone">
            <input inputMode="tel" autoComplete="off" value={v.ownerPhone} onChange={set('ownerPhone', digits(10))} className={input} />
          </Line>
        </div>
        <Line label="Registered business name">
          <input autoComplete="off" maxLength={120} value={v.legalName} onChange={set('legalName')} className={input} />
        </Line>
        <Line label="Address">
          <input autoComplete="off" maxLength={300} value={v.address} onChange={set('address')} className={input} />
        </Line>
        <div className="grid gap-4 sm:grid-cols-2">
          <Line label="Bank account number">
            <input inputMode="numeric" autoComplete="off" value={v.bankAccount} onChange={set('bankAccount', digits(18))} className={input} />
          </Line>
          <Line label="IFSC code">
            <input autoComplete="off" value={v.ifsc} onChange={set('ifsc', code(11))} className={input} />
          </Line>
          <Line label="Name on the account">
            <input autoComplete="off" maxLength={120} value={v.bankHolder} onChange={set('bankHolder')} className={input} />
          </Line>
          <Line label="UPI ID">
            <input autoComplete="off" value={v.upiId} onChange={set('upiId', (t) => t.trim())} className={input} />
          </Line>
        </div>
      </div>
    </details>
  );
}
