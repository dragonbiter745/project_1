import type { ReactNode } from 'react';
import { isOpenAt, type Vendor, type VendorMenu } from '@foodcourt/shared';
import { cleanLabel } from '../../lib/format';
import { mealRank, type Mealtime } from './mealtime';

interface ShopHeroProps {
  vendor: Vendor | undefined;
  menu: VendorMenu | undefined;
  /** The time of day, and the sections in the order the menu shows them. */
  meal: Mealtime;
  sections: Array<{ name: string }>;
  /** The brand and account row sits on the band too. */
  top: ReactNode;
}

const clock = (hhmm: string): string => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, '0')} ${suffix}` : `${h12} ${suffix}`;
};

/** "rice & biryani and roti & poori up first": the sections this mealtime put on top. */
function mealLine(meal: Mealtime, sections: Array<{ name: string }>): string {
  const names = sections
    .filter((s) => mealRank(meal, s.name) >= 0)
    .slice(0, 1)
    .map((s) => cleanLabel(s.name).toLowerCase());
  if (names.length === 0) return 'order here, collect at the counter';
  return `${names.join(' and ')} up first`;
}

/** The shop's name and whether it is open, on the same row as the account button. */
export function ShopTitle({ vendor }: { vendor: Vendor | undefined }) {
  const open = vendor ? vendor.acceptingOrders && isOpenAt(vendor.hours) : false;
  return (
    <div className="flex min-w-0 items-center gap-2">
      <h1 className="min-w-0 truncate font-display text-[24px] font-extrabold leading-none">{vendor?.name ?? ' '}</h1>
      {vendor && (
        <span className="hero-pill shrink-0">
          <i className={open ? 'live-dot' : 'live-dot is-off'} aria-hidden />
          {open ? `Till ${clock(vendor.hours.close)}` : vendor.acceptingOrders ? `Opens ${clock(vendor.hours.open)}` : 'Closed'}
        </span>
      )}
    </div>
  );
}

/** The shop's band: one row with the name and account, one short line on what is up first. */
export function ShopHero({ vendor, menu, meal, sections, top }: ShopHeroProps) {
  const allVeg = Boolean(menu?.categories.length) && (menu?.categories ?? []).every((c) => c.items.every((i) => i.veg));
  return (
    <div className="shop-hero">
      {top}
      <p className="hero-sub mx-auto max-w-5xl truncate px-4 pb-2.5 text-[13px]">
        <strong className="font-bold">{meal.label}</strong> · {mealLine(meal, sections)}
        {vendor && ` · ~${vendor.defaultPrepMin} min`}
        {allVeg && ' · 100% veg'}
      </p>
    </div>
  );
}
