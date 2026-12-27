import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import { ALLERGENS, formatPaise, thumbUrlOf, type MenuItem } from '@foodcourt/shared';
import { Sheet, VegDot } from '@foodcourt/ui';
import { cleanLabel, cx, prefersReducedMotion } from '../../lib/format';
import { t } from '../../lib/i18n';
import { Money } from '../../lib/Money';
import { opensAt, shopState } from '../../lib/shop';
import { jsonEqual, useLocal } from '../../lib/store';
import { useVeg } from '../../lib/veg';
import { qtyOf, useCart } from '../cart/cartStore';
import { FavouriteButton } from './ItemRow';
import { buzz, flyToCart } from './flyToCart';
import { byPopularity } from './meals';
import { Glyph, toneStyle } from './tones';

import { closeDish, useDish } from './dishStore';

const MAX_QTY = 20;
/* @translated */
const QUICK_NOTES = ['Less spicy', 'No onion', 'Less sugar', 'Extra chutney'];

/** A dish up close, like the canvas (05): big photo, note chips, what goes well with it, and an add bar. */
export default function DishSheet() {
  const { target, open } = useDish();
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const [writing, setWriting] = useState(false);
  const [extras, setExtras] = useState<string[]>([]);
  const qtyRef = useRef<HTMLSpanElement>(null);
  const menu = useLocal((s) => (target ? s.menus[target.vendorId] : undefined));
  const popular = useLocal((s) => (target ? s.popular?.[target.vendorId] : undefined), jsonEqual);
  const unavailable = useLocal((s) => (target ? s.availability[target.vendorId]?.unavailable : undefined), jsonEqual);
  const vendor = useLocal((s) => (target ? s.vendors.find((v) => v.id === target.vendorId) : undefined));

  useEffect(() => {
    if (!open || !target) return;
    setQty(1);
    setNote('');
    setWriting(false);
    setExtras([]);
  }, [open, target]);

  const vegOnly = useVeg((s) => s.on);
  const maintenance = useLocal((s) => s.config.flags.maintenance);
  const inCart = useCart(qtyOf(target?.item.id));

  // Up to three popular dishes from the shop's other sections: "Goes well with".
  const pairings = useMemo(() => {
    if (!target || !menu) return [] as Array<{ item: MenuItem; section: string }>;
    const mine = menu.categories.find((c) => c.items.some((i) => i.id === target.item.id));
    const pool = menu.categories.filter((c) => c !== mine).flatMap((c) => c.items.map((item) => ({ id: item.id, item, section: cleanLabel(c.name) })));
    return byPopularity(pool.filter((r) => !unavailable?.[r.id] && (!vegOnly || r.item.veg)), popular).slice(0, 3);
  }, [target, menu, popular, unavailable, vegOnly]);
  const best = useMemo(() => {
    if (!target || !menu) return false;
    const all = menu.categories.flatMap((c) => c.items.map((item) => ({ id: item.id, item })));
    return byPopularity(all, popular)[0]?.id === target.item.id && Boolean(popular && Object.keys(popular).length);
  }, [target, menu, popular]);

  const step = (d: number) => {
    const n = Math.max(1, Math.min(MAX_QTY, qty + d));
    if (n === qty) return;
    setQty(n);
    if (!prefersReducedMotion()) {
      qtyRef.current?.animate([{ transform: `translateY(${d * 70}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    }
  };

  const noteParts = note.split(', ').filter(Boolean);
  const toggleQuick = (q: string) => setNote((cur) => (noteParts.includes(q) ? noteParts.filter((x) => x !== q) : [...cur.split(', ').filter(Boolean), q]).join(', '));
  const extraItems = pairings.filter((p) => extras.includes(p.item.id));
  const total = target ? target.item.pricePaise * qty + extraItems.reduce((n, p) => n + p.item.pricePaise, 0) : 0;

  const add = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!target) return;
    const { add: addOne, items } = useCart.getState();
    const first = Object.keys(items).length === 0;
    addOne(target.item, target.vendorId, note, qty);
    for (const p of extraItems) addOne(p.item, target.vendorId);
    buzz();
    flyToCart(e.currentTarget.getBoundingClientRect(), target.tone.c, first);
    closeDish();
  };

  const item = target?.item;
  const state = vendor ? shopState(vendor, maintenance) : 'paused';
  const soldOut = Boolean(item && unavailable?.[item.id]);
  const blocked = soldOut || state !== 'open';
  const opens = vendor ? opensAt(vendor) : null;
  const ready = blocked ? undefined : (item?.prepMin ?? vendor?.defaultPrepMin);
  return (
    <Sheet
      page
      open={open}
      onClose={closeDish}
      title={item ? item.name : ''}
      description={target ? cleanLabel(target.section) : undefined}
      footer={
        target && item ? (
            <div className="flex items-center gap-3 pb-3">
              <div className="grid h-14 grid-cols-[44px_32px_44px] items-center rounded-[16px] bg-surface text-center text-lg font-extrabold ring-[1.5px] ring-ink">
                <button type="button" onClick={() => step(-1)} aria-label={t('One less')} className="pressable grid h-14 place-items-center disabled:opacity-40" disabled={qty <= 1}>
                  <Minus className="h-5 w-5" strokeWidth={2.5} />
                </button>
                <span className="overflow-hidden">
                  <span ref={qtyRef} className="block tabular-nums" aria-live="polite">
                    {qty}
                  </span>
                </span>
                <button type="button" onClick={() => step(1)} aria-label={t('One more')} className="pressable grid h-14 place-items-center disabled:opacity-40" disabled={qty >= MAX_QTY}>
                  <Plus className="h-5 w-5" strokeWidth={2.5} />
                </button>
              </div>
              <button type="button" onClick={add} disabled={blocked} className="pressable min-h-14 flex-1 rounded-[16px] bg-accent px-3 text-[1rem] font-extrabold text-ink shadow-[0_3px_0_rgb(var(--ink))] disabled:opacity-50">
                {soldOut ? t('Sold out today') : state !== 'open' ? (opens ? t('Opens {when}', { when: opens }) : t('Not taking orders right now')) : <>{t('Add to cart')} · <Money p={total} /></>}
              </button>
            </div>
        ) : undefined
      }
    >
      {target && item && (
        <div style={toneStyle(target.tone)}>
          <div className="dish-hero relative -mx-5 grid h-[300px] place-items-center overflow-hidden rounded-b-[28px] md:mx-0 md:h-[230px] md:rounded-[22px]">
            {item.imageUrl ? <img src={item.imageUrl} alt="" className="h-full w-full object-cover" /> : <Glyph name={target.tone.glyph} className="h-28 w-28 -rotate-6" />}
            {best && <span className="absolute bottom-3 left-3 rounded-[10px] bg-[rgb(var(--plum))] px-3 py-1.5 text-[0.7812rem] font-extrabold text-[#FFD9B8]">{vendor ? t('Most ordered at {shop}', { shop: vendor.name }) : t('Most ordered')}</span>}
          </div>

          <div className="mt-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[0.75rem] font-extrabold uppercase tracking-wide text-accent-ink">
                {cleanLabel(target.section)}
                {ready ? ` · ${t('about {n} min', { n: ready })}` : ''}
              </p>
              <h3 className="mt-1 font-display text-[2rem] font-extrabold leading-[1.05] tracking-tight text-ink">{item.name}</h3>
            </div>
            <FavouriteButton vendorId={target.vendorId} itemId={item.id} name={item.name} />
          </div>
          {item.desc && <p className="mt-2 text-[0.9688rem] leading-relaxed text-ink-2">{item.desc}</p>}
          {inCart > 0 && (
            <p role="status" className="mt-2 text-[0.9062rem] font-bold text-accent-ink">
              {t('{n} already in your cart. This adds more.', { n: inCart })}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2 text-[0.8125rem] font-bold">
            <span className={cx('inline-flex items-center gap-1.5 rounded-full px-3 py-1.5', item.veg ? 'bg-ready-tint text-veg' : 'bg-danger-tint text-danger')}>
              <VegDot veg={item.veg} size="sm" /> {item.veg ? t('Veg') : t('Non-veg')}
            </span>
            <span className="rounded-full bg-surface-2 px-3 py-1.5 text-ink-2"><Money p={item.pricePaise} /> {t('each')}</span>
          </div>

          <section aria-label={t('Allergies')} className="mt-4 rounded-[16px] border border-line bg-surface px-4 py-3 text-[0.9062rem] leading-snug text-ink-2">
            {item.allergens === undefined ? (
              <p>
                <b className="text-ink">{t('Allergies')}:</b> {t('{shop} has not told us what is in this dish. Ask at the counter before you order.', { shop: vendor?.name ?? t('The shop') })}
              </p>
            ) : (
              <p>
                <b className="text-ink">{item.allergens.length > 0 ? `${t('Contains')}: ${item.allergens.map((a) => t(ALLERGENS[a])).join(', ')}.` : t('The shop lists no common allergens in this dish.')}</b>{' '}
                {t('Made in a shared kitchen. With a serious allergy, always ask at the counter.')}
              </p>
            )}
          </section>

          <h4 className="mt-6 text-[1.0625rem] font-extrabold text-ink">{t('Note for the kitchen')}</h4>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {QUICK_NOTES.map((q) => (
              <button key={q} type="button" aria-pressed={noteParts.includes(q)} onClick={() => toggleQuick(q)} className={cx('pressable h-11 rounded-full px-4 text-[0.9062rem] font-bold ring-1 ring-inset', noteParts.includes(q) ? 'bg-ink text-white ring-ink' : 'bg-surface text-ink ring-line-strong')}>
                {t(q)}
              </button>
            ))}
            <button type="button" aria-pressed={writing} onClick={() => setWriting((w) => !w)} className={cx('pressable h-11 rounded-full px-4 text-[0.9062rem] font-bold ring-1 ring-inset', writing ? 'bg-ink text-white ring-ink' : 'bg-surface text-ink ring-line-strong')}>
              {t('Write a note')}
            </button>
          </div>
          {writing && (
            <>
              <label htmlFor="dish-note" className="sr-only">{t('Note for the kitchen')}</label>
              <input id="dish-note" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Less spicy, no onion…')} className="dish-note mt-3 h-12 w-full rounded-[14px] px-3.5 text-base text-ink placeholder:text-ink-3" />
            </>
          )}

          {pairings.length > 0 && (
            <>
              <h4 className="mt-6 text-[1.0625rem] font-extrabold text-ink">{t('Goes well with this')}</h4>
              <ul className="mt-2.5 space-y-2.5">
                {pairings.map(({ item: p, section }) => {
                  const on = extras.includes(p.id);
                  return (
                    <li key={p.id}>
                      <button type="button" aria-pressed={on} onClick={() => setExtras((x) => (on ? x.filter((id) => id !== p.id) : [...x, p.id]))} className={cx('flex w-full items-center gap-3 rounded-[16px] border bg-surface p-2.5 text-left', on ? 'border-[#C2410C]' : 'border-line')}>
                        {p.imageUrl ? <img src={thumbUrlOf(p.imageUrl) ?? p.imageUrl} alt="" loading="lazy" className="h-12 w-12 rounded-[10px] object-cover" /> : <span className="h-12 w-12 rounded-[10px] bg-surface-2" />}
                        <span className="min-w-0 flex-1">
                          <span className="block text-[0.9375rem] font-extrabold leading-snug text-ink"><VegDot veg={p.veg} size="sm" className="mr-1.5 align-[-2px]" />{p.name}</span>
                          <span className="block truncate text-[0.7812rem] text-ink-3">{p.desc || section}</span>
                        </span>
                        <b className="shrink-0 text-[0.9375rem] tabular-nums text-ink">+ {formatPaise(p.pricePaise)}</b>
                        <span className={cx('grid h-7 w-7 shrink-0 place-items-center rounded-lg ring-1 ring-inset', on ? 'bg-[rgb(var(--rust))] text-white ring-transparent' : 'ring-line-strong')}>{on && <Check className="h-4 w-4" strokeWidth={3} />}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {vendor && (vendor.counterNote || vendor.fssai) && (
            <p className="mt-6 text-[0.8438rem] leading-relaxed text-ink-3">
              {vendor.name}
              {vendor.counterNote ? ` · ${t('Counter')}: ${vendor.counterNote}` : ''}
              {vendor.fssai ? ` · FSSAI ${vendor.fssai}` : ''}
            </p>
          )}
        </div>
      )}
    </Sheet>
  );
}
