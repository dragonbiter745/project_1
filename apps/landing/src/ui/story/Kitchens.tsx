import { useEffect, useRef } from 'react';
import { BellRing, Clock3, PackageX, PauseCircle, Smartphone, Undo2 } from 'lucide-react';
import { WIDE, spotlight, useMediaQuery, useScrollProgress } from '../../lib/hooks';
import { RevealWords } from './ScrollFx';

const FEATURES = [
  { icon: BellRing, title: 'Rings until accepted', body: 'A new ticket chimes every few seconds until someone taps Accept. No order sits unseen.', tone: '#9E4B2F' },
  { icon: Clock3, title: 'Colour that escalates', body: 'Tickets warm up at 2, 5 and 10 minutes, so the oldest order is always the loudest.', tone: '#343A36' },
  { icon: PackageX, title: 'Sold out in one tap', body: 'Out of mutton? Toggle it and every diner’s menu updates before the next order.', tone: '#69745B' },
  { icon: PauseCircle, title: 'Pause when slammed', body: 'Stop online orders for a while. The till keeps working, and online orders resume on their own.', tone: '#9E4B2F' },
  { icon: Undo2, title: 'Mistakes undo', body: 'Marked ready by accident? There is a 30 second undo, and collection waits 10 seconds.', tone: '#343A36' },
  { icon: Smartphone, title: 'Any tablet, any phone', body: 'A three-column board on the counter tablet, a one-handed swipe board on a cook’s phone.', tone: '#69745B' },
];

const TICKETS = [
  { token: 'DC-042', line: 'Asha · 1 × Masala Dosa', age: '1m', col: 0, tone: 'bg-surface-2 text-ink-2' },
  { token: 'BH-118', line: 'Imran · 2 × Chicken Biryani', age: '6m', col: 1, tone: 'bg-prep text-white' },
  { token: 'WM-021', line: 'Neha · 1 × Veg Momos', age: '3m', col: 1, tone: 'bg-prep-tint text-prep' },
  { token: 'PS-027', line: 'Joel · 3 × Margherita', age: '9m', col: 2, tone: 'bg-ready-tint text-ready' },
];

/** The swipe bar starts part-filled: the first card is already in view. */
const SWIPE_START = 0.15;

