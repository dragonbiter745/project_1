import type { ReactNode } from 'react';
import { isOpenAt, type Vendor, type VendorMenu } from '@foodcourt/shared';

interface ShopHeroProps {
  vendor: Vendor | undefined;
  menu: VendorMenu | undefined;
  /** Qrave's brand and account row. */
  top: ReactNode;
}

const clock = (hhmm: string): string => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, '0')} ${suffix}` : `${h12} ${suffix}`;
};

/** The band: Qrave's row, then one short line naming the shop and whether it is open. */
export function ShopHero({ vendor, menu, top }: ShopHeroProps) {
  const allVeg = Boolean(menu?.categories.length) && (menu?.categories ?? []).every((c) => c.items.every((i) => i.veg));
  const open = vendor ? vendor.acceptingOrders && isOpenAt(vendor.hours) : false;
  const status = !vendor ? '' : open ? `Open till ${clock(vendor.hours.close)}` : vendor.acceptingOrders ? `Opens ${clock(vendor.hours.open)}` : 'Closed now';
  return (
    <div className="shop-hero">
      {top}
      <div className="hero-sub mx-auto flex max-w-5xl items-center gap-1.5 px-4 pb-2.5 text-[13px]">
        {vendor && <i className={open ? 'live-dot shrink-0' : 'live-dot is-off shrink-0'} aria-hidden />}
        <div className="min-w-0 truncate">
          {vendor && (
            <>
              <h1 className="inline font-bold text-ink">{vendor.name}</h1> · {status}
              {open && ` · ~${vendor.defaultPrepMin} min`}
            </>
          )}
          {allVeg && ' · 100% veg'}
        </div>
      </div>
    </div>
  );
}
