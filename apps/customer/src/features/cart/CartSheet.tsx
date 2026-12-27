import { useEffect, useMemo, useState } from 'react';
import { notify } from '../../lib/toast';
import { ArrowRight, ChevronRight, Gift, ShoppingBag, TicketPercent, Trash2, X } from 'lucide-react';
import { LegalLink } from '../ui/LegalLinks';
import { calculatePointsEarned, computeOrderTotals, formatPaise, isOpenAt, thumbUrlOf, withDiscount, type CartItem, type MenuItem } from '@foodcourt/shared';
import { couponLines, previewSaving, useCoupon } from '../coupons/couponStore';
import { Button, QtyStepper, Sheet } from '@foodcourt/ui';
import { cx } from '../../lib/format';
import { jsonEqual, useLocal } from '../../lib/store';
import { useOnline } from '../../lib/useOnline';
import { selectMember, useAuth } from '../../lib/authStore';
import { SignInNudge } from '../auth/SignInNudge';
import { preloadCheckout, useCheckout } from '../checkout/useCheckout';
import { isWebMode } from '../session/orderMode';
import { placeLabel, type TableSession } from '../session/useTableSession';
import { pairingsFor } from './pairings';
import { openDish } from '../menu/dishStore';
import { toneOfItem } from '../menu/tones';
import { useNav } from '../nav/navStore';
import { useUi } from '../ui/uiStore';
import { useCart } from './cartStore';

type Blocked = 'sold-out' | 'paused' | 'gone';

