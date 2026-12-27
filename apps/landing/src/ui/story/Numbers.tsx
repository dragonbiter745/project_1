import { Smartphone, Wallet, Zap, ShieldCheck } from 'lucide-react';
import { spotlight, useReveal, useScrollProgress } from '../../lib/hooks';
import { RevealWords } from './ScrollFx';

const POINTS = [
  { icon: Smartphone, title: 'Nothing to install', body: 'It opens in the phone’s browser from a link or a QR. No app to download.' },
  { icon: Wallet, title: 'One payment for everything', body: 'Diners pay once; each kitchen’s share is worked out separately.' },
  { icon: Zap, title: 'Made for the rush hour', body: 'Light pages, and tickets that keep ringing until a kitchen accepts them.' },
  { icon: ShieldCheck, title: 'Prices checked on the server', body: 'Menus, availability and totals are recalculated server-side, never trusted from the phone.' },
];

export function Numbers() {
  const ref = useReveal<HTMLUListElement>();
  const band = useScrollProgress<HTMLElement>('through');
  return (
    <section ref={band} aria-label="Why it works" className="relative overflow-hidden bg-bg pb-16 pt-6 md:pb-24 md:pt-10">
      {/* A band of its own above the heading, drifting with the scroll; never behind text. */}
      <div aria-hidden className="pointer-events-none overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]">
        <p className="scroll-p text-outline will-change-transform whitespace-nowrap text-[12vw] font-bold leading-[1.1] tracking-[-0.04em] md:text-[9vw]" style={{ transform: 'translateX(calc(var(--p) * -30%))' }}>
          Order · Pay once · Collect · Eat · Order · Pay once · Collect · Eat
        </p>
      </div>
      <div className="relative mx-auto mt-6 max-w-[1240px] px-5 md:mt-10 md:px-10">
        <RevealWords text="Built for the lunch rush, not the quiet afternoon." accent={['rush,']} className="max-w-[18ch] text-[2.125rem] font-semibold leading-[1.04] tracking-[-0.03em] text-ink md:text-6xl" />
        <ul ref={ref} className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {POINTS.map((p, i) => (
            <li key={p.title} className="reveal glass spot lift rounded-[24px] p-6" style={{ ['--i' as string]: i }} onPointerMove={spotlight}>
              <span className="grid h-11 w-11 place-items-center rounded-[14px] bg-accent-tint text-accent-ink">
                <p.icon className="h-5 w-5" strokeWidth={2} />
              </span>
              <h3 className="mt-5 text-lg font-semibold tracking-tight text-ink">{p.title}</h3>
              <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-ink-2">{p.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
