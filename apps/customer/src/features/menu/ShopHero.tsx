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
    .slice(0, 2)
    .map((s) => cleanLabel(s.name).toLowerCase());
  if (names.length === 0) return 'order here, collect at the counter';
  return `${names.join(' and ')} up first`;
}

/** The shop's band, kept short so the dishes start on the first screen. */
export function ShopHero({ vendor, menu, meal, sections, top }: ShopHeroProps) {
  const open = vendor ? vendor.acceptingOrders && isOpenAt(vendor.hours) : false;
  const allVeg = Boolean(menu?.categories.length) && (menu?.categories ?? []).every((c) => c.items.every((i) => i.veg));

  return (
    <div className="shop-hero">
      {top}
      <div className="mx-auto max-w-5xl px-4 pb-4">
        <h1 className="font-display text-[clamp(30px,8vw,44px)] font-extrabold leading-none [overflow-wrap:anywhere]">{vendor?.name ?? ' '}</h1>
        <p className="hero-sub mt-1 truncate text-sm">
          <strong className="font-bold">{meal.label}</strong> · {mealLine(meal, sections)}
        </p>
        {vendor && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <span className="hero-pill">
              <i className={open ? 'live-dot' : 'live-dot is-off'} aria-hidden />
              {open ? `Open till ${clock(vendor.hours.close)}` : vendor.acceptingOrders ? `Opens ${clock(vendor.hours.open)}` : 'Not taking orders'}
            </span>
            <span className="hero-pill">~{vendor.defaultPrepMin} min</span>
            {allVeg && <span className="hero-pill">100% veg</span>}
          </div>
        )}
      </div>
    </div>
  );
}
