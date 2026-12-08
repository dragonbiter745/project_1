import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Circle, MapPin, Plus, Rocket } from 'lucide-react';
import { createLocation, launchLocation, listLocations, setLaunchStep, type Location } from '@foodcourt/firebase-client/operations';
import { LAUNCH_STEPS, launchProgress } from '@foodcourt/shared';
import { Button, Sheet, cx, run } from '@foodcourt/ui';
import { jsonEqual, useLocal } from '../../lib/store';

const inputClass = 'h-11 w-full rounded-field bg-surface px-3 text-base text-ink ring-1 ring-inset ring-line-strong outline-none focus:ring-2 focus:ring-accent/60';
const isLive = (v: Location) => v.status !== 'draft';

/** Every campus Qrave runs in, and the checklist for opening a new one. */
export function Locations() {
  const [venues, setVenues] = useState<Location[] | null>(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const vendors = useLocal((s) => s.vendors, jsonEqual);

  const load = useCallback(() => {
    setError('');
    listLocations()
      .then((v) => {
        setVenues(v);
        setSelected((cur) => cur ?? v[0]?.id ?? null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const current = venues?.find((v) => v.id === selected) ?? null;
  const live = (venues ?? []).filter(isLive);

  const toggle = async (step: (typeof LAUNCH_STEPS)[number]['key'], done: boolean) => {
    if (!current) return;
    setVenues((list) => list?.map((v) => (v.id === current.id ? { ...v, launch: { ...v.launch, [step]: done } } : v)) ?? list);
    const ok = await run(setLaunchStep(current.id, step, done));
    if (!ok) load();
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
      <section aria-label="Locations" className="space-y-3">
        <p className="text-sm text-ink-3">
          {live.length} live · {(venues?.length ?? 0) - live.length} being set up. Company totals add every live campus together.
        </p>
        {error && (
          <div role="alert" className="rounded-card bg-danger-tint p-4 text-sm text-danger">
            {error}{' '}
            <button type="button" className="font-semibold underline" onClick={load}>
              Try again
            </button>
          </div>
        )}
        {(venues ?? []).map((v) => {
          const p = launchProgress(v);
          return (
            <button
              key={v.id}
              type="button"
              onClick={() => setSelected(v.id)}
              aria-pressed={v.id === selected}
              className={cx(
                'pressable flex w-full items-center gap-3 rounded-card p-3 text-left ring-1 ring-inset',
                v.id === selected ? 'bg-accent-tint ring-accent' : 'bg-surface ring-line'
              )}
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface-2 text-ink-2">
                <MapPin className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-ink">{v.name}</span>
                <span className="block text-xs text-ink-3">{isLive(v) ? 'Live' : `Draft · ${p.done} of ${p.total} steps`}</span>
              </span>
              <span className={cx('rounded-full px-2 py-0.5 text-xs font-bold', isLive(v) ? 'bg-ready-tint text-ready' : 'bg-surface-2 text-ink-2')}>{isLive(v) ? 'Live' : 'Draft'}</span>
            </button>
          );
        })}
        <Button variant="outline" block icon={<Plus className="h-4 w-4" />} onClick={() => setAdding(true)}>
          Add a new location
        </Button>
      </section>

      <section className="min-w-0">
        {!current ? (
          <p className="rounded-sheet bg-surface p-8 text-center text-ink-3 ring-1 ring-inset ring-line">{venues === null && !error ? 'Loading locations…' : 'No locations yet.'}</p>
        ) : isLive(current) ? (
          <article className="rounded-sheet bg-surface p-6 shadow-card ring-1 ring-inset ring-line/70">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-display text-3xl text-ink">{current.name}</h2>
              <span className="rounded-full bg-ready-tint px-2.5 py-1 text-xs font-bold text-ready">Live</span>
            </div>
            <p className="mt-1 text-sm text-ink-3">
              {[current.place, current.hours ? `open ${current.hours.open} to ${current.hours.close}` : null].filter(Boolean).join(' · ') || 'Food court'}
            </p>
            <h3 className="mt-6 text-sm font-semibold text-ink">Shops</h3>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {vendors.map((s) => (
                <li key={s.id} className="flex items-center justify-between rounded-card bg-surface-2 px-3 py-2.5 text-sm">
                  <span className="font-semibold text-ink">{s.name}</span>
                  <span className={cx('text-xs font-bold', s.status === 'active' ? (s.acceptingOrders ? 'text-ready' : 'text-prep') : 'text-ink-3')}>
                    {s.status === 'active' ? (s.acceptingOrders ? 'Open' : 'Paused') : 'Coming soon'}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-ink-3">Orders, payments and finance for this campus are on Live orders, Payments and Finance.</p>
          </article>
        ) : (
          <article className="rounded-sheet bg-surface p-6 shadow-card ring-1 ring-inset ring-line/70">
            <h2 className="font-display text-3xl text-ink">{current.name}</h2>
            <p className="mt-1 text-sm text-ink-3">Work through the steps. Diners can't see this campus until you launch it.</p>
            <ul className="mt-5 space-y-2">
              {LAUNCH_STEPS.map((s) => {
                const done = Boolean(current.launch?.[s.key]);
                return (
                  <li key={s.key}>
                    <button
                      type="button"
                      aria-pressed={done}
                      onClick={() => void toggle(s.key, !done)}
                      className={cx('pressable flex w-full items-start gap-3 rounded-card p-3 text-left ring-1 ring-inset', done ? 'bg-ready-tint ring-ready/30' : 'bg-surface ring-line')}
                    >
                      {done ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-ready" /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-ink-3" />}
                      <span>
                        <span className="block font-semibold text-ink">{s.label}</span>
                        <span className="block text-sm text-ink-3">{s.hint}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <LaunchButton venue={current} onLaunched={load} />
          </article>
        )}
      </section>

      <Sheet open={adding} onClose={() => setAdding(false)} title="Add a new location" description="It starts as a draft. Nothing changes for diners until you launch it.">
        <NewLocationForm
          onDone={(v) => {
            setAdding(false);
            setSelected(v.id);
            load();
          }}
        />
      </Sheet>
    </div>
  );
}

function LaunchButton({ venue, onLaunched }: { venue: Location; onLaunched: () => void }) {
  const p = launchProgress(venue);
  const [saving, setSaving] = useState(false);
  return (
    <div className="mt-5 flex flex-wrap items-center gap-3">
      <Button
        variant="accent"
        size="lg"
        disabled={!p.ready}
        loading={saving}
        icon={<Rocket className="h-4 w-4" />}
        onClick={async () => {
          if (!window.confirm(`Launch ${venue.name}? It becomes a live location in the console.`)) return;
          setSaving(true);
          const ok = await run(launchLocation(venue.id));
          setSaving(false);
          if (ok) onLaunched();
        }}
      >
        Launch this location
      </Button>
      <span className="text-sm text-ink-3">{p.ready ? 'Every step is done.' : `Finish all ${p.total} steps to launch.`}</span>
    </div>
  );
}

function NewLocationForm({ onDone }: { onDone: (v: Location) => void }) {
  const [name, setName] = useState('');
  const [place, setPlace] = useState('');
  const [open, setOpen] = useState('08:00');
  const [close, setClose] = useState('21:00');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return setError('Enter the campus name.');
        setError('');
        setSaving(true);
        try {
          onDone(await createLocation({ name, place, open, close }));
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setSaving(false);
        }
      }}
    >
      <label className="block text-sm font-medium text-ink">
        Campus name
        <input className={cx(inputClass, 'mt-1.5')} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="block text-sm font-medium text-ink">
        Where <span className="font-normal text-ink-3">(area, city)</span>
        <input className={cx(inputClass, 'mt-1.5')} value={place} maxLength={120} onChange={(e) => setPlace(e.target.value)} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium text-ink">
          Opens
          <input type="time" className={cx(inputClass, 'mt-1.5')} value={open} onChange={(e) => setOpen(e.target.value)} />
        </label>
        <label className="block text-sm font-medium text-ink">
          Closes
          <input type="time" className={cx(inputClass, 'mt-1.5')} value={close} onChange={(e) => setClose(e.target.value)} />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
      <Button type="submit" variant="accent" size="lg" block loading={saving}>
        Create draft
      </Button>
    </form>
  );
}
