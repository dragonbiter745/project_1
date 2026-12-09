import { memo, useEffect, useRef, useState } from 'react';
import { Heart, Minus, Plus } from 'lucide-react';
import { favouriteKey, formatPaise, isFavourite, thumbUrlOf, type MenuItem } from '@foodcourt/shared';
import { VegDot } from '@foodcourt/ui';
import { useAuth } from '../../lib/authStore';
import { useAppPrice } from '../../lib/appPrice';
import { cx, prefersReducedMotion } from '../../lib/format';
import { useLocal } from '../../lib/store';
import { notifyError } from '../../lib/toast';
import { toggleFavourite } from '../auth/account';
import { useCart } from '../cart/cartStore';
import { useUi } from '../ui/uiStore';
import { openDish } from './dishStore';
import { buzz, flyToCart } from './flyToCart';
import { Glyph, toneStyle, type Tone } from './tones';

// One Set per favourites array, shared by every row, so a menu of hundreds of rows stays cheap.
const sets = new WeakMap<string[], Set<string>>();
const EMPTY: string[] = [];
function asSet(list: string[]): Set<string> {
  let set = sets.get(list);
  if (!set) sets.set(list, (set = new Set(list)));
  return set;
}

/**
 * Loads the small copy of a dish photo (about 10 KB); a photo that has none yet falls back to the full one,
 * and a photo that will not load at all falls back to the dish's painted tile, never a broken image.
 */
function DishPhoto({ url, soldOut, fallback }: { url: string; soldOut: boolean; fallback: React.ReactNode }) {
  const [src, setSrc] = useState(() => thumbUrlOf(url) ?? url);
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return (
    <img
      src={src}
      onError={() => (src === url ? setFailed(true) : setSrc(url))}
      alt=""
      loading="lazy"
      decoding="async"
      width={84}
      height={84}
      className={cx('block h-[84px] w-[84px] rounded-[14px] bg-surface-2 object-cover', soldOut && 'opacity-60 grayscale')}
    />
  );
}

export function FavouriteButton({ vendorId, itemId, name }: { vendorId: string; itemId: string; name: string }) {
  const member = useAuth((s) => Boolean(s.user?.member));
  const key = favouriteKey(vendorId, itemId);
  const saved = useLocal((s) => {
    const uid = useAuth.getState().user?.uid;
    return asSet((uid && s.users[uid]?.favourites) || EMPTY).has(key);
  });
  const showLogin = useUi((s) => s.showLogin);

  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!member) {
      showLogin('Sign in to save your favourite dishes.');
      return;
    }
    if (!saved && !prefersReducedMotion()) {
      e.currentTarget.firstElementChild?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.3)' }, { transform: 'scale(1)' }], {
        duration: 320,
        easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
      });
    }
    toggleFavourite(vendorId, itemId, !saved).catch((err: unknown) =>
      notifyError("Couldn't update favourites", { description: (err as Error).message || 'Try again.' })
    );
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={saved}
      aria-label={saved ? `Remove ${name} from favourites` : `Save ${name} to favourites`}
      className="-my-2 grid h-10 w-10 place-items-center rounded-full"
    >
      <Heart
        className={cx('h-[18px] w-[18px] transition-colors duration-200', saved ? 'fill-accent text-accent' : 'text-ink-3')}
        strokeWidth={1.75}
      />
    </button>
  );
}

interface ItemRowProps {
  item: MenuItem;
  vendorId: string;
  soldOut: boolean;
  paused: boolean;
  tone: Tone;
  section: string;
}

