import { useEffect, useMemo, useState } from 'react';
import { notify } from '../../lib/toast';
import { ArrowRight, ChevronRight, Gift, ShoppingBag, TicketPercent, Trash2, Wallet, X } from 'lucide-react';
import { LegalLink } from '../ui/LegalLinks';
import { calculatePointsEarned, computeOrderTotals, formatPaise, thumbUrlOf, withDiscount, type CartItem } from '@foodcourt/shared';
import { couponLines, previewSaving, useCoupon } from '../coupons/couponStore';
import { Button, ConfirmSheet, QtyStepper, Sheet, VegDot } from '@foodcourt/ui';
import { cx } from '../../lib/format';
import { count, said, t } from '../../lib/i18n';
import { Money } from '../../lib/Money';
import { opensAt, shopLine, shopState } from '../../lib/shop';
import { jsonEqual, useLocal } from '../../lib/store';
import { useOnline } from '../../lib/useOnline';
import { useVeg } from '../../lib/veg';
import { selectMember, useAuth } from '../../lib/authStore';
import { preloadCheckout, useCheckout } from '../checkout/useCheckout';
import { pairingsFor } from './pairings';
import { openDish } from '../menu/dishStore';
import { toneOfItem } from '../menu/tones';
import { useNav } from '../nav/navStore';
import { useUi } from '../ui/uiStore';
import { selectCartCount, useCart } from './cartStore';

type Blocked = 'sold-out' | 'paused' | 'closed' | 'gone';

/* @translated */
const WHY: Record<Blocked, string> = {
  'sold-out': 'Sold out. Remove it to go on.',
  paused: 'This shop is not taking orders right now. Remove it to go on.',
  closed: 'This shop is closed now. Remove it to go on.',
  gone: "This shop isn't taking orders on Qrave. Remove it to go on.",
};

