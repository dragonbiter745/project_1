import { thumbUrlOf } from '@foodcourt/shared';
import { cx } from '../../lib/format';
import { Glyph, type Tone } from '../menu/tones';

/** The dish photo, or, until the kitchen adds one, a tile in the section's colour with its painted glyph. */
export function DishPhoto({ url, tone, className }: { url?: string; tone: Tone; className?: string }) {
  if (url) return <img src={thumbUrlOf(url) ?? url} alt="" loading="lazy" decoding="async" className={cx('object-cover', className)} />;
  return (
    <span aria-hidden className={cx('grid place-items-center overflow-hidden', className)} style={{ background: tone.t, color: tone.c }}>
      <Glyph name={tone.glyph} className="h-[52%] w-[52%] -rotate-6" />
    </span>
  );
}
