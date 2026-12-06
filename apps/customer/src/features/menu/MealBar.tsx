import { LayoutGrid } from 'lucide-react';
import { thumbUrlOf } from '@foodcourt/shared';
import { cx } from '../../lib/format';
import { MEALS, type Meal } from './meals';
import { Glyph, toneStyle } from './tones';

interface MealBarProps {
  selected: Meal['key'] | null;
  onSelect: (key: Meal['key'] | null) => void;
  /** A real dish photo for each meal (its most ordered dish that has one). */
  photos: Partial<Record<Meal['key'], string>>;
}

/** Tabs pinned under the shop band: All, then the four meals, each with a round photo of a dish. */
export function MealBar({ selected, onSelect, photos }: MealBarProps) {
  return (
    <nav aria-label="Meals" className="mx-auto grid max-w-5xl grid-cols-5 px-2">
      <button type="button" aria-pressed={selected === null} onClick={() => onSelect(null)} className={cx('meal-tab pressable', selected === null && 'is-on')} style={{ '--tn': '#ff7a2f' } as React.CSSProperties}>
        <span className="meal-tab-img meal-tab-all">
          <LayoutGrid className="h-5 w-5" strokeWidth={2.25} />
        </span>
        <span className="meal-tab-label">All</span>
      </button>
      {MEALS.map((meal) => {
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
              {photo ? (
                <img src={thumbUrlOf(photo) ?? photo} alt="" decoding="async" width={240} height={180} />
              ) : (
                <Glyph name={meal.tone.glyph} className="h-6 w-6" />
              )}
            </span>
            <span className="meal-tab-label">{meal.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
