import { LayoutGrid } from 'lucide-react';
import { thumbUrlOf } from '@foodcourt/shared';
import { cx } from '../../lib/format';
import { TABS, type TabKey } from './meals';
import { Glyph, toneStyle } from './tones';

interface MealBarProps {
  selected: TabKey | null;
  onSelect: (key: TabKey | null) => void;
  /** A real dish photo for each meal (its most ordered dish that has one). */
  photos: Partial<Record<TabKey, string>>;
  /** Photos of the most ordered dishes; the All tab tiles four of them. */
  allPhotos: string[];
}

const thumb = (url: string) => thumbUrlOf(url) ?? url;

/** Tabs pinned under the shop band: All, Everyone's Fav, then the four meals, each a round dish photo. */
export function MealBar({ selected, onSelect, photos, allPhotos }: MealBarProps) {
  const collage = allPhotos.length >= 4;
  return (
    <nav aria-label="Meals" className="meal-tabs no-scrollbar mx-auto max-w-5xl">
      <button
        type="button"
        aria-pressed={selected === null}
        onClick={() => onSelect(null)}
        className={cx('meal-tab pressable', selected === null && 'is-on')}
        style={{ '--tn': '#f2701f' } as React.CSSProperties}
      >
        <span className={cx('meal-tab-img', collage && 'meal-tab-collage')}>
          {(collage ? allPhotos.slice(0, 4) : allPhotos.slice(0, 1)).map((url) => (
            <img key={url} src={thumb(url)} alt="" decoding="async" width={240} height={180} />
          ))}
          {/* A shop with no dish photos yet still gets an icon, not an empty circle. */}
          {allPhotos.length === 0 && <LayoutGrid className="h-5 w-5" strokeWidth={2.25} />}
        </span>
        <span className="meal-tab-label">All</span>
      </button>
      {TABS.map((meal) => {
        const on = meal.key === selected;
        const photo = photos[meal.key];
        return (
          <button
            key={meal.key}
            type="button"
            aria-pressed={on}
            onClick={() => onSelect(on ? null : meal.key)}
            style={toneStyle(meal.tone)}
            className={cx('meal-tab pressable', on && 'is-on')}
          >
            <span className="meal-tab-img">
              {photo ? <img src={thumb(photo)} alt="" decoding="async" width={240} height={180} /> : <Glyph name={meal.tone.glyph} className="h-6 w-6" />}
            </span>
            <span className="meal-tab-label">{meal.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
