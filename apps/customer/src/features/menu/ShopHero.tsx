import type { ReactNode } from 'react';
import { isOpenAt, type Vendor, type VendorMenu } from '@foodcourt/shared';
import { cleanLabel } from '../../lib/format';

interface ShopHeroProps {
  vendor: Vendor | undefined;
  menu: VendorMenu | undefined;
  /** The brand and account row sits on the band too. */
  top: ReactNode;
}

const clock = (hhmm: string): string => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, '0')} ${suffix}` : `${h12} ${suffix}`;
};

/** "Breakfast, dosa and rice & biryani" from the first three sections. */
function servesLine(menu: VendorMenu | undefined): string {
  const names = (menu?.categories ?? []).slice(0, 3).map((c) => cleanLabel(c.name).toLowerCase());
  if (names.length === 0) return 'Order here and collect at the counter.';
  const list = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  const more = (menu?.categories.length ?? 0) > 3 ? ' and more' : '';
  return `${list.charAt(0).toUpperCase()}${list.slice(1)}${more}. Order here, collect at the counter.`;
}

/** The shop's band: its name large on the brand orange, and a few facts as pills. */
export function ShopHero({ vendor, menu, top }: ShopHeroProps) {
  const open = vendor ? vendor.acceptingOrders && isOpenAt(vendor.hours) : false;
  const allVeg = Boolean(menu?.categories.length) && (menu?.categories ?? []).every((c) => c.items.every((i) => i.veg));

  return (
    <div className="shop-hero">
      {top}
      <div className="mx-auto max-w-5xl px-4 pb-7 pt-3">
        <h1 className="font-display text-[clamp(48px,13vw,84px)] font-extrabold leading-[0.95] [overflow-wrap:anywhere]">{vendor?.name ?? ' '}</h1>
        <p className="hero-sub mt-2 max-w-[36ch] text-base">{servesLine(menu)}</p>
        {vendor && (
          <div className="mt-3.5 flex flex-wrap gap-2">
            <span className="hero-pill">
              <i className={open ? 'live-dot' : 'live-dot is-off'} aria-hidden />
              {open ? `Open till ${clock(vendor.hours.close)}` : vendor.acceptingOrders ? `Opens ${clock(vendor.hours.open)}` : 'Not taking orders'}
            </span>
            <span className="hero-pill">About {vendor.defaultPrepMin} min</span>
            {allVeg && <span className="hero-pill">100% veg</span>}
          </div>
        )}
      </div>
    </div>
  );
}