export function CartSheet({ session }: { session: TableSession | null }) {
  const open = useUi((s) => s.open.cart);
  const hide = useUi((s) => s.hide);
  const show = useUi((s) => s.show);
  const items = useCart((s) => s.items);
  const add = useCart((s) => s.add);
  const decrement = useCart((s) => s.decrement);
  const setNote = useCart((s) => s.setNote);
  const restore = useCart((s) => s.restore);
  const clear = useCart((s) => s.clear);
  const vendors = useLocal((s) => s.vendors, jsonEqual);
  const availability = useLocal((s) => s.availability, jsonEqual);
  const config = useLocal((s) => s.config, jsonEqual);
  const member = useAuth(selectMember);
  const online = useOnline();
  const { checkout, pending } = useCheckout(session);

  const list = useMemo(() => Object.values(items), [items]);
  const totals = useMemo(() => computeOrderTotals({ items: list, config }), [list, config]);
  // Coupons are paid by the court and only work online; the server re-checks this one at checkout.
  const coupon = useCoupon((s) => s.preview);
  const clearCoupon = useCoupon((s) => s.clear);
  const menus = useLocal((s) => s.menus);
  const saving = useMemo(
    () => (coupon && config.flags.paymentsEnabled ? previewSaving(coupon, couponLines(list, menus), totals.totalPaise) : null),
    [coupon, config.flags.paymentsEnabled, list, menus, totals.totalPaise]
  );
  const discountPaise = saving?.ok ? saving.discountPaise : 0;
  const payable = withDiscount(totals, discountPaise);
  const points = calculatePointsEarned(totals.subtotalPaise, config.pointsPerRupee);
  const popular = useLocal((s) => s.popular, jsonEqual);
  const go = useNav((s) => s.go);
  const photoOf = (vendorId: string, itemId: string) => {
    const url = menus[vendorId]?.categories.flatMap((c) => c.items).find((i) => i.id === itemId)?.imageUrl;
    return url ? (thumbUrlOf(url) ?? url) : null;
  };
  // Dishes that go with what is in the cart (a drink, something sweet, a side), then the shop's best sellers.
  const suggestions = useMemo(
    () =>
      pairingsFor({
        cart: list,
        menus,
        openVendors: new Set(vendors.filter((v) => v.acceptingOrders).map((v) => v.id)),
        unavailable: (vendorId, itemId) => Boolean(availability[vendorId]?.unavailable[itemId]),
        popular: (vendorId) => popular?.[vendorId],
      }),
    [list, menus, vendors, availability, popular]
  );
  // Grouped by the shop each dish belongs to, not by the shops in today's catalogue: a dish added from a shop that has
  // since left the list must still show (and be removable), never sit unseen in the total.
  const groups = useMemo(
    () =>
      [...new Set(list.map((i) => i.vendorId))].map((id) => ({
        id,
        vendor: vendors.find((v) => v.id === id) ?? null,
        items: list.filter((i) => i.vendorId === id),
      })),
    [list, vendors]
  );

  // The server re-checks all of this; surfacing it here saves a failed payment attempt.
  const blockedReason = (item: CartItem): Blocked | null => {
    const shop = vendors.find((v) => v.id === item.vendorId);
    if (!shop) return 'gone';
    if (!shop.acceptingOrders) return 'paused';
    if (availability[item.vendorId]?.unavailable[item.itemId]) return 'sold-out';
    return null;
  };
  const hasBlocked = list.some((i) => blockedReason(i) !== null);
  const payBlocker = config.flags.maintenance
    ? 'Ordering is paused for a few minutes. Please try again shortly.'
    : isWebMode && !config.flags.paymentsEnabled
    ? 'Online orders are paused right now. Please order at the shop counter.'
    : !online
    ? "You're offline. Reconnect to pay."
    : hasBlocked
      ? 'Remove unavailable items to continue.'
      : null;

  useEffect(() => {
    if (open) preloadCheckout(config.flags.paymentsEnabled);
  }, [open, config.flags.paymentsEnabled]);

  const close = () => hide('cart');

  const removeOne = (item: CartItem) => {
    decrement(item.itemId);
    if (item.qty > 1) return;
    notify(`Removed ${item.name}`, { action: { label: 'Undo', onClick: () => restore([item]) } });
  };

  // Every dish that cannot be ordered right now, taken out in one tap.
  const removeUnavailable = () => {
    const gone = list.filter((i) => blockedReason(i) !== null);
    if (gone.length === 0) return;
    for (const item of gone) for (let n = 0; n < item.qty; n++) decrement(item.itemId);
    notify(`Removed ${gone.length} unavailable ${gone.length === 1 ? 'dish' : 'dishes'}`, { action: { label: 'Undo', onClick: () => restore(gone) } });
  };
  const clearAll = () => {
    const snapshot = list;
    clear();
    notify('Cart cleared', { action: { label: 'Undo', onClick: () => restore(snapshot) } });
  };

  return (
    <Sheet
      page
      open={open}
      onClose={close}
      title="Your order"
      description={`${placeLabel(session)} · One payment for every shop`}
      footer={
        list.length > 0 ? (
          <div>
            {payBlocker && (
              <p role="status" className="mb-2.5 text-center text-sm font-medium text-danger">
                {payBlocker}
              </p>
            )}
            <button
              type="button"
              disabled={payBlocker !== null || pending}
              onClick={() => checkout(list, payable, discountPaise > 0 ? coupon?.coupon.code : undefined)}
              className="pressable flex h-[60px] w-full items-center justify-between rounded-[18px] bg-accent px-5 text-[17px] font-extrabold text-ink shadow-[0_4px_0_rgb(var(--ink))] disabled:opacity-60"
            >
              <span>
                Pay {formatPaise(payable.totalPaise)}
                {discountPaise > 0 && <span className="ml-1.5 text-sm font-medium line-through opacity-60">{formatPaise(totals.totalPaise)}</span>}
              </span>
              <span className="flex items-center gap-1.5">{pending ? 'Placing…' : 'Place order'} <ArrowRight className="h-5 w-5" strokeWidth={2.6} /></span>
            </button>
            {isWebMode && (
              <p className="mt-2 text-center text-xs text-ink-3">Collect at the shop counter when your token is ready.</p>
            )}
            <p className="mt-2 text-center text-xs text-ink-3">
              By paying, you agree to the <LegalLink page="terms" /> and <LegalLink page="refunds">refund policy</LegalLink>.
            </p>
          </div>
        ) : undefined
      }
    >
      {list.length === 0 ? (
        <div className="px-4 py-12 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-surface-2 text-ink-3">
            <ShoppingBag className="h-5 w-5" strokeWidth={1.75} />
          </span>
          <p className="mt-4 text-base font-semibold text-ink">Your cart is empty</p>
          <p className="mt-1 text-sm text-ink-3">Add dishes from any shop and they'll show up here.</p>
          <Button variant="outline" className="mt-5" onClick={close}>
            Browse menu
          </Button>
        </div>
      ) : (
        <>
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[15px] font-bold text-ink-2">
              {list.reduce((n, i) => n + i.qty, 0)} {list.reduce((n, i) => n + i.qty, 0) === 1 ? 'item' : 'items'}
            </p>
            {hasBlocked && (
              <button type="button" onClick={removeUnavailable} className="pressable mr-auto ml-3 inline-flex h-10 items-center rounded-full bg-danger-tint px-3.5 text-[13.5px] font-bold text-danger">
                Remove unavailable
              </button>
            )}
            <button type="button" onClick={clearAll} className="pressable inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-[14px] font-bold text-danger ring-1 ring-inset ring-danger/30">
              <Trash2 className="h-4 w-4" strokeWidth={2.2} />
              Clear cart
            </button>
          </div>
          <div className="space-y-5">
            {groups.map(({ id, vendor, items: vendorItems }) => (
              <section key={id} aria-label={vendor?.name ?? 'Shop not available'}>
                <div className={cx('mb-3 rounded-[20px] px-4 py-3.5', vendor ? 'bg-[rgb(var(--plum))] text-[rgb(var(--plum-ink))]' : 'bg-danger-tint text-ink')}>
                  <h3 className="text-[17px] font-extrabold">{vendor ? `${vendor.name} · Pickup` : 'Shop not available'}</h3>
                  <p className="text-[13px] opacity-80">{vendor ? (vendor.acceptingOrders && isOpenAt(vendor.hours) ? `Ready in ~${vendor.defaultPrepMin} min · we'll call your token` : vendor.acceptingOrders ? `Closed now · opens at ${vendor.hours.open}` : 'Not taking orders right now') : "These dishes are from a shop that isn't taking orders on Qrave. Remove them to continue."}</p>
                </div>
                <ul className="divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-surface px-3">
                  {vendorItems.map((item) => (
                    <CartLine
                      key={item.id}
                      item={item}
                      photo={photoOf(item.vendorId, item.itemId)}
                      blocked={blockedReason(item)}
                      onAdd={() =>
                        add({ id: item.itemId, name: item.name, pricePaise: item.pricePaise, veg: item.veg }, item.vendorId)
                      }
                      onRemove={() => removeOne(item)}
                      onNote={(note) => setNote(item.itemId, note)}
                    />
                  ))}
                </ul>
                {vendor && (
                  <button type="button" onClick={() => { close(); go({ name: 'shop', vendorId: vendor.id }); }} className="pressable mt-2 flex h-12 w-full items-center justify-center rounded-[16px] text-[14.5px] font-bold text-accent-ink">
                    + Add more from {vendor.name}
                  </button>
                )}
              </section>
            ))}
          </div>

          {suggestions.length > 0 && (
            <section aria-label="Complete your meal" className="mt-5">
              <h3 className="mb-0.5 text-[18px] font-extrabold text-ink">Complete your meal</h3>
              <p className="mb-3 text-[13px] text-ink-3">Picked to go with what is in your cart</p>
              <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2">
                {suggestions.map(({ item, vendorId, reason }) => (
                  <li key={item.id} className="w-[148px] shrink-0 snap-start overflow-hidden rounded-[18px] border border-line bg-surface">
                    <button
                      type="button"
                      aria-label={`${item.name}. Open for details`}
                      onClick={() => {
                        const menu = menus[vendorId];
                        if (!menu) return;
                        const shop = vendors.find((v) => v.id === vendorId);
                        openDish({ item, vendorId, blocked: !shop?.acceptingOrders || Boolean(availability[vendorId]?.unavailable[item.id]), ...toneOfItem(menu.categories, item.id) });
                      }}
                      className="block w-full text-left"
                    >
                      <div className="relative h-[104px] bg-surface-2">
                        {item.imageUrl && <img src={thumbUrlOf(item.imageUrl) ?? item.imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" />}
                        <span className="absolute left-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-extrabold text-ink backdrop-blur">{reason}</span>
                      </div>
                      <p className="line-clamp-2 min-h-[2.6em] px-3 pt-2.5 text-[14px] font-bold leading-tight text-ink">{item.name}</p>
                    </button>
                    <div className="flex items-center justify-between px-3 pb-3 pt-2">
                      <b className="font-display text-[17px] tabular-nums text-ink">{formatPaise(item.pricePaise)}</b>
                      <button
                        type="button"
                        aria-label={`Add ${item.name}`}
                        onClick={() => add({ id: item.id, name: item.name, pricePaise: item.pricePaise, veg: item.veg }, vendorId)}
                        className="pressable h-9 rounded-[10px] border-[1.5px] border-[#C2410C] bg-accent-tint px-4 text-[13px] font-extrabold tracking-wide text-accent-ink"
                      >
                        ADD
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}


          {config.flags.paymentsEnabled && (
            <CouponRow
              code={coupon?.coupon.code ?? null}
              discountPaise={discountPaise}
              reason={saving && !saving.ok ? saving.reason : null}
              onOpen={() => show('coupons')}
              onRemove={clearCoupon}
            />
          )}

          <dl className="mt-4 space-y-2.5 rounded-[20px] border border-line bg-surface p-4 text-[15px]">
            <div className="flex justify-between text-ink-2">
              <dt>Dish prices · {list.reduce((n, i) => n + i.qty, 0)} {list.reduce((n, i) => n + i.qty, 0) === 1 ? 'item' : 'items'}</dt>
              <dd className="tabular-nums">{formatPaise(totals.subtotalPaise)}</dd>
            </div>
            <div className="flex justify-between text-ink-3">
              <dt>{config.taxInclusive ? `Includes GST (${config.gstPct}%)` : `GST (${config.gstPct}%)`}</dt>
              <dd className="tabular-nums">{formatPaise(totals.taxPaise)}</dd>
            </div>
            {totals.platformFeePaise > 0 && (
              <div className="flex justify-between text-ink-2">
                <dt>Qrave fee · {formatPaise(config.platformFeePaise)} × {list.reduce((n, i) => n + i.qty, 0)} {list.reduce((n, i) => n + i.qty, 0) === 1 ? 'dish' : 'dishes'}</dt>
                <dd className="tabular-nums">{formatPaise(totals.platformFeePaise)}</dd>
              </div>
            )}
            {discountPaise > 0 && (
              <div className="flex justify-between font-medium text-ready">
                <dt>Coupon {coupon?.coupon.code}</dt>
                <dd className="tabular-nums">− {formatPaise(discountPaise)}</dd>
              </div>
            )}
            <div className="flex items-baseline justify-between border-t border-dashed border-line pt-3 text-ink">
              <dt className="text-[17px] font-extrabold">To pay</dt>
              <dd className="font-display text-[28px] font-extrabold tabular-nums">{formatPaise(payable.totalPaise)}</dd>
            </div>
          </dl>

          {member && config.flags.loyaltyEnabled && points > 0 && (
            <p className="mt-4 flex items-center gap-2.5 text-sm text-ink-2">
              <Gift className="h-[18px] w-[18px] shrink-0 text-accent-ink" strokeWidth={1.75} />
              You'll earn {points} Qrave points when you collect.
            </p>
          )}
          {!isWebMode && <SignInNudge place="cart" className="mt-4" />}
        </>
      )}
    </Sheet>
  );
}

function CouponRow({ code, discountPaise, reason, onOpen, onRemove }: { code: string | null; discountPaise: number; reason: string | null; onOpen: () => void; onRemove: () => void }) {
  if (!code) {
    return (
      <button type="button" onClick={onOpen} className="pressable mt-4 flex w-full items-center gap-3 rounded-[16px] border-[1.5px] border-dashed border-[#F4B58E] bg-accent-tint px-4 py-3.5 text-left">
        <TicketPercent className="h-5 w-5 shrink-0 text-accent-ink" strokeWidth={1.75} />
        <span className="flex-1 text-[15px] font-extrabold text-accent-ink">Apply a coupon</span>
        <ChevronRight className="h-4 w-4 text-ink-3" />
      </button>
    );
  }
  return (
    <div
      className={cx(
        'mt-4 flex items-center gap-3 rounded-card px-4 py-3 ring-1 ring-inset',
        discountPaise > 0 ? 'bg-ready-tint ring-ready/25' : 'bg-surface ring-line'
      )}
    >
      <TicketPercent className={cx('h-5 w-5 shrink-0', discountPaise > 0 ? 'text-ready' : 'text-ink-3')} strokeWidth={1.75} />
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
        <span className="block font-mono text-sm font-semibold tracking-wide text-ink">{code}</span>
        <span className={cx('block text-sm', discountPaise > 0 ? 'font-medium text-ready' : 'text-danger')} aria-live="polite">
          {discountPaise > 0 ? `You save ${formatPaise(discountPaise)}` : reason}
        </span>
      </button>
      <button type="button" onClick={onRemove} aria-label={`Remove coupon ${code}`} className="pressable grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink-3 hover:text-ink">
        <X className="h-4 w-4" strokeWidth={2} />
      </button>
    </div>
  );
}

interface CartLineProps {
  item: CartItem;
  photo: string | null;
  blocked: Blocked | null;
  onAdd: () => void;
  onRemove: () => void;
  onNote: (note: string) => void;
}

function CartLine({ item, photo, blocked, onAdd, onRemove, onNote }: CartLineProps) {
  const [editingNote, setEditingNote] = useState(Boolean(item.note));
  return (
    <li className="py-3.5">
      <div className="flex items-start gap-3">
        {photo ? <img src={photo} alt="" loading="lazy" width={64} height={64} className="h-16 w-16 shrink-0 rounded-[12px] object-cover" /> : <span aria-hidden className="h-16 w-16 shrink-0 rounded-[12px] bg-surface-2" />}
        <div className="min-w-0 flex-1">
          <p className={cx('text-[16px] font-extrabold leading-snug [overflow-wrap:anywhere]', blocked ? 'text-ink-3' : 'text-ink')}>{item.name}</p>
          {blocked ? (
            <p className="mt-0.5 text-sm font-medium text-danger">{blocked === 'paused' ? 'Shop paused. Remove to continue.' : blocked === 'gone' ? "This shop isn't taking orders on Qrave. Remove to continue." : 'Sold out. Remove to continue.'}</p>
          ) : (
            <p className="mt-0.5 text-[13px] tabular-nums text-ink-3">{formatPaise(item.pricePaise)} each</p>
          )}
          {!blocked &&
            (editingNote ? (
              <label className="mt-1.5 block">
                <span className="sr-only">Cooking note for {item.name}</span>
                <input type="text" autoFocus={!item.note} value={item.note ?? ''} maxLength={120} onChange={(e) => onNote(e.target.value)} placeholder="Less spicy, no onion…" className="h-10 w-full rounded-[10px] bg-surface-2 px-3 text-[14px] text-ink outline-none placeholder:text-ink-3 focus:bg-surface focus:ring-2 focus:ring-accent/50" />
              </label>
            ) : (
              <button type="button" onClick={() => setEditingNote(true)} className="mt-1 text-[13.5px] font-bold text-accent-ink">
                + Add a note
              </button>
            ))}
        </div>
        {blocked ? (
          <Button variant="outline" className="shrink-0" onClick={onRemove} aria-label={`Remove ${item.name}`}>
            Remove
          </Button>
        ) : (
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <QtyStepper tone="outline" trashAtOne className="w-[112px]" qty={item.qty} itemName={item.name} onIncrement={onAdd} onDecrement={onRemove} />
            <b className="font-display text-[17px] tabular-nums text-ink">{formatPaise(item.pricePaise * item.qty)}</b>
          </div>
        )}
      </div>
    </li>
  );
}
