import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { thumbUrlOf } from '@foodcourt/shared';
import { cx } from '../../lib/format';
import { Glyph, toneStyle, type Tone } from './tones';

export const shelfDomId = (id: string) => `shelf-${id}`;

/**
 * Which ends of a sideways row still have more to scroll to. Drives the arrow buttons (mouse and
 * trackpad users have no other easy way to move a row) and the soft fade at the clipped edge.
 */
function useRowEnds(deps: unknown) {
  const ref = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ start: false, end: false });
  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const start = el.scrollLeft > 4;
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setEnds((p) => (p.start === start && p.end === end ? p : { start, end }));
  }, []);
  useEffect(() => {
    measure();
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, deps]);
  const page = (dir: 1 | -1) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8 });
  };
  return { ref, ends, measure, page };
}

function RowArrows({ ends, page, label }: { ends: { start: boolean; end: boolean }; page: (d: 1 | -1) => void; label: string }) {
  return (
    <>
      <button type="button" tabIndex={-1} aria-label={`Scroll ${label} back`} onClick={() => page(-1)} className={cx('row-arrow is-prev', ends.start && 'is-shown')}>
        <ChevronLeft className="h-5 w-5" strokeWidth={2.5} />
      </button>
      <button type="button" tabIndex={-1} aria-label={`Scroll ${label} on`} onClick={() => page(1)} className={cx('row-arrow is-next', ends.end && 'is-shown')}>
        <ChevronRight className="h-5 w-5" strokeWidth={2.5} />
      </button>
    </>
  );
}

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
 * One row of the menu: cards that scroll sideways, like a quick-commerce shelf. "See all" opens the
 * same cards as a grid, so a long section never needs a long sideways swipe.
 */
export function Shelf({ id, title, note, tone, children }: ShelfProps) {
  const [all, setAll] = useState(false);
  const many = children.length > 3;
  const row = useRowEnds(`${all}-${children.length}`);
  return (
    <section id={shelfDomId(id)} aria-labelledby={`${shelfDomId(id)}-h`} className="shelf" style={toneStyle(tone)}>
      <div className="flex items-end justify-between gap-3 px-4">
        <div className="min-w-0">
          <h2 id={`${shelfDomId(id)}-h`} className="truncate font-display text-[20px] font-extrabold leading-tight text-ink">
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
      {all ? (
        <ul className="shelf-grid mt-3">{children}</ul>
      ) : (
        <div className={cx('row-wrap', row.ends.start && 'fade-start', row.ends.end && 'fade-end')}>
          <ul ref={row.ref} onScroll={row.measure} className="shelf-row no-scrollbar mt-3">
            {children}
          </ul>
          <RowArrows ends={row.ends} page={row.page} label={title} />
        </div>
      )}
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

/** "Shop by category": one sideways row of photo tiles; a tap jumps to that shelf. */
export function CategoryStrip({ tiles, onPick }: { tiles: CategoryTile[]; onPick: (id: string) => void }) {
  const row = useRowEnds(tiles.length);
  return (
    <section aria-label="Shop by category" className="pt-5">
      <h2 className="px-4 font-display text-[20px] font-extrabold leading-tight text-ink">Shop by category</h2>
      <div className={cx('row-wrap', row.ends.start && 'fade-start', row.ends.end && 'fade-end')}>
        <ul ref={row.ref} onScroll={row.measure} className="cat-strip no-scrollbar mt-3">
          {tiles.map((t) => (
            <li key={t.id} style={toneStyle(t.tone) as CSSProperties}>
              <button type="button" onClick={() => onPick(t.id)} className="cat-tile pressable">
                <span className="cat-tile-img">
                  {t.imageUrl ? (
                    <img src={thumbUrlOf(t.imageUrl) ?? t.imageUrl} alt="" loading="lazy" decoding="async" width={240} height={180} />
                  ) : (
                    <Glyph name={t.tone.glyph} className="h-9 w-9" />
                  )}
                </span>
                <span className="cat-tile-label">{t.label}</span>
              </button>
            </li>
          ))}
        </ul>
        <RowArrows ends={row.ends} page={row.page} label="categories" />
      </div>
    </section>
  );
}
