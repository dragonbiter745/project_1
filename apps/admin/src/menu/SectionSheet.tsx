import { useRef, useState } from 'react';
import { Field, FormError, inputClass } from '@foodcourt/finance-ui';
import { newRequestKey, shopAdmin } from '@foodcourt/firebase-client/shop-admin';
import { MEAL_KEYS, MEAL_LABELS, mealsOf, type MealKey, type MenuCategory } from '@foodcourt/shared';
import { Sheet, cx, run } from '@foodcourt/ui';
import { REMOVE_BUTTON, SAVE_BUTTON } from './formStyles';

export interface SectionTarget {
  seq: number;
  category: MenuCategory | null;
}

/** Add a section (Rolls, Drinks…), or rename or remove one. A section with dishes cannot be removed. */
export function SectionSheet({ open, onClose, target }: { open: boolean; onClose: () => void; target: SectionTarget }) {
  return (
    <Sheet open={open} onClose={onClose} title={target.category ? 'Edit section' : 'Add a section'} description={target.category?.name}>
      <SectionForm key={target.seq} category={target.category} onDone={onClose} />
    </Sheet>
  );
}

function SectionForm({ category, onDone }: { category: MenuCategory | null; onDone: () => void }) {
  const requestKey = useRef(newRequestKey());
  const [name, setName] = useState(category?.name ?? '');
  // Until the owner picks, a new section follows its name ("Bobas" → Snacks), as the diner's menu would.
  const [picked, setPicked] = useState<MealKey[] | null>(category ? mealsOf(category) : null);
  const meals = picked ?? mealsOf({ name });
  const toggle = (m: MealKey) => setPicked(meals.includes(m) ? meals.filter((x) => x !== m) : MEAL_KEYS.filter((k) => k === m || meals.includes(k)));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (name.trim().length < 2) return setError('Give the section a name.');
    setError('');
    setSaving(true);
    const ok = await run(shopAdmin({ action: 'SAVE_CATEGORY', requestKey: requestKey.current, categoryId: category?.id, name, meals }));
    setSaving(false);
    if (ok) onDone();
  };

  const remove = async () => {
    if (!category) return;
    setSaving(true);
    const ok = await run(shopAdmin({ action: 'DELETE_CATEGORY', categoryId: category.id }));
    setSaving(false);
    if (ok) onDone();
  };

  return (
    <form
      className="space-y-4 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Field label="Section name">{(id) => <input id={id} className={inputClass} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Rolls" autoComplete="off" autoFocus />}</Field>
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-ink">Shows under</legend>
        <p className="mb-2 text-sm text-ink-3">The meal tabs on the menu where diners find this section. Pick none to show it only under All.</p>
        <div className="flex flex-wrap gap-2">
          {MEAL_KEYS.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={meals.includes(m)}
              onClick={() => toggle(m)}
              className={cx(
                'pressable h-10 rounded-full px-4 text-[0.875rem] font-bold ring-1 ring-inset transition-colors',
                meals.includes(m) ? 'bg-ink text-white ring-ink' : 'bg-surface text-ink ring-line-strong'
              )}
            >
              {MEAL_LABELS[m]}
            </button>
          ))}
        </div>
      </fieldset>
      <FormError text={error} />
      <button type="submit" disabled={saving} className={SAVE_BUTTON}>
        {saving ? 'Saving…' : category ? 'Save' : 'Add section'}
      </button>
      {category &&
        (category.items.length ? (
          <p className="text-center text-sm text-ink-3">To remove this section, first move or remove its {category.items.length} {category.items.length === 1 ? 'dish' : 'dishes'}.</p>
        ) : (
          <button type="button" className={REMOVE_BUTTON} onClick={() => void remove()} disabled={saving}>
            Remove this section
          </button>
        ))}
    </form>
  );
}
