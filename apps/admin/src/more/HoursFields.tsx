import { useState } from 'react';
import { X } from 'lucide-react';
import { getIstDateKey, type ShopHours } from '@foodcourt/shared';
import { inputClass } from '@foodcourt/finance-ui';
import { cx } from '@foodcourt/ui';

// Monday first, as people read a week; the keys are the ones the server uses (0 = Sunday).
const DAYS = [['1', 'Monday'], ['2', 'Tuesday'], ['3', 'Wednesday'], ['4', 'Thursday'], ['5', 'Friday'], ['6', 'Saturday'], ['0', 'Sunday']] as const;
export type Week = NonNullable<ShopHours['week']>;
const dayText = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Days that differ from the usual hours: closed, or open at other times. */
export function WeekFields({ usual, week, onChange }: { usual: { open: string; close: string }; week: Week; onChange: (w: Week) => void }) {
  const set = (day: string, value: { open: string; close: string } | null | undefined) => {
    const next = { ...week } as Record<string, { open: string; close: string } | null>;
    if (value === undefined) delete next[day];
    else next[day] = value;
    onChange(next as Week);
  };
  return (
    <fieldset>
      <legend className="text-sm font-medium text-ink">Each day of the week</legend>
      <p className="mt-0.5 text-[0.8125rem] text-ink-3">Customers see when you open next. Online orders stop by themselves on closed days.</p>
      <ul className="mt-2 divide-y divide-line/70 rounded-[14px] ring-1 ring-inset ring-line-strong">
        {DAYS.map(([key, name]) => {
          const own = (week as Record<string, { open: string; close: string } | null | undefined>)[key];
          const mode = own === undefined ? 'usual' : own === null ? 'closed' : 'own';
          return (
            <li key={key} className="px-3.5 py-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[0.9375rem] font-semibold text-ink">{name}</span>
                <select
                  aria-label={`${name} hours`}
                  value={mode}
                  onChange={(e) => set(key, e.target.value === 'usual' ? undefined : e.target.value === 'closed' ? null : { open: own?.open ?? usual.open, close: own?.close ?? usual.close })}
                  className={cx('h-11 rounded-[10px] bg-surface px-2 text-[0.875rem] font-semibold outline-none ring-1 ring-inset ring-line-strong focus:ring-2 focus:ring-accent', mode === 'closed' ? 'text-danger' : 'text-ink')}
                >
                  <option value="usual">
                    Usual ({usual.open} to {usual.close})
                  </option>
                  <option value="closed">Closed</option>
                  <option value="own">Different times</option>
                </select>
              </div>
              {own && (
                <div className="mt-2 grid grid-cols-2 gap-3 pb-1.5">
                  <input type="time" aria-label={`${name} opens at`} className={inputClass} value={own.open} onChange={(e) => set(key, { ...own, open: e.target.value })} />
                  <input type="time" aria-label={`${name} closes at`} className={inputClass} value={own.close} onChange={(e) => set(key, { ...own, close: e.target.value })} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

/** Single dates the shop is shut. Past ones drop off by themselves. */
export function HolidayFields({ days, onChange }: { days: string[]; onChange: (d: string[]) => void }) {
  const [pick, setPick] = useState('');
  const today = getIstDateKey();
  const add = () => {
    if (pick >= today && !days.includes(pick)) onChange([...days, pick].sort());
    setPick('');
  };
  return (
    <div>
      <label htmlFor="holiday" className="text-sm font-medium text-ink">
        Holidays
      </label>
      <div className="mt-1.5 flex gap-2">
        <input id="holiday" type="date" min={today} className={inputClass} value={pick} onChange={(e) => setPick(e.target.value)} />
        <button type="button" onClick={add} disabled={!pick || pick < today} className="pressable h-12 shrink-0 rounded-[12px] bg-surface px-5 text-[0.875rem] font-bold text-ink ring-1 ring-inset ring-line-strong disabled:opacity-50">
          Add
        </button>
      </div>
      {days.length > 0 && (
        <ul className="mt-2.5 flex flex-wrap gap-2">
          {days.map((d) => (
            <li key={d}>
              <button type="button" onClick={() => onChange(days.filter((x) => x !== d))} aria-label={`Remove holiday ${dayText.format(new Date(d))}`} className="pressable inline-flex h-11 items-center gap-1.5 rounded-full bg-surface-2 px-3.5 text-[0.875rem] font-semibold text-ink">
                {dayText.format(new Date(d))} <X className="h-4 w-4 text-ink-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
