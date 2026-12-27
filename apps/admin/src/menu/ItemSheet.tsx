import { useRef, useState } from 'react';
import { Field, FormError, inputClass, parseRupees } from '@foodcourt/finance-ui';
import { deleteShopImage, newRequestKey, shopAdmin } from '@foodcourt/firebase-client/shop-admin';
import { ALLERGENS, MENU_PRICE_MAX_PAISE, MENU_PRICE_MIN_PAISE, formatPaise, isFavourite, type AllergenKey, type MenuCategory, type MenuItem } from '@foodcourt/shared';
import { Sheet, cx, run } from '@foodcourt/ui';
import { useLocal } from '../lib/store';
import { PhotoField } from './PhotoField';
import { OUTLINE_BUTTON, REMOVE_BUTTON, SAVE_BUTTON } from './formStyles';

export interface ItemTarget {
  /** Changes every time the sheet opens, so a fresh form never shows the last dish's text. */
  seq: number;
  item: MenuItem | null;
  categoryId: string;
}

/** Add or edit one dish: photo, name, price, veg, section and a short description. */
export function ItemSheet({ open, onClose, target, categories, vendorId }: { open: boolean; onClose: () => void; target: ItemTarget; categories: MenuCategory[]; vendorId: string }) {
  return (
    <Sheet open={open} onClose={onClose} title={target.item ? 'Edit dish' : 'Add a dish'} description={target.item?.name}>
      <ItemForm key={target.seq} target={target} categories={categories} vendorId={vendorId} onDone={onClose} />
    </Sheet>
  );
}

const rupeeText = (paise: number) => String(paise / 100);

/** Diners see this exact price on the menu; Qrave's fee is a separate line in the cart. */
function appHint(price: string, fee: number): string {
  const paise = parseRupees(price);
  const base = '₹1 to ₹5,000. New orders only.';
  return paise === null || fee === 0 ? base : `Diners see ${formatPaise(paise)} on the menu. The Qrave fee is added in the cart. ${base}`;
}

