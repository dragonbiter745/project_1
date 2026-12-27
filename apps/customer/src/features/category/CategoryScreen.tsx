import { useEffect, useMemo, useState } from 'react';
import { ArrowDownUp, ChevronLeft, Search } from 'lucide-react';
import { type MenuItem } from '@foodcourt/shared';
import { titlePage } from '../../lib/announce';
import { cleanLabel, cx } from '../../lib/format';
import { count, t } from '../../lib/i18n';
import { jsonEqual, useLocal } from '../../lib/store';
import { useVeg } from '../../lib/veg';
import { DishPhoto } from '../home/DishPhoto';
import { PickCard } from '../menu/PickCard';
import { VegSwitch } from '../menu/VegSwitch';
import { byPopularity } from '../menu/meals';
import { tonesFor } from '../menu/tones';
import { useNav } from '../nav/navStore';
import { openSearch } from '../search/SearchHost';

const NONE: Record<string, boolean> = {};

/** One section as its own page, like the canvas (03): tinted header, filters, and its dishes in a two-column grid. */
export default function CategoryScreen({ vendorId, section }: { vendorId: string; section: string }) {
  const go = useNav((s) => s.go);
  const menu = useLocal((s) => s.menus[vendorId]);
  const vendor = useLocal((s) => s.vendors.find((v) => v.id === vendorId));
  const popular = useLocal((s) => s.popular?.[vendorId], jsonEqual);
  const unavailable = useLocal((s) => s.availability[vendorId]?.unavailable ?? NONE, jsonEqual);
  const vegOnly = useVeg((s) => s.on);
  const [under, setUnder] = useState(false);
  const [byPrice, setByPrice] = useState(false);

  const cats = menu?.categories ?? [];
  const tones = useMemo(() => tonesFor(cats.map((c) => cleanLabel(c.name))), [menu]); // eslint-disable-line react-hooks/exhaustive-deps
  const index = cats.findIndex((c) => c.id === section);
  const cat = index >= 0 ? cats[index] : undefined;
  const tone = tones[index];

  const ranked = useMemo(() => (cat ? byPopularity(cat.items.map((item) => ({ id: item.id, item })), popular).map((r) => r.item) : []), [cat, popular]);
  const items = useMemo(() => {
    let list: MenuItem[] = ranked.filter((i) => (!vegOnly || i.veg) && (!under || i.pricePaise <= 5000));
    if (byPrice) list = [...list].sort((a, b) => a.pricePaise - b.pricePaise);
    return list;
  }, [ranked, vegOnly, under, byPrice]);

  useEffect(() => titlePage([cat && cleanLabel(cat.name), vendor?.name].filter(Boolean).join(', ')), [cat, vendor?.name]);

  if (!menu || !vendor) return <div className="mx-auto max-w-md px-4 pt-10 text-center text-sm text-ink-3">{t('Loading the menu')}…</div>;
  if (!cat || !tone) {
    return (
      <div className="mx-auto max-w-md px-4 pt-16 text-center">
        <p className="text-base font-semibold text-ink">{t('That section is not on the menu any more.')}</p>
        <button type="button" onClick={() => go({ name: 'shop', vendorId })} className="pressable mt-4 h-11 rounded-full bg-ink px-5 text-sm font-bold text-white">
          {t('See the full menu')}
        </button>
      </div>
    );
  }

  const label = cleanLabel(cat.name);
  const hero = ranked.find((i) => i.imageUrl) ?? ranked[0];
  // Only dishes people really ordered are called popular; a new shop has none yet.
  const top = new Set(ranked.slice(0, 2).filter((i) => (popular?.[i.id] ?? 0) > 0).map((i) => i.id));
  const chip = 'pressable flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-[0.875rem] font-bold ring-1 ring-inset';

  return (
    <div className="mx-auto max-w-md pb-48 md:max-w-6xl">
      <header className="relative overflow-hidden px-4 pb-5 pt-[max(16px,env(safe-area-inset-top))]" style={{ background: tone.t }}>
        <div className="flex items-center justify-between">
          <button type="button" onClick={() => go({ name: 'home' })} aria-label={t('Back to Home')} className="pressable grid h-11 w-11 place-items-center rounded-2xl bg-surface shadow-sm">
            <ChevronLeft className="h-6 w-6" strokeWidth={2.4} />
          </button>
          <button type="button" onClick={() => openSearch()} aria-label={t('Search dishes')} className="pressable relative z-10 grid h-11 w-11 place-items-center rounded-2xl bg-surface shadow-sm">
            <Search className="h-5 w-5" strokeWidth={2.4} />
          </button>
        </div>
        <div className="relative z-10 mt-6 max-w-[62%]">
          <h1 className="font-display text-[2.375rem] font-extrabold leading-[0.98] tracking-tight" style={{ color: tone.k }}>
            {label}
          </h1>
          <p className="mt-3 text-[0.9375rem] font-semibold" style={{ color: tone.k }}>
            {count(cat.items.length, 'dish', 'dishes')} · {vendor.name}
          </p>
        </div>
        {hero && <DishPhoto url={hero.imageUrl} tone={tone} className="absolute -right-6 top-6 h-[170px] w-[170px] rounded-full ring-4 ring-white/70" />}
      </header>

      <nav aria-label={t('Sections')} className="flex gap-2.5 overflow-x-auto px-4 pt-4">
        {cats.map((c, i) => (
          <button key={c.id} type="button" aria-current={c.id === section ? 'page' : undefined} onClick={() => go({ name: 'category', vendorId, section: c.id })} className={cx(chip, c.id === section ? 'bg-ink text-white ring-ink' : 'bg-surface text-ink ring-line-strong')}>
            <DishPhoto url={c.items.find((x) => x.imageUrl)?.imageUrl} tone={tones[i]!} className="h-7 w-7 rounded-full" />
            {cleanLabel(c.name)}
          </button>
        ))}
      </nav>

      <div className="flex gap-2.5 overflow-x-auto px-4 py-3">
        <button type="button" aria-pressed={byPrice} onClick={() => setByPrice((v) => !v)} className={cx(chip, byPrice ? 'bg-ink text-white ring-ink' : 'bg-surface text-ink ring-ink')}>
          <ArrowDownUp className="h-4 w-4" /> {byPrice ? t('Cheapest first') : t('Most ordered first')}
        </button>
        <VegSwitch />
        <button type="button" aria-pressed={under} onClick={() => setUnder((v) => !v)} className={cx(chip, under ? 'bg-ink text-white ring-ink' : 'bg-surface text-ink ring-line-strong')}>
          {t('Under ₹50')}
        </button>
      </div>

      <p role="status" className="border-t border-line/70 px-4 pb-3 pt-3.5 text-[0.875rem] text-ink-3">
        <b className="text-ink">{count(items.length, 'dish', 'dishes')}</b> · {byPrice ? t('Cheapest first') : t('Most ordered first')}
      </p>

      {items.length === 0 ? (
        <p className="px-4 py-12 text-center text-sm text-ink-3">{t('Nothing here fits. Turn a filter off to see more.')}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 px-4 md:grid-cols-4">
          {items.map((item) => (
            <PickCard key={item.id} item={item} vendor={vendor} tag={top.has(item.id) && !byPrice ? t('Popular') : item.pricePaise <= 5000 ? t('Under ₹50') : undefined} soldOut={Boolean(unavailable[item.id])} section={label} tone={tone} />
          ))}
        </ul>
      )}
    </div>
  );
}
