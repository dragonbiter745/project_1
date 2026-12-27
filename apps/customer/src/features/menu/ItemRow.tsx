import { memo, useState } from 'react';
import { Heart } from 'lucide-react';
import { favouriteKey, formatPaise, isFavourite, thumbUrlOf, type MenuItem } from '@foodcourt/shared';
import { VegDot } from '@foodcourt/ui';
import { useAuth } from '../../lib/authStore';
import { cx, prefersReducedMotion } from '../../lib/format';
import { said, t } from '../../lib/i18n';
import type { ShopState } from '../../lib/shop';
import { useLocal } from '../../lib/store';
import { notifyError } from '../../lib/toast';
import { toggleFavourite } from '../auth/account';
import { qtyOf, useCart } from '../cart/cartStore';
import { useUi } from '../ui/uiStore';
import { AddControl, dishLabel, whyNot } from './AddControl';
import { openDish } from './dishStore';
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
      showLogin(t('Sign in to save your favourite dishes.'));
      return;
    }
    if (!saved && !prefersReducedMotion()) {
      e.currentTarget.firstElementChild?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.3)' }, { transform: 'scale(1)' }], {
        duration: 320,
        easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
      });
    }
    toggleFavourite(vendorId, itemId, !saved).catch((err: unknown) =>
      notifyError(t("Couldn't save that"), { description: said((err as Error).message) || t('Try again.') })
    );
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={saved}
      aria-label={saved ? t('Remove {dish} from favourites', { dish: name }) : t('Save {dish} to favourites', { dish: name })}
      className="-my-1 grid h-11 w-11 shrink-0 place-items-center rounded-full"
    >
      <Heart
        className={cx('h-[18px] w-[18px] transition-colors duration-200', saved ? 'fill-accent text-accent' : 'text-ink-2')}
        strokeWidth={1.75}
      />
    </button>
  );
}

interface ItemRowProps {
  item: MenuItem;
  vendorId: string;
  soldOut: boolean;
  state: ShopState;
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
export const ItemRow = memo(function ItemRow({ item, vendorId, soldOut, state, tone, section }: ItemRowProps) {
  const inCart = useCart(qtyOf(item.id)) > 0;
  // No photo yet: a painted tile in the section's colour, with the dish's initials stamped on it.
  const tile = (
    <span className="dish-tile" aria-hidden>
      <Glyph name={tone.glyph} className="dish-tile-glyph" />
      <span className="dish-tile-mark">{initials(item.name)}</span>
    </span>
  );

  return (
    <li className={cx('dish-card relative', inCart && 'is-in', soldOut && 'is-out')} style={toneStyle(tone)}>
      <span className="relative shrink-0">
        {item.imageUrl ? <DishPhoto key={item.imageUrl} url={item.imageUrl} soldOut={soldOut} fallback={tile} /> : tile}
        {isFavourite(item) && <span className="absolute left-1 top-1 rounded-md bg-[rgb(var(--plum))] px-1.5 py-0.5 text-[0.75rem] font-extrabold text-[#FFD9B8]">{t('Fav')}</span>}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className={cx('text-[1rem] font-extrabold leading-snug [overflow-wrap:anywhere]', soldOut ? 'text-ink-2' : 'text-ink')}>
          {/* The button's area is stretched over the whole card; Add sits above it. */}
          <button type="button" onClick={() => openDish({ item, vendorId, section, tone })} aria-label={dishLabel(item, whyNot(state, soldOut))} className="text-left after:absolute after:inset-0 after:rounded-[20px] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-[3px] focus-visible:after:outline-ink">
            {item.name}
          </button>
        </h3>
        {item.desc && <p className="mt-0.5 line-clamp-2 text-[0.8438rem] leading-snug text-ink-3">{item.desc}</p>}
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
          <span className={cx('font-display text-[1.25rem] font-extrabold tabular-nums', soldOut ? 'text-ink-2' : 'text-ink')}>{formatPaise(item.pricePaise)}</span>
          <span className="inline-flex items-center gap-1.5 text-[0.8125rem] text-ink-2" aria-hidden>
            <VegDot veg={item.veg} size="sm" /> {item.veg ? t('Veg') : t('Non-veg')}
          </span>
        </p>
        <AddControl item={item} vendorId={vendorId} state={state} soldOut={soldOut} colour={tone.c} className="z-[1] w-[104px] shrink-0" />
        </div>
      </div>
    </li>
  );
});