function ItemForm({ target, categories, vendorId, onDone }: { target: ItemTarget; categories: MenuCategory[]; vendorId: string; onDone: () => void }) {
  const { item } = target;
  const fee = useLocal((s) => s.config.platformFeePaise || 0);
  const requestKey = useRef(newRequestKey());
  const [name, setName] = useState(item?.name ?? '');
  const [price, setPrice] = useState(item ? rupeeText(item.pricePaise) : '');
  const [veg, setVeg] = useState(item?.veg ?? true);
  const [categoryId, setCategoryId] = useState(target.categoryId);
  const [desc, setDesc] = useState(item?.desc ?? '');
  const [photo, setPhoto] = useState<string | null>(item?.imageUrl ?? null);
  const [favourite, setFavourite] = useState(item ? isFavourite(item) : false);
  // null: the shop has not said, and customers are told to ask at the counter.
  const [allergens, setAllergens] = useState<AllergenKey[] | null>(item?.allergens ?? null);
  const [prep, setPrep] = useState(item?.prepMin ? String(item.prepMin) : '');
  const [oddPrice, setOddPrice] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const save = async () => {
    const pricePaise = parseRupees(price);
    if (name.trim().length < 2) return setError('Give the dish a name.');
    if (pricePaise === null || pricePaise < MENU_PRICE_MIN_PAISE || pricePaise > MENU_PRICE_MAX_PAISE) return setError('Enter a price between ₹1 and ₹5,000.');
    const prepMin = prep ? Number(prep) : null;
    if (prepMin !== null && (prepMin < 1 || prepMin > 120)) return setError('Waiting time must be between 1 and 120 minutes.');
    // 1200 typed for 120 would be charged to customers at once, so a big jump is asked about first.
    if (item && !oddPrice && (pricePaise > item.pricePaise * 2 || pricePaise * 2 < item.pricePaise)) return setOddPrice(true);
    setError('');
    setSaving(true);
    const ok = await run(
      shopAdmin({ action: 'SAVE_ITEM', requestKey: requestKey.current, categoryId, itemId: item?.id, name, pricePaise, veg, desc: desc.trim() || null, imageUrl: photo, favourite, prepMin, allergens })
    );
    setSaving(false);
    if (ok) {
      // The old picture is only deleted once the server has taken the new one.
      if (item?.imageUrl && item.imageUrl !== photo) void deleteShopImage(item.imageUrl);
      onDone();
    }
  };

  const remove = async () => {
    if (!item) return;
    setSaving(true);
    const ok = await run(shopAdmin({ action: 'DELETE_ITEM', itemId: item.id }));
    setSaving(false);
    if (ok) {
      void deleteShopImage(item.imageUrl);
      onDone();
    }
  };

  return (
    <form
      className="space-y-4 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <PhotoField vendorId={vendorId} value={photo} onChange={setPhoto} label="Dish photo" />
      <Field label="Dish name">{(id) => <input id={id} className={inputClass} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Paneer Roll" autoComplete="off" />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Counter price (₹)" hint={appHint(price, fee)}>
          {(id) => <input id={id} className={inputClass} value={price} inputMode="decimal" onChange={(e) => {
            setPrice(e.target.value);
            setOddPrice(false);
          }} placeholder="120" autoComplete="off" />}
        </Field>
        <Field label="Section">
          {(id) => (
            <select id={id} className={inputClass} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink">Type</legend>
        <div className="flex gap-2">
          {([true, false] as const).map((v) => (
            <button
              key={String(v)}
              type="button"
              aria-pressed={veg === v}
              onClick={() => setVeg(v)}
              className={cx(
                'pressable flex h-11 items-center justify-center gap-2 rounded-[12px] px-5 text-[0.9375rem] font-bold ring-1 ring-inset transition-colors',
                veg === v ? (v ? 'bg-ready-tint text-ready ring-ready/40' : 'bg-danger-tint text-danger ring-danger/40') : 'bg-surface text-ink-2 ring-line-strong'
              )}
            >
              <span className={cx('h-3 w-3 rounded-full', v ? 'bg-veg' : 'bg-nonveg')} /> {v ? 'Veg' : 'Non-veg'}
            </button>
          ))}
        </div>
      </fieldset>

      <Field label="Short description (optional)">
        {(id) => <textarea id={id} className={cx(inputClass, 'h-24 resize-none py-3')} value={desc} maxLength={200} onChange={(e) => setDesc(e.target.value)} placeholder="Grilled paneer, onions and mint chutney" />}
      </Field>

      <fieldset>
        <legend className="text-sm font-medium text-ink">Contains (for people with allergies)</legend>
        <p className="mt-0.5 text-[0.8125rem] text-ink-3">Only tick what you are sure of. If you leave this empty, customers are told to ask at the counter.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {(Object.keys(ALLERGENS) as AllergenKey[]).map((k) => {
            const on = Boolean(allergens?.includes(k));
            return (
              <button key={k} type="button" aria-pressed={on} onClick={() => setAllergens((a) => (on ? (a ?? []).filter((x) => x !== k) : [...(a ?? []), k]))} className={cx('pressable h-11 rounded-full px-4 text-[0.875rem] font-semibold ring-1 ring-inset', on ? 'bg-prep-tint text-prep ring-prep/40' : 'bg-surface text-ink-2 ring-line-strong')}>
                {ALLERGENS[k]}
              </button>
            );
          })}
        </div>
        <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-2.5 text-[0.875rem] text-ink">
          <input type="checkbox" checked={allergens !== null && allergens.length === 0} onChange={(e) => setAllergens(e.target.checked ? [] : null)} className="h-5 w-5 accent-[rgb(var(--accent-ink))]" />
          I checked: it contains none of these
        </label>
      </fieldset>

      <Field label="Waiting time for this dish (minutes, optional)" hint="Fill this only if it takes longer or shorter than your usual time.">
        {(id) => <input id={id} className={inputClass} inputMode="numeric" value={prep} onChange={(e) => setPrep(e.target.value.replace(/\D/g, '').slice(0, 3))} autoComplete="off" />}
      </Field>

      <button
        type="button"
        role="switch"
        aria-checked={favourite}
        onClick={() => setFavourite((v) => !v)}
        className="pressable flex w-full items-center justify-between gap-3 rounded-[14px] bg-surface px-4 py-3 text-left ring-1 ring-inset ring-line/80"
      >
        <span>
          <span className="block text-base font-semibold text-ink">Everyone's favourite</span>
          <span className="block text-sm text-ink-3">Shows in the Everyone's Fav tab at the top of the menu.</span>
        </span>
        <span className={cx('relative h-7 w-12 shrink-0 rounded-full transition-colors', favourite ? 'bg-accent' : 'bg-line-strong')}>
          <span className={cx('absolute left-0 top-1 h-5 w-5 rounded-full bg-white shadow transition-transform', favourite ? 'translate-x-6' : 'translate-x-1')} />
        </span>
      </button>

      <FormError text={error} />
      {oddPrice && item && (
        <p role="alert" className="rounded-[14px] bg-prep-tint px-4 py-3 text-[0.9375rem] font-semibold leading-snug text-prep">
          The price goes from {formatPaise(item.pricePaise)} to {formatPaise(parseRupees(price) ?? 0)}. Is that right? Customers pay the new price from now on.
        </p>
      )}
      <button type="submit" disabled={saving} className={SAVE_BUTTON}>
        {saving ? 'Saving…' : oddPrice ? 'Yes, save this price' : item ? 'Save changes' : 'Add dish'}
      </button>
      {item &&
        (confirmRemove ? (
          <div className="space-y-2">
            <p className="text-center text-[0.875rem] font-semibold text-ink">Remove it from the menu?</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={OUTLINE_BUTTON + ' !h-[52px] !rounded-[14px] !w-full'} onClick={() => setConfirmRemove(false)} disabled={saving}>
                Keep it
              </button>
              <button type="button" className={REMOVE_BUTTON + ' bg-danger-tint'} onClick={() => void remove()} disabled={saving}>
                {saving ? 'Removing…' : 'Yes, remove'}
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className={REMOVE_BUTTON} onClick={() => setConfirmRemove(true)} disabled={saving}>
            Remove this dish
          </button>
        ))}
    </form>
  );
}
