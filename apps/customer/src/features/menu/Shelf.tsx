import { useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { thumbUrlOf } from '@foodcourt/shared';
import { cx } from '../../lib/format';
import { Glyph, toneStyle, type Tone } from './tones';

export const shelfDomId = (id: string) => `shelf-${id}`;

interface ShelfProps {
  id: string;
  title: string;
  /** One short line under the title. */
  note?: string;
  tone: Tone;
  /** The cards, already in order. */
  children: ReactNode[];
}

/**
 * One row of the menu: cards that scroll sideways and snap, like a quick-commerce shelf. "See all"
 * opens the same cards as a three-column grid, so a long section never needs a long sideways swipe.
 */
export function Shelf({ id, title, note, tone, children }: ShelfProps) {
  const [all, setAll] = useState(false);
  const many = children.length > 3;
  return (
    <section id={shelfDomId(id)} aria-labelledby={`${shelfDomId(id)}-h`} className="shelf" style={toneStyle(tone)}>
      <div className="flex items-end justify-between gap-3 px-4">
        <div className="min-w-0">
          <h2 id={`${shelfDomId(id)}-h`} className="truncate font-display text-[21px] font-extrabold leading-tight text-ink">
            {title}
          </h2>
          {note && <p className="truncate text-[12.5px] font-medium text-ink-3">{note}</p>}
        </div>
        {many && (
          <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className="shelf-more pressable">
            {all ? 'Show less' : `See all ${children.length}`}
            <ChevronRight className={cx('h-4 w-4 transition-transform duration-200', all && 'rotate-90')} strokeWidth={2.5} />
          </button>
        )}
      </div>
      <ul className={cx('mt-3', all ? 'shelf-grid' : 'shelf-row no-scrollbar')}>{children}</ul>
    </section>
  );
}

export interface CategoryTile {
  id: string;
  label: string;
  tone: Tone;
  /** A dish photo from the section, if any has one. */
  imageUrl?: string;
}

/** "Shop by category": photo tiles in two rows that scroll sideways; a tap jumps to that shelf. */
export function CategoryStrip({ tiles, onPick }: { tiles: CategoryTile[]; onPick: (id: string) => void }) {
  return (
    <section aria-label="Shop by category" className="pt-5">
      <h2 className="px-4 font-display text-[21px] font-extrabold leading-tight text-ink">Shop by category</h2>
      <ul className="cat-strip no-scrollbar mt-3">
        {tiles.map((t, i) => (
          <li key={t.id} style={{ ...toneStyle(t.tone), '--i': i } as CSSProperties}>
            <button type="button" onClick={() => onPick(t.id)} className="cat-tile pressable">
              <span className="cat-tile-img">
                {t.imageUrl ? (
                  <img src={thumbUrlOf(t.imageUrl) ?? t.imageUrl} alt="" loading="lazy" decoding="async" width={240} height={180} />
                ) : (
                  <Glyph name={t.tone.glyph} className="h-10 w-10" />
                )}
              </span>
              <span className="cat-tile-label">{t.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
