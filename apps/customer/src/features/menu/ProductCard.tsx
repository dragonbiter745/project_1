import { memo, useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { formatPaise, thumbUrlOf, type MenuItem } from '@foodcourt/shared';
import { VegDot } from '@foodcourt/ui';
import { cx, prefersReducedMotion } from '../../lib/format';
import { useCart } from '../cart/cartStore';
import { openDish } from './DishSheet';
import { buzz, flyToCart } from './flyToCart';
import { Glyph, toneStyle, type Tone } from './tones';

interface ProductCardProps {
  item: MenuItem;
  vendorId: string;
  soldOut: boolean;
  paused: boolean;
  tone: Tone;
  section: string;
  /** "Bestseller" or "#2" on the photo, for the Most ordered shelf. */
  badge?: string;
}

/** "Ghee Pudi Idli (2)" → "GP", stamped on the painted tile of a dish with no photo. */
const initials = (name: string): string =>
  name
    .replace(/\(.*?\)/g, '')
    .split(/[\s/+&-]+/)
    .filter((w) => /^[a-z]/i.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

/** The small copy first (about 10 KB), then the full photo, then the painted tile: never a broken image. */
function CardPhoto({ url, fallback }: { url: string; fallback: React.ReactNode }) {
  const [src, setSrc] = useState(() => thumbUrlOf(url) ?? url);
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return (
    <img
      src={src}
      onError={() => (src === url ? setFailed(true) : setSrc(url))}
      onLoad={(e) => e.currentTarget.classList.add('is-loaded')}
      ref={(el) => {
        // Already in the cache: no load event may follow, so show it straight away.
        if (el?.complete && el.naturalWidth > 0) el.classList.add('is-loaded');
      }}
      alt=""
      loading="lazy"
      decoding="async"
      width={240}
      height={180}
      className="card-photo"
    />
  );
}

/** A dish as a quick-commerce card: photo with an ADD button on its corner, name and price below. */
export const ProductCard = memo(function ProductCard({ item, vendorId, soldOut, paused, tone, section, badge }: ProductCardProps) {
  const qty = useCart((s) => s.items[item.id]?.qty ?? 0);
  const add = useCart((s) => s.add);
  const decrement = useCart((s) => s.decrement);
  const inCart = qty > 0;
  const qtyRef = useRef<HTMLSpanElement>(null);
  const shown = useRef(qty);

  useEffect(() => {
    const dir = qty > shown.current ? 1 : -1;
    if (qty > 0 && shown.current > 0 && qty !== shown.current && !prefersReducedMotion()) {
      qtyRef.current?.animate([{ transform: `translateY(${dir * 70}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    }
    shown.current = qty;
  }, [qty]);

  const addOne = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const first = Object.keys(useCart.getState().items).length === 0;
    add(item, vendorId);
    buzz();
    flyToCart(e.currentTarget.getBoundingClientRect(), tone.c, first);
  };
  const less = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    decrement(item.id);
  };
  const open = () => openDish({ item, vendorId, section, tone, blocked: paused || soldOut });
  const tile = (
    <span className="card-tile" aria-hidden>
      <Glyph name={tone.glyph} className="h-12 w-12 -rotate-6" />
      <span className="card-tile-mark">{initials(item.name)}</span>
    </span>
  );

  return (
    <li
      className={cx('product-card', inCart && 'is-in', soldOut && 'is-out')}
      style={toneStyle(tone)}
      onClick={open}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
          e.preventDefault();
          open();
        }
      }}
      tabIndex={0}
      aria-label={`${item.name}, ${formatPaise(item.pricePaise)}. Open for details`}
    >
      <div className="card-media">
        {item.imageUrl ? <CardPhoto key={item.imageUrl} url={item.imageUrl} fallback={tile} /> : tile}
        {badge && <span className="card-badge">{badge}</span>}
        {soldOut ? (
          <span className="card-soldout">Sold out</span>
        ) : (
          <div className="card-action" onClick={(e) => e.stopPropagation()}>
            {inCart ? (
              <div className="card-stepper">
                <button type="button" className="pressable grid h-full place-items-center" onClick={less} aria-label={`One less ${item.name}`}>
                  <Minus className="h-3.5 w-3.5" strokeWidth={3} />
                </button>
                <span className="overflow-hidden text-center">
                  <span ref={qtyRef} className="block tabular-nums" aria-live="polite">
                    {qty}
                  </span>
                </span>
                <button type="button" className="pressable grid h-full place-items-center" onClick={addOne} aria-label={`One more ${item.name}`}>
                  <Plus className="h-3.5 w-3.5" strokeWidth={3} />
                </button>
              </div>
            ) : (
              <button type="button" className="card-add pressable" disabled={paused} onClick={addOne} aria-label={`Add ${item.name}`}>
                ADD
              </button>
            )}
          </div>
        )}
      </div>
      <div className="px-0.5 pt-2">
        <VegDot veg={item.veg} size="sm" />
        <h3 className={cx('mt-1 line-clamp-2 min-h-[34px] text-[13px] font-semibold leading-[17px]', soldOut ? 'text-ink-3' : 'text-ink')}>{item.name}</h3>
        <p className={cx('mt-1 text-[15px] font-extrabold tabular-nums', soldOut ? 'text-ink-3' : 'text-ink')}>{formatPaise(item.pricePaise)}</p>
      </div>
    </li>
  );
});
