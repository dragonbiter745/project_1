import { formatPaise, type MenuItem, type Vendor } from '@foodcourt/shared';
import { VegDot } from '@foodcourt/ui';
import { cx } from '../../lib/format';
import { t } from '../../lib/i18n';
import { shopState } from '../../lib/shop';
import { useLocal } from '../../lib/store';
import { DishPhoto } from '../home/DishPhoto';
import { AddControl, dishLabel, whyNot } from './AddControl';
import { openDish } from './dishStore';
import type { Tone } from './tones';

interface PickCardProps {
  item: MenuItem;
  vendor: Vendor;
  /** A short label on the photo: "Popular", "Under ₹50". */
  tag?: string;
  soldOut: boolean;
  section: string;
  tone: Tone;
  /** Name the shop on the card, where dishes from several shops sit together. */
  showShop?: boolean;
}

/** One dish as a photo card. The whole card opens the dish; the button under it adds it. */
export function PickCard({ item, vendor, tag, soldOut, section, tone, showShop }: PickCardProps) {
  const maintenance = useLocal((s) => s.config.flags.maintenance);
  const state = shopState(vendor, maintenance);
  return (
    <li className="relative flex flex-col overflow-hidden rounded-[20px] border border-line bg-surface">
      <div className={cx('relative h-[124px] w-full bg-surface-2', soldOut && 'opacity-60 grayscale')}>
        <DishPhoto url={item.imageUrl} tone={tone} className="h-full w-full" />
      </div>
      {tag && <span className="absolute left-2 top-2 flex min-h-6 items-center rounded-lg bg-[rgb(var(--plum))] px-2 text-[0.75rem] font-extrabold text-[#FFD9B8]">{tag}</span>}
      <div className="flex flex-1 flex-col px-2.5 pb-2.5 pt-2.5">
        {showShop && <p className="text-[0.7812rem] font-bold leading-tight text-accent-ink">{vendor.name}</p>}
        <h3 className="mt-0.5 text-[0.9375rem] font-bold leading-[1.25] text-ink [overflow-wrap:anywhere]">
          {/* The button's area is stretched over the whole card; Add sits above it. */}
          <button type="button" onClick={() => openDish({ item, vendorId: vendor.id, section, tone })} aria-label={dishLabel(item, whyNot(state, soldOut), showShop ? vendor.name : undefined)} className="text-left after:absolute after:inset-0 after:rounded-[20px] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-[3px] focus-visible:after:-outline-offset-[3px] focus-visible:after:outline-ink">
            {item.name}
          </button>
        </h3>
        <p className="mt-1 flex items-center gap-1.5 text-[0.8125rem] text-ink-2" aria-hidden>
          <VegDot veg={item.veg} size="sm" /> {item.veg ? t('Veg') : t('Non-veg')}
          {item.prepMin ? ` · ${t('{n} min', { n: item.prepMin })}` : ''}
        </p>
        <p className="mt-auto pt-2 font-display text-lg font-extrabold tabular-nums text-ink">{formatPaise(item.pricePaise)}</p>
        <AddControl item={item} vendorId={vendor.id} state={state} soldOut={soldOut} className="z-[1] mt-1.5 w-full" />
      </div>
    </li>
  );
}
