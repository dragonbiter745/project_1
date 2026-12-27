import { useEffect, useMemo, useState } from 'react';
import { shopAdmin } from '@foodcourt/firebase-client/shop-admin';
import { formatPaise, isSpecialLive, thumbUrlOf, type MenuItem } from '@foodcourt/shared';
import { Skeleton, cx, run } from '@foodcourt/ui';
import { useLocal } from '../lib/store';

type Until = 'noon' | 'three' | 'closing';
const UNTIL: Array<[Until, string]> = [['noon', '12 noon'], ['three', '3:00 PM'], ['closing', 'Closing time']];

/** Today's special, like the canvas (O4 on a desktop, the toggle card on a phone): pick one dish, a line for diners, and when it ends. */
export function Special({ vendorId }: { vendorId: string }) {
  const vendor = useLocal((s) => s.vendors.find((v) => v.id === vendorId) ?? null);
  const menu = useLocal((s) => s.menus[vendorId] ?? null);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [until, setUntil] = useState<Until>('closing');
  const [busy, setBusy] = useState(false);
  const [seeded, setSeeded] = useState(false);

  const dishes = useMemo(() => (menu?.categories ?? []).flatMap((c) => c.items.map((item) => ({ item, section: c.name }))), [menu]);
  const special = vendor?.special;
  const live = isSpecialLive(special);

  // Start from what is live now, once.
  useEffect(() => {
    if (seeded || !vendor) return;
    setSeeded(true);
    if (special && isSpecialLive(special)) {
      setPicked(special.itemId);
      setNote(special.note ?? '');
    }
  }, [vendor, special, seeded]);

  if (!vendor || !menu) return <Skeleton className="h-96 w-full rounded-[20px]" />;

  const q = query.trim().toLowerCase();
  const shown = dishes.filter((d) => !q || d.item.name.toLowerCase().includes(q));
  const choice: MenuItem | undefined = dishes.find((d) => d.item.id === picked)?.item;
  const price = (p: number) => formatPaise(p);

  const save = async () => {
    if (!picked) return;
    setBusy(true);
    await run(shopAdmin({ action: 'SET_SPECIAL', itemId: picked, note: note.trim() || null, until }));
    setBusy(false);
  };
  const off = async () => {
    setBusy(true);
    await run(shopAdmin({ action: 'SET_SPECIAL', itemId: null }));
    setBusy(false);
    setPicked(null);
    setNote('');
  };

  return (
    <div className="space-y-4 md:space-y-5">
      <header>
        <h1 className="font-display text-[1.75rem] font-bold leading-none tracking-tight text-ink md:text-[2.125rem]">Today's special</h1>
        <p className="mt-1 text-[0.8125rem] text-ink-3">Pick one dish to feature at the top of the customer home page</p>
      </header>

      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] md:gap-6">
        <section className="rounded-[20px] bg-surface p-5 shadow-card ring-1 ring-inset ring-line/70 md:p-6" aria-labelledby="special-pick">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id="special-pick" className="text-[1.1875rem] font-bold tracking-tight text-ink">Choose the dish</h2>
            {live && <span className="rounded-full bg-ready-tint px-3 py-1 text-[0.7812rem] font-bold text-ready">Live on the home page</span>}
          </div>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a dish" aria-label="Find a dish" className="h-12 w-full rounded-[14px] bg-surface px-4 text-[0.9375rem] text-ink outline-none ring-1 ring-inset ring-line-strong placeholder:text-ink-3 focus:ring-2 focus:ring-accent" />
          <ul className="mt-3 grid max-h-[330px] grid-cols-1 gap-2.5 overflow-y-auto sm:grid-cols-2" role="listbox" aria-label="Dishes">
            {shown.slice(0, 60).map(({ item }) => {
              const on = item.id === picked;
              const photo = item.imageUrl ? (thumbUrlOf(item.imageUrl) ?? item.imageUrl) : null;
              return (
                <li key={item.id}>
                  <button type="button" role="option" aria-selected={on} onClick={() => setPicked(item.id)} className={cx('pressable flex w-full items-center gap-3 rounded-[14px] border bg-surface p-2.5 text-left', on ? 'border-accent bg-accent-tint ring-1 ring-accent' : 'border-line')}>
                    {photo ? <img src={photo} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-[10px] object-cover" /> : <span aria-hidden className="h-12 w-12 shrink-0 rounded-[10px] bg-surface-2" />}
                    <span className="min-w-0">
                      <span className="block text-[0.9062rem] font-extrabold leading-tight text-ink">{item.name}</span>
                      <span className="block text-[0.7812rem] text-ink-3">{price(item.pricePaise)} on the app</span>
                    </span>
                  </button>
                </li>
              );
            })}
            {shown.length === 0 && <li className="col-span-full py-6 text-center text-sm text-ink-3">No dish matches “{query.trim()}”.</li>}
          </ul>

          <label htmlFor="special-note" className="mt-5 block text-[0.8438rem] font-bold text-ink-2">
            Note for customers <span className="font-normal text-ink-3">(optional, 80 letters)</span>
          </label>
          <input id="special-note" value={note} maxLength={80} onChange={(e) => setNote(e.target.value)} placeholder="Fresh paneer came in this morning" className="mt-1.5 h-12 w-full rounded-[14px] bg-surface px-4 text-[0.9375rem] text-ink outline-none ring-1 ring-inset ring-line-strong placeholder:text-ink-3 focus:ring-2 focus:ring-accent" />

          <p className="mt-5 text-[0.8438rem] font-bold text-ink-2">Show it until</p>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Show it until">
            {UNTIL.map(([k, l]) => (
              <button key={k} type="button" aria-pressed={until === k} onClick={() => setUntil(k)} className={cx('pressable h-11 rounded-full px-5 text-[0.9062rem] font-bold ring-1 ring-inset', until === k ? 'bg-ink text-white ring-ink' : 'bg-surface text-ink ring-line-strong')}>
                {l}
              </button>
            ))}
          </div>

          <div className="mt-5 flex gap-3">
            <button type="button" disabled={!picked || busy} onClick={() => void save()} className="pressable h-[52px] flex-1 rounded-[14px] bg-accent text-[1rem] font-bold text-ink disabled:opacity-50">
              {busy ? 'Saving…' : 'Save special'}
            </button>
            <button type="button" disabled={busy || !special} onClick={() => void off()} className="pressable h-[52px] rounded-[14px] bg-surface px-5 text-[0.9375rem] font-bold text-ink ring-1 ring-inset ring-line-strong disabled:opacity-40">
              Switch off
            </button>
          </div>
          <p className="mt-3 text-[0.7812rem] leading-relaxed text-ink-3">Customers see it within a minute. One special at a time; it switches off on its own at the time you pick.</p>
        </section>

        <aside aria-label="What customers see">
          <p className="mb-2 text-[0.75rem] font-bold uppercase tracking-wider text-ink-3">What customers see</p>
          {choice ? (
            <div className="overflow-hidden rounded-[22px] bg-[rgb(var(--plum))] text-[rgb(var(--plum-ink))]">
              {choice.imageUrl ? <img src={choice.imageUrl} alt="" className="h-[190px] w-full object-cover" /> : <div className="h-[110px] bg-white/10" />}
              <div className="p-5">
                <p className="text-[0.75rem] font-extrabold uppercase tracking-wider text-[#FFB27A]">Today's special · {vendor.name}</p>
                <h3 className="mt-1 font-display text-[1.625rem] font-extrabold leading-tight">{choice.name}</h3>
                {note.trim() && <p className="mt-1.5 text-[0.9062rem] opacity-85">{note.trim()}</p>}
                <div className="mt-4 flex items-center justify-between">
                  <b className="font-display text-[1.5rem]">{price(choice.pricePaise)}</b>
                  <span className="rounded-[12px] bg-accent px-5 py-2.5 text-[0.875rem] font-extrabold text-ink">ADD</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-[22px] border-[1.5px] border-dashed border-line-strong bg-surface-2/60 px-5 py-12 text-center text-sm text-ink-3">Pick a dish to see the card diners will get.</div>
          )}
          <p className="mt-3 rounded-[16px] bg-surface p-4 text-[0.8125rem] leading-relaxed text-ink-2 ring-1 ring-inset ring-line/70">
            <b className="text-ink">Who can change this:</b> the shop owner, here in Shop admin. Kitchen staff and the company console can't.
          </p>
        </aside>
      </div>
    </div>
  );
}
