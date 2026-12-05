import { Search } from 'lucide-react';
import { cx } from '../../lib/format';
import { MEALS, type Meal } from './meals';
import { Glyph, toneStyle } from './tones';

interface MealBarProps {
  selected: Meal['key'] | null;
  /** Tapping the picked box again goes back to the full menu. */
  onSelect: (key: Meal['key'] | null) => void;
  onSearch: () => void;
}

/** Search plus the four meal boxes, pinned under the shop band. */
export function MealBar({ selected, onSelect, onSearch }: MealBarProps) {
  return (
    <div className="mx-auto flex max-w-5xl items-stretch gap-2 px-4 pb-2.5">
      <button type="button" onClick={onSearch} aria-label="Search all shops" className="meal-box meal-search pressable grid w-12 shrink-0 place-items-center">
        <Search className="h-5 w-5" strokeWidth={2.25} />
      </button>
      <nav aria-label="Meals" className="grid min-w-0 flex-1 grid-cols-4 gap-2">
        {MEALS.map((meal) => {
          const on = meal.key === selected;
          return (
            <button
              key={meal.key}
              type="button"
              aria-pressed={on}
              onClick={() => onSelect(on ? null : meal.key)}
              style={toneStyle(meal.tone)}
              className={cx('meal-box pressable flex h-[58px] min-w-0 flex-col items-center justify-center gap-0.5', on && 'is-on')}
            >
              <Glyph name={meal.tone.glyph} className="h-6 w-6" />
              <span className="max-w-full truncate px-1 text-[12.5px] font-bold leading-tight">{meal.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