/** "Ghee Pudi Idli (2)" → "GP": the first letters of the first two words, ignoring counts and slashes. */
const initials = (name: string): string =>
  name
    .replace(/\(.*?\)/g, '')
    .split(/[\s/+&-]+/)
    .filter((w) => /^[a-z]/i.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

// Each card subscribes to its own cart quantity, so adding one item re-renders one card.
export const ItemRow = memo(function ItemRow({ item, vendorId, soldOut, paused, tone, section }: ItemRowProps) {
  const price = useAppPrice();
  const qty = useCart((s) => s.items[item.id]?.qty ?? 0);
  const add = useCart((s) => s.add);
  const decrement = useCart((s) => s.decrement);
  const inCart = qty > 0;
  const qtyRef = useRef<HTMLSpanElement>(null);
  const shown = useRef(qty);
  // The stepper mounts on first add (then stays for the crossfade), keeping hidden nodes out of a full menu.
  const [stepperMounted, setStepperMounted] = useState(inCart);
  if (inCart && !stepperMounted) setStepperMounted(true);

  // The number rolls up on more and down on fewer.
  useEffect(() => {
    const dir = qty > shown.current ? 1 : -1;
    if (qty > 0 && shown.current > 0 && qty !== shown.current && !prefersReducedMotion()) {
      qtyRef.current?.animate([{ transform: `translateY(${dir * 70}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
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
  const open = () => openDish({ item, vendorId, section, tone, blocked: paused || soldOut });
  // No photo yet: a painted tile in the section's colour, with the dish's initials stamped on it.
  const tile = (
    <span className="dish-tile" aria-hidden>
      <Glyph name={tone.glyph} className="dish-tile-glyph" />
      <span className="dish-tile-mark">{initials(item.name)}</span>
    </span>
  );

  return (
    <li
      className={cx('dish-card', inCart && 'is-in', soldOut && 'is-out')}
      style={toneStyle(tone)}
      onClick={open}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
          e.preventDefault();
          open();
        }
      }}
      tabIndex={0}
      aria-label={`${item.name}, ${formatPaise(price(item.pricePaise))}. Open for details`}
    >
      <span className="relative shrink-0">
        {item.imageUrl ? <DishPhoto key={item.imageUrl} url={item.imageUrl} soldOut={soldOut} fallback={tile} /> : tile}
        {isFavourite(item) && <span className="absolute left-1 top-1 rounded-md bg-[rgb(var(--plum))] px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-[#FFD9B8]">FAV</span>}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          {!item.veg && <VegDot veg={false} size="sm" className="mt-[5px] shrink-0" />}
          <h3 className={cx('text-[16px] font-extrabold leading-snug [overflow-wrap:anywhere]', soldOut ? 'text-ink-3' : 'text-ink')}>{item.name}</h3>
        </div>
        {item.desc && <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-ink-3">{item.desc}</p>}
        <p className={cx('mt-1 font-display text-[20px] font-extrabold tabular-nums', soldOut ? 'text-ink-3' : 'text-ink')}>{formatPaise(price(item.pricePaise))}</p>
      </div>

      {soldOut ? (
        <span className="shrink-0 rounded-[10px] bg-surface-2 px-3 py-2 text-[12.5px] font-bold text-ink-3">Sold out today</span>
      ) : (
        <div className="relative h-11 w-[100px] shrink-0" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="dish-add-btn pressable absolute inset-0"
            data-active={!inCart}
            inert={inCart}
            disabled={paused}
            onClick={addOne}
            aria-label={`Add ${item.name}`}
          >
            Add
          </button>
          {stepperMounted && (
            <div className="dish-stepper absolute inset-0" data-active={inCart} inert={!inCart}>
              <button type="button" className="pressable grid h-11 place-items-center" onClick={() => decrement(item.id)} aria-label={`One less ${item.name}`}>
                <Minus className="h-4 w-4" strokeWidth={2.75} />
              </button>
              <span className="overflow-hidden text-center">
                <span ref={qtyRef} className="block tabular-nums" aria-live="polite">
                  {Math.max(qty, 1)}
                </span>
              </span>
              <button type="button" className="pressable grid h-11 place-items-center" onClick={addOne} aria-label={`One more ${item.name}`}>
                <Plus className="h-4 w-4" strokeWidth={2.75} />
              </button>
            </div>
          )}
        </div>
      )}
    </li>
  );
});