/** Wide screens pin the section and slide the row with the scroll; on a phone the row is simply swiped. */
export function Kitchens() {
  const wide = useMediaQuery(WIDE);
  const bar = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const travel = useRef(0);
  const progress = useRef(0);
  const slide = () => track.current?.style.setProperty('transform', `translate3d(${-progress.current * travel.current}px, 0, 0)`);
  const ref = useScrollProgress<HTMLElement>(wide ? 'pin' : 'through', (p) => {
    progress.current = p;
    if (wide) slide();
  });

  // Widths change on rotate or resize only, so they are not read while scrolling.
  useEffect(() => {
    const t = track.current;
    const v = viewport.current;
    if (!t || !v) return;
    if (!wide) {
      t.style.removeProperty('transform');
      return;
    }
    const measure = () => {
      travel.current = Math.max(0, t.offsetWidth - v.clientWidth);
      slide();
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(t);
    ro.observe(v);
    return () => ro.disconnect();
  }, [wide]);

  const swiped = () => {
    const v = viewport.current;
    if (!v || wide) return;
    bar.current?.style.setProperty('--p', String(SWIPE_START + (1 - SWIPE_START) * (v.scrollLeft / Math.max(1, v.scrollWidth - v.clientWidth))));
  };

  return (
    <section ref={ref} id="kitchens" aria-label="For kitchens" className="field-mint relative lg:h-[280vh]">
      <div className="relative overflow-hidden lg:sticky lg:top-0 lg:h-[100lvh]">
        <div className="flex flex-col justify-center py-16 md:py-24 lg:h-[100svh] lg:py-0">
        <div className="mx-auto w-full max-w-[1240px] px-5 md:px-10 lg:pt-14">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-accent-ink">For kitchens</p>
              <RevealWords text="A display cooks can read from across the line." accent={['across']} className="mt-2 max-w-[18ch] text-[2.125rem] font-semibold leading-[1.04] tracking-[-0.03em] text-ink md:text-6xl" />
            </div>
            <p aria-hidden className="hidden font-mono text-sm font-semibold text-ink-3 lg:block">Keep scrolling →</p>
          </div>
        </div>

        <div
          ref={viewport}
          // Swiped by finger on a phone; the arrow keys need it to take focus.
          tabIndex={wide ? undefined : 0}
          role="group"
          aria-label="What the kitchen display does"
          onScroll={swiped}
          className="no-scrollbar mt-2 w-full snap-x snap-mandatory scroll-px-5 overflow-x-auto overscroll-x-contain py-6 md:scroll-px-10 lg:mt-12 lg:snap-none lg:overflow-visible lg:py-0"
        >
          <div ref={track} className="flex w-max gap-4 px-5 lg:will-change-transform md:gap-5 md:px-[max(2.5rem,calc((100vw_-_1240px)/2_+_2.5rem))]">
            {/* Live board mock */}
            <article role="img" aria-label="Example of the kitchen board: new, cooking and ready orders side by side" className="w-[min(86vw,640px)] snap-start shrink-0 rounded-[30px] bg-white/80 p-4 shadow-card ring-1 ring-inset ring-white md:p-5">
              <div className="grid grid-cols-3 gap-2.5">
                {[
                  ['New', 'bg-accent-tint text-accent-ink'],
                  ['Cooking', 'bg-prep-tint text-prep'],
                  ['Ready', 'bg-ready-tint text-ready'],
                ].map(([t, tone]) => (
                  <p key={t} className={`rounded-[12px] px-3 py-2 text-xs font-semibold md:text-sm ${tone}`}>
                    {t}
                  </p>
                ))}
              </div>
              <div className="mt-2.5 grid min-h-[220px] grid-cols-3 gap-2.5">
                {[0, 1, 2].map((col) => (
                  <div key={col} className="space-y-2 rounded-[14px] bg-surface-2/60 p-1.5">
                    {TICKETS.filter((t) => t.col === col).map((t, i) => (
                      <div key={t.token} className="ticket-in rounded-[12px] bg-white p-2.5 shadow-card ring-1 ring-inset ring-line/70" style={{ animationDelay: `${i * 120}ms` }}>
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="whitespace-nowrap font-mono text-xs font-semibold text-ink md:text-base">{t.token}</span>
                          <span className={`rounded-full px-1 py-0.5 font-mono text-[0.75rem] md:px-1.5 font-semibold ${t.tone}`}>{t.age}</span>
                        </div>
                        <p className="mt-1 truncate text-[0.75rem] text-ink-3 md:text-xs">{t.line}</p>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </article>

            {FEATURES.map((f) => {
              const rgb = f.tone.match(/\w\w/g)!.map((h) => parseInt(h, 16)).join(' ');
              return (
                <article
                  key={f.title}
                  className="glass spot lift flex w-[min(74vw,320px)] snap-start shrink-0 flex-col rounded-[28px] p-6"
                  style={{ ['--spot' as string]: rgb }}
                  onPointerMove={spotlight}
                >
                  <span className="grid h-12 w-12 place-items-center rounded-[15px] text-white shadow-card" style={{ background: f.tone }}>
                    <f.icon className="h-6 w-6" strokeWidth={2} />
                  </span>
                  <h3 className="mt-auto pt-16 text-2xl font-semibold leading-tight tracking-tight text-ink">{f.title}</h3>
                  <p className="mt-2 text-[0.9375rem] leading-relaxed text-ink-2">{f.body}</p>
                </article>
              );
            })}
          </div>
        </div>

        <div className="mx-auto mt-2 w-full lg:mt-8 max-w-[1240px] px-5 md:px-10">
          <div className="h-1 overflow-hidden rounded-full bg-ink/10">
            <div ref={bar} className={`${wide ? 'scroll-p ' : ''}h-full origin-left rounded-full bg-accent`} style={{ transform: 'scaleX(var(--p))', ...(wide ? {} : { ['--p' as string]: SWIPE_START }) }} />
          </div>
        </div>
        </div>
      </div>
    </section>
  );
}
