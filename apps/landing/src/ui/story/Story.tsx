import { useState } from 'react';
import { BellRing, LayoutGrid, QrCode, ReceiptText, ShoppingBag } from 'lucide-react';
import { cx } from '@foodcourt/ui';
import { useScrollProgress } from '../../lib/hooks';
import { Phone } from './Phone';

const STEPS = [
  {
    icon: QrCode,
    kicker: 'Open',
    title: 'Open the menu on your phone.',
    body: 'Scan a Qrave poster or type the address. The menu opens in your browser, from class, the library or the hall.',
    tint: 'rgb(248 236 230)',
    chips: ['Order from anywhere', 'No app to install', 'Opens in the browser'],
  },
  {
    icon: LayoutGrid,
    kicker: 'Browse',
    title: 'Every kitchen in one menu.',
    body: 'Dosa, biryani, momos and a mango shake side by side, with live prices, prep times and what just sold out.',
    tint: 'rgb(241 238 232)',
    chips: ['Every shop', 'Live prices', 'Sold-out shown'],
  },
  {
    icon: ShoppingBag,
    kicker: 'Pay once',
    title: 'One cart. One UPI payment.',
    body: 'Mix dishes from as many shops as you like. You pay once, and each kitchen’s share is worked out separately.',
    tint: 'rgb(236 240 229)',
    chips: ['Many shops', 'One payment', 'GST included'],
  },
  {
    icon: ReceiptText,
    kicker: 'Track',
    title: 'A token for every shop, live.',
    body: 'Each kitchen gets its ticket within seconds. Watch every token move from accepted to cooking to ready.',
    tint: 'rgb(248 236 230)',
    chips: ['Accepted', 'Cooking', 'Ready'],
  },
  {
    icon: BellRing,
    kicker: 'Collect',
    title: 'Skip the queue. Collect it hot.',
    body: 'The screen tells you the moment your food is ready. Show your token at the shop’s counter and take it.',
    tint: 'rgb(241 238 232)',
    chips: ['Told when ready', 'Collect at the counter', 'No queueing'],
  },
];

const TINTS = [...new Set(STEPS.map((s) => s.tint))];
const LAST = STEPS.length - 1;

type StepPos = 'before' | 'on' | 'after';
const stepPos = (i: number, active: number): StepPos => (i === active ? 'on' : i < active ? 'before' : 'after');

/**
 * A pinned walk through one order. Scroll decides which step is on; the change itself is a CSS
 * transition, so it plays smoothly (and reverses mid-way) however fast the finger flicks.
 */
export function Story() {
  const [active, setActive] = useState(0);
  const ref = useScrollProgress<HTMLElement>('pin', (p) => setActive(Math.min(LAST, Math.floor(p * STEPS.length))));
  const step = STEPS[active]!;

  const goTo = (i: number) => {
    const el = ref.current;
    const pane = el?.firstElementChild as HTMLElement | null;
    if (!el || !pane) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    // Aim for the middle of the step's stretch, so a small nudge does not leave it again.
    window.scrollTo({ top: top + ((i + 0.5) / STEPS.length) * (el.offsetHeight - pane.offsetHeight) });
  };

  return (
    <section ref={ref} id="story" aria-labelledby="story-title" className="relative scroll-mt-0" style={{ height: `${STEPS.length * 80 + 40}vh` }}>
      {/* The pane is as tall as the screen gets once a phone hides its address bar; the content is laid out
          in the height that is always visible, so nothing resizes or jumps while the bar slides away. */}
      <div className="sticky top-0 h-[100lvh] overflow-hidden" style={{ backgroundColor: TINTS[0] }}>
        {/* Tints cross-fade as layers: fading opacity is free, animating a full-screen colour repaints every frame. */}
        {TINTS.map((tint) => (
          <div key={tint} aria-hidden className="absolute inset-0 transition-opacity duration-700" style={{ backgroundColor: tint, opacity: tint === step.tint ? 1 : 0 }} />
        ))}
        <div className="dot-grid pointer-events-none absolute inset-0 opacity-50" />
        <div className="soft-white pointer-events-none absolute -left-40 top-1/4 h-[520px] w-[520px] rounded-full bg-white/50 blur-3xl" />

        <div className="story-layout relative mx-auto w-full max-w-[1240px] px-5 md:px-10">
          <div className="flex min-w-0 flex-col">
            <h2 id="story-title" className="text-sm font-semibold text-accent-ink">
              How it works
            </h2>

            {/* The moving copy shows one step at a time; here all of them are in order, as plain text. */}
            <ol className="sr-only">
              {STEPS.map((s) => (
                <li key={s.kicker}>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </li>
              ))}
            </ol>

            <div role="group" aria-label="Jump to a step" className="story-steps">
              {STEPS.map((s, i) => (
                <div key={s.kicker} className="flex-1">
                  <button type="button" onClick={() => goTo(i)} aria-label={`Step ${i + 1}: ${s.kicker}`} aria-current={i === active ? 'step' : undefined} className="flex min-h-11 w-full flex-col justify-center text-left">
                    <span className={cx('hidden items-center gap-2 text-xs font-semibold transition-colors sm:flex', i <= active ? 'text-ink' : 'text-ink-3')}>
                      <s.icon className="h-3.5 w-3.5" strokeWidth={2.25} />
                      {s.kicker}
                    </span>
                    <span className="block h-1 overflow-hidden rounded-full bg-ink/10 sm:mt-2">
                      <span
                        className="scroll-p block h-full origin-left rounded-full bg-accent-ink"
                        style={{ transform: `scaleX(clamp(0, calc(var(--p) * ${STEPS.length} - ${i}), 1))` }}
                      />
                    </span>
                  </button>
                </div>
              ))}
            </div>

            {/* Every step sits in the same grid cell: the tallest sets the height and nothing below ever moves. */}
            <div aria-hidden className="story-copy grid">
              {STEPS.map((s, i) => (
                <div key={s.kicker} className="story-text" data-pos={stepPos(i, active)}>
                  <p className="font-mono text-sm font-semibold text-ink-3">
                    0{i + 1} / 0{STEPS.length} · {s.kicker}
                  </p>
                  <p className="story-title mt-2 max-w-[14ch] font-semibold tracking-[-0.035em] text-ink">{s.title}</p>
                  <p className="story-body mt-3 max-w-[44ch] text-ink-2 md:mt-4">{s.body}</p>
                </div>
              ))}
            </div>
          </div>

          <div aria-hidden className="story-stage">
            <div className="story-device">
              <div className="story-tilt scroll-p">
                <Phone step={active} />
              </div>
              {step.chips.map((c, i) => (
                <span
                  key={i}
                  className="scroll-p story-chip absolute"
                  style={{
                    left: i === 1 ? 'auto' : '-34%',
                    right: i === 1 ? '-30%' : 'auto',
                    top: `${18 + i * 26}%`,
                    translate: `0 calc((var(--p) - 0.5) * ${(i + 1) * -60}px)`,
                  }}
                >
                  <span key={`${active}-${c}`} className="glass-strong enter-up block whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold text-ink" style={{ ['--i' as string]: i }}>
                    {c}
                  </span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
