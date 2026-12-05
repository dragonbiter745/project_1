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

/** The band: Qrave's row, then one short line naming the shop, whether it is open, and what is up first. */
export function ShopHero({ vendor, menu, meal, sections, top }: ShopHeroProps) {
  const allVeg = Boolean(menu?.categories.length) && (menu?.categories ?? []).every((c) => c.items.every((i) => i.veg));
  const open = vendor ? vendor.acceptingOrders && isOpenAt(vendor.hours) : false;
  const status = !vendor ? '' : open ? `till ${clock(vendor.hours.close)}` : vendor.acceptingOrders ? `opens ${clock(vendor.hours.open)}` : 'closed now';
  return (
    <div className="shop-hero">
      {top}
      <div className="hero-sub mx-auto flex max-w-5xl items-center gap-1.5 px-4 pb-2.5 text-[13px]">
        {vendor && <i className={open ? 'live-dot shrink-0' : 'live-dot is-off shrink-0'} aria-hidden />}
        <div className="min-w-0 truncate">
          {vendor && (
            <>
              <h1 className="inline font-semibold">{vendor.name}</h1> {status} ·{' '}
            </>
          )}
          <strong className="font-bold">{meal.label}</strong> · {mealLine(meal, sections)}
          {vendor && ` · ~${vendor.defaultPrepMin} min`}
          {allVeg && ' · 100% veg'}
        </div>
      </div>
    </div>
  );
}