export function CartSheet() {
  const open = useUi((s) => s.open.cart);
  const hide = useUi((s) => s.hide);
  const show = useUi((s) => s.show);
  const items = useCart((s) => s.items);
  const { add, step, setNote, split, restore, remove, clear } = useCart.getState();
  const vendors = useLocal((s) => s.vendors, jsonEqual);
  const availability = useLocal((s) => s.availability, jsonEqual);
  const config = useLocal((s) => s.config, jsonEqual);
  const member = useAuth(selectMember);
  const online = useOnline();
  const vegOnly = useVeg((s) => s.on);
  const { checkout, pending } = useCheckout();
  const [asking, setAsking] = useState(false);

  const list = useMemo(() => Object.values(items), [items]);
  const dishes = selectCartCount({ items });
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
        openVendors: new Set(vendors.filter((v) => shopState(v) === 'open').map((v) => v.id)),
        unavailable: (vendorId, itemId) => Boolean(availability[vendorId]?.unavailable[itemId]),
        popular: (vendorId) => popular?.[vendorId],
      }).filter((s) => !vegOnly || s.item.veg),
    [list, menus, vendors, availability, popular, vegOnly]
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
    if (availability[item.vendorId]?.unavailable[item.itemId]) return 'sold-out';
    const state = shopState(shop);
    return state === 'open' ? null : state;
  };
  const blocked = list.filter((i) => blockedReason(i) !== null);
  const payBlocker = config.flags.maintenance
    ? t('Ordering is paused for a few minutes. Your cart is saved.')
    : !config.flags.paymentsEnabled
      ? t('Online orders are paused right now. Please order at the shop counter.')
      : !online
        ? t("You're offline. Reconnect to pay.")
        : blocked.length > 0
          ? t('Take out the dishes marked in red to go on.')
          : null;

  useEffect(() => {
    if (open) preloadCheckout(config.flags.paymentsEnabled);
  }, [open, config.flags.paymentsEnabled]);

  const close = () => hide('cart');
  const undo = (lines: CartItem[]) => ({ duration: 10_000, action: { label: t('Undo'), onClick: () => restore(lines) } });

  const removeOne = (item: CartItem) => {
    step(item.id, -1);
    if (item.qty === 1) notify(t('Removed {dish}', { dish: item.name }), undo([item]));
  };
  // Every dish that cannot be ordered right now, taken out in one tap.
  const removeUnavailable = () => {
    remove(blocked.map((i) => i.id));
    notify(t('Removed what is not available'), undo(blocked));
  };
  const clearAll = () => {
    const snapshot = list;
    setAsking(false);
    clear();
    notify(t('Cart cleared'), undo(snapshot));
  };

  return (
    <>
      <Sheet
        page
        open={open}
        onClose={close}
        title={t('Your order')}
        description={groups.length > 1 ? t('Pickup from {n} counters · one payment', { n: groups.length }) : t('Pickup at the counter')}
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
                className="pressable flex min-h-[60px] w-full items-center justify-between gap-3 rounded-[18px] bg-accent px-5 py-2 text-[1.0625rem] font-extrabold text-ink shadow-[0_4px_0_rgb(var(--ink))] disabled:opacity-60"
              >
                <span>
                  {t('Pay')} <Money p={payable.totalPaise} />
                  {discountPaise > 0 && (
                    <s className="ml-1.5 text-sm font-medium opacity-60">
                      <Money p={totals.totalPaise} />
                    </s>
                  )}
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {pending ? t('Opening…') : t('UPI or card')} <ArrowRight className="h-5 w-5" strokeWidth={2.6} />
                </span>
              </button>
              <p className="mt-2 text-center text-xs text-ink-2">
                {t('By paying, you agree to the')} <LegalLink page="terms">{t('Terms')}</LegalLink> {t('and')} <LegalLink page="refunds">{t('refund policy')}</LegalLink>.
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
            <p className="mt-4 text-base font-semibold text-ink">{t('Your cart is empty')}</p>
            <p className="mt-1 text-sm text-ink-3">{t("Add dishes from any shop and they'll show up here.")}</p>
            <Button variant="outline" className="mt-5" onClick={close}>
              {t('See the menu')}
            </Button>
          </div>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[0.9375rem] font-bold text-ink-2" role="status">
                {count(dishes, 'item', 'items')}
              </p>
              {blocked.length > 0 && (
                <button type="button" onClick={removeUnavailable} className="pressable mr-auto inline-flex min-h-11 items-center rounded-full bg-danger-tint px-4 text-[0.875rem] font-bold text-danger">
                  {t('Remove unavailable')}
                </button>
              )}
              <button type="button" onClick={() => setAsking(true)} className="pressable inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-[0.875rem] font-bold text-danger ring-1 ring-inset ring-danger/30">
                <Trash2 className="h-4 w-4" strokeWidth={2.2} />
                {t('Clear cart')}
              </button>
            </div>

            {groups.length > 1 && (
              <p role="note" className="mb-4 rounded-[16px] bg-accent-tint px-4 py-3 text-[0.9062rem] leading-snug text-ink">
                <b>{t('{n} shops, {n} tokens.', { n: groups.length })}</b> {t('You pay once. Each shop cooks its own part and calls its own token, so they may be ready at different times.')}
              </p>
            )}

            <div className="space-y-5">
              {groups.map(({ id, vendor, items: vendorItems }) => {
                const state = vendor ? shopState(vendor, config.flags.maintenance) : 'closed';
                return (
                  <section key={id} aria-label={vendor?.name ?? t('Shop not available')}>
                    <div className={cx('mb-3 rounded-[20px] px-4 py-3.5', vendor ? 'bg-[rgb(var(--plum))] text-[rgb(var(--plum-ink))]' : 'bg-danger-tint text-ink')}>
                      <h3 className="text-[1.0625rem] font-extrabold">{vendor ? vendor.name : t('Shop not available')}</h3>
                      <p className="text-[0.8438rem] opacity-90">
                        {!vendor
                          ? t("These dishes are from a shop that isn't taking orders on Qrave. Remove them to go on.")
                          : state === 'open'
                            ? t('About {n} min after the shop accepts', { n: vendor.defaultPrepMin })
                            : `${t('Closed now')}${opensAt(vendor) ? ` · ${shopLine(vendor)}` : ''}`}
                      </p>
                      {vendor?.counterNote && <p className="mt-0.5 text-[0.8438rem] opacity-90">{t('Counter')}: {vendor.counterNote}</p>}
                    </div>
                    <ul className="divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-surface px-3">
                      {vendorItems.map((item) => (
                        <CartLine
                          key={item.id}
                          item={item}
                          photo={photoOf(item.vendorId, item.itemId)}
                          blocked={blockedReason(item)}
                          onAdd={() => step(item.id, 1)}
                          onRemove={() => removeOne(item)}
                          onRemoveAll={() => {
                            remove([item.id]);
                            notify(t('Removed {dish}', { dish: item.name }), undo([item]));
                          }}
                          onNote={(note) => setNote(item.id, note)}
                          onSplit={() => split(item.id)}
                        />
                      ))}
                    </ul>
                    {vendor && (
                      <button
                        type="button"
                        onClick={() => {
                          close();
                          go({ name: 'shop', vendorId: vendor.id });
                        }}
                        className="pressable mt-2 flex min-h-12 w-full items-center justify-center rounded-[16px] text-[0.9062rem] font-bold text-accent-ink"
                      >
                        + {t('Add more from {shop}', { shop: vendor.name })}
                      </button>
                    )}
                  </section>
                );
              })}
            </div>

            {config.flags.paymentsEnabled && (
              <CouponRow code={coupon?.coupon.code ?? null} discountPaise={discountPaise} reason={saving && !saving.ok ? saving.reason : null} onOpen={() => show('coupons')} onRemove={clearCoupon} />
            )}

            <dl className="mt-4 space-y-2.5 rounded-[20px] border border-line bg-surface p-4 text-[0.9375rem]">
              <div className="flex justify-between gap-3 text-ink-2">
                <dt>
                  {t('Dish prices')} · {count(dishes, 'item', 'items')}
                </dt>
                <dd>
                  <Money p={totals.subtotalPaise} />
                </dd>
              </div>
              {totals.taxPaise > 0 && (
                <div className="flex justify-between gap-3 text-ink-3">
                  <dt>{config.taxInclusive ? t('Includes GST ({n}%)', { n: config.gstPct }) : `GST (${config.gstPct}%)`}</dt>
                  <dd>
                    <Money p={totals.taxPaise} />
                  </dd>
                </div>
              )}
              {totals.platformFeePaise > 0 && (
                <div className="flex justify-between gap-3 text-ink-2">
                  <dt>
                    {t('Qrave fee')} · {formatPaise(config.platformFeePaise)} × {count(dishes, 'dish', 'dishes')}
                  </dt>
                  <dd>
                    <Money p={totals.platformFeePaise} />
                  </dd>
                </div>
              )}
              {discountPaise > 0 && (
                <div className="flex justify-between gap-3 font-medium text-ready">
                  <dt>
                    {t('Coupon')} {coupon?.coupon.code}
                  </dt>
                  <dd>
                    − <Money p={discountPaise} />
                  </dd>
                </div>
              )}
              <div className="flex items-baseline justify-between gap-3 border-t border-dashed border-line pt-3 text-ink">
                <dt className="text-[1.0625rem] font-extrabold">{t('To pay')}</dt>
                <dd className="font-display text-[1.75rem] font-extrabold">
                  <Money p={payable.totalPaise} />
                </dd>
              </div>
            </dl>

            <section aria-label={t('How you pay')} className="mt-4 flex gap-3 rounded-[20px] border border-line bg-surface p-4 text-[0.9062rem] leading-snug text-ink-2">
              <Wallet className="mt-0.5 h-5 w-5 shrink-0 text-accent-ink" strokeWidth={1.9} aria-hidden />
              <div>
                <p>
                  <b className="text-ink">{t('Online: UPI, card or net banking.')}</b> {t('A safe Razorpay window opens. It shows the name Qrave.')}
                </p>
                <p className="mt-1.5">
                  <b className="text-ink">{t('Cash?')}</b> {t('Order and pay at the shop counter. No need to use this page.')}
                </p>
                <p className="mt-1.5">{t('If a shop cannot make your order, that money goes back to you in 5 to 7 working days.')}</p>
              </div>
            </section>

            {member && config.flags.loyaltyEnabled && points > 0 && (
              <p className="mt-4 flex items-center gap-2.5 text-sm text-ink-2">
                <Gift className="h-[18px] w-[18px] shrink-0 text-accent-ink" strokeWidth={1.75} />
                {t("You'll earn {n} Qrave points when you collect.", { n: points })}
              </p>
            )}

            {suggestions.length > 0 && (
              <section aria-label={t('Goes well with this')} className="mt-6">
                <h3 className="mb-3 text-[1.125rem] font-extrabold text-ink">{t('Goes well with this')}</h3>
                <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2">
                  {suggestions.map(({ item, vendorId, reason }) => (
                    <li key={item.id} className="flex w-[9.25rem] shrink-0 snap-start flex-col overflow-hidden rounded-[18px] border border-line bg-surface">
                      <button
                        type="button"
                        aria-label={`${item.name}, ${item.veg ? t('Veg') : t('Non-veg')}, ${formatPaise(item.pricePaise)}. ${t('Open for details')}`}
                        onClick={() => {
                          const menu = menus[vendorId];
                          const shop = vendors.find((v) => v.id === vendorId);
                          if (!menu || !shop) return;
                          openDish({ item, vendorId, ...toneOfItem(menu.categories, item.id) });
                        }}
                        className="block w-full flex-1 text-left"
                      >
                        <div className="relative h-[104px] bg-surface-2">
                          {item.imageUrl && <img src={thumbUrlOf(item.imageUrl) ?? item.imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" />}
                          <span className="absolute left-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-[0.75rem] font-extrabold text-ink">{said(reason)}</span>
                        </div>
                        <p className="px-3 pt-2.5 text-[0.875rem] font-bold leading-tight text-ink [overflow-wrap:anywhere]">
                          <VegDot veg={item.veg} size="sm" className="mr-1.5 align-[-2px]" />
                          {item.name}
                        </p>
                      </button>
                      <div className="flex flex-wrap items-center justify-between gap-1 px-3 pb-3 pt-2">
                        <b className="font-display text-[1.0625rem] text-ink">
                          <Money p={item.pricePaise} />
                        </b>
                        <button type="button" aria-label={t('Add {dish}', { dish: item.name })} onClick={() => add(item, vendorId)} className="pressable min-h-11 rounded-[10px] border-[1.5px] border-[#C2410C] bg-accent-tint px-4 text-[0.8125rem] font-extrabold tracking-wide text-accent-ink">
                          {t('ADD')}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </Sheet>
      <ConfirmSheet open={asking} danger title={t('Clear the whole cart?')} body={t('This takes out all {n}.', { n: count(dishes, 'item', 'items') })} yes={t('Clear cart')} no={t('Keep it')} onYes={clearAll} onClose={() => setAsking(false)} />
    </>
  );
}

function CouponRow({ code, discountPaise, reason, onOpen, onRemove }: { code: string | null; discountPaise: number; reason: string | null; onOpen: () => void; onRemove: () => void }) {
  if (!code) {
    return (
      <button type="button" onClick={onOpen} className="pressable mt-4 flex min-h-[52px] w-full items-center gap-3 rounded-[16px] border-[1.5px] border-dashed border-[#F4B58E] bg-accent-tint px-4 py-3 text-left">
        <TicketPercent className="h-5 w-5 shrink-0 text-accent-ink" strokeWidth={1.75} />
        <span className="flex-1 text-[0.9375rem] font-extrabold text-accent-ink">{t('Apply a coupon')}</span>
        <ChevronRight className="h-4 w-4 text-ink-3" />
      </button>
    );
  }
  return (
    <div className={cx('mt-4 flex items-center gap-3 rounded-card px-4 py-3 ring-1 ring-inset', discountPaise > 0 ? 'bg-ready-tint ring-ready/25' : 'bg-surface ring-line')}>
      <TicketPercent className={cx('h-5 w-5 shrink-0', discountPaise > 0 ? 'text-ready' : 'text-ink-3')} strokeWidth={1.75} />
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
        <span className="block font-mono text-sm font-semibold tracking-wide text-ink">{code}</span>
        <span className={cx('block text-sm', discountPaise > 0 ? 'font-medium text-ready' : 'text-danger')} aria-live="polite">
          {discountPaise > 0 ? t('You save {amount}', { amount: formatPaise(discountPaise) }) : reason}
        </span>
      </button>
      <button type="button" onClick={onRemove} aria-label={t('Remove coupon {code}', { code })} className="pressable grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-3 hover:text-ink">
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
  onRemoveAll: () => void;
  onNote: (note: string) => void;
  onSplit: () => void;
}

function CartLine({ item, photo, blocked, onAdd, onRemove, onRemoveAll, onNote, onSplit }: CartLineProps) {
  const [editing, setEditing] = useState(false);
  const noteOpen = editing || item.note !== undefined;
  return (
    <li className="flex flex-wrap items-start gap-3 py-3.5">
      {photo ? <img src={photo} alt="" loading="lazy" width={56} height={56} className={cx('h-14 w-14 shrink-0 rounded-[12px] object-cover', blocked && 'opacity-50 grayscale')} /> : <span aria-hidden className="h-14 w-14 shrink-0 rounded-[12px] bg-surface-2" />}
      <div className="min-w-[8.5rem] flex-1">
        <p className={cx('text-[1rem] font-extrabold leading-snug [overflow-wrap:break-word]', blocked ? 'text-ink-2' : 'text-ink')}>
          <VegDot veg={item.veg} size="sm" className="mr-1.5 align-[-2px]" />
          {item.name}
        </p>
        {blocked ? (
          <p className="mt-0.5 text-sm font-semibold text-danger">{t(WHY[blocked])}</p>
        ) : (
          <p className="mt-0.5 text-[0.8438rem] text-ink-3">
            <Money p={item.pricePaise} /> {t('each')}
          </p>
        )}
      </div>
      {blocked ? (
        <Button variant="outline" className="ml-auto shrink-0" onClick={onRemoveAll} aria-label={t('Remove {dish}', { dish: item.name })}>
          {t('Remove')}
        </Button>
      ) : (
        <div className="ml-auto flex shrink-0 flex-col items-end gap-1.5">
          <QtyStepper tone="outline" trashAtOne className="min-w-[7rem]" qty={item.qty} itemName={item.name} onIncrement={onAdd} onDecrement={onRemove} />
          <b className="font-display text-[1.0625rem] text-ink">
            <Money p={item.pricePaise * item.qty} />
          </b>
        </div>
      )}
      {!blocked && (
        <div className="w-full">
          {noteOpen ? (
            <label className="block">
              <span className="sr-only">{t('Cooking note for {dish}', { dish: item.name })}</span>
              <input type="text" autoFocus={editing} value={item.note ?? ''} maxLength={120} onChange={(e) => onNote(e.target.value)} placeholder={t('Less spicy, no onion…')} className="h-11 w-full rounded-[10px] bg-surface-2 px-3 text-[1rem] text-ink outline-none placeholder:text-ink-3 focus:bg-surface focus:ring-2 focus:ring-accent/50" />
            </label>
          ) : (
            <button type="button" onClick={() => setEditing(true)} className="-ml-1 min-h-11 px-1 text-[0.875rem] font-bold text-accent-ink">
              + {t('Add a note')}
            </button>
          )}
          {item.qty > 1 && (
            <button type="button" onClick={onSplit} className={cx('min-h-11 px-1 text-left text-[0.875rem] font-bold text-accent-ink', !noteOpen && 'ml-3')}>
              {t('Different note for one')}
            </button>
          )}
        </div>
      )}
    </li>
  );
}
