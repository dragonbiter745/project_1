import { IndianRupee } from 'lucide-react';
import { SHOP_BY_ID } from '../../data/shops';
import { WIDE, spotlight, useMediaQuery, useScrollProgress } from '../../lib/hooks';
import { RevealWords } from './ScrollFx';

const TICKETS = [
  { token: 'DC-042', shop: 'dosa-corner', items: ['1 × Masala Dosa', '1 × Filter Coffee'] },
  { token: 'WM-019', shop: 'wok-momos', items: ['1 × Chicken Momos'] },
  { token: 'JS-063', shop: 'juice-shakes', items: ['2 × Mango Shake'] },
];

function priceOf(shopId: string, lines: string[]) {
  const menu = SHOP_BY_ID[shopId]!.menu;
  return lines.reduce((n, l) => {
    const [qty, name] = l.split(' × ');
    return n + (menu.find((m) => m.name === name)?.pricePaise ?? 0) * Number(qty);
  }, 0);
}

export function Split() {
  const ref = useScrollProgress<HTMLElement>(useMediaQuery(WIDE) ? 'pin' : 'through');
  const total = TICKETS.reduce((n, t) => n + priceOf(t.shop, t.items), 0);
  return (
    <section ref={ref} aria-label="One payment, split per kitchen" className="relative bg-bg lg:h-[200vh]">
      <div className="relative overflow-hidden lg:sticky lg:top-0 lg:h-[100lvh]">
        <div className="pointer-events-none absolute right-[-10%] top-[10%] h-[560px] w-[560px] rounded-full bg-[radial-gradient(circle,rgb(185_92_60/0.12),transparent_65%)]" />
        <div className="relative lg:flex lg:h-[100svh] lg:items-center">
        <div className="relative mx-auto w-full max-w-[1240px] px-5 py-16 md:px-10 md:py-24 lg:pb-0 lg:pt-14">
          <div className="grid gap-4 md:grid-cols-[1.15fr_1fr] md:items-end">
            <RevealWords text="One payment in. A clean ticket for every kitchen out." accent={['ticket']} className="text-[2.125rem] font-semibold leading-[1.04] tracking-[-0.03em] text-ink md:text-6xl" />
            <p className="max-w-[44ch] text-base leading-relaxed text-ink-2 md:text-lg">
              The court takes a single UPI payment and splits it to the paisa. Each shop sees only its own ticket, its own items and its own takings.
            </p>
          </div>

          <div className="mt-8 grid items-center gap-4 md:mt-12 lg:grid-cols-[320px_1fr] lg:gap-10">
            <div className="glass-strong spot relative z-10 rounded-[28px] p-5 md:p-6" onPointerMove={spotlight}>
              <p className="flex items-center gap-2 text-sm font-semibold text-ink-3">
                <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-accent-ink text-white">
                  <IndianRupee className="h-4 w-4" />
                </span>
                One UPI payment
              </p>
              <p className="mt-3 text-3xl font-semibold tracking-tight text-ink md:text-4xl">Paid once</p>
              <div className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-surface-2">
                {TICKETS.map((t) => (
                  <span
                    key={t.token}
                    className="scroll-p split-k h-full origin-left rounded-full"
                    style={{ width: `${(priceOf(t.shop, t.items) / total) * 100}%`, background: SHOP_BY_ID[t.shop]!.color, transform: 'scaleX(var(--k))' }}
                  />
                ))}
              </div>
              <p className="mt-2 text-xs text-ink-3">One payment, three kitchens in this example</p>
            </div>

            <ul className="grid grid-cols-3 gap-2.5 md:gap-4">
              {TICKETS.map((t, i) => {
                const shop = SHOP_BY_ID[t.shop]!;
                return (
                  <li
                    key={t.token}
                    className="scroll-p split-k rounded-[20px] bg-white p-3.5 shadow-card ring-1 ring-inset ring-line/60 md:rounded-[24px] md:p-5"
                    style={{
                      willChange: 'transform, opacity',
                      opacity: 'calc(0.15 + var(--k) * 0.85)',
                      transform: `translate(calc((1 - var(--k)) * ${-120 - i * 110}px), calc((1 - var(--k)) * ${40 - i * 30}px)) rotate(calc((1 - var(--k)) * ${-12 + i * 9}deg)) scale(calc(0.75 + var(--k) * 0.25))`,
                    }}
                  >
                    <span className="block h-1.5 w-10 rounded-full" style={{ background: shop.color }} />
                    <p className="mt-3 truncate text-[0.75rem] font-semibold text-ink-3 md:text-xs">{shop.name}</p>
                    <p className="mt-1 font-mono text-lg font-semibold tracking-tight text-ink md:text-3xl">{t.token}</p>
                    <ul className="mt-2 hidden space-y-1 text-sm text-ink-2 md:block">
                      {t.items.map((l) => (
                        <li key={l}>{l}</li>
                      ))}
                    </ul>
                    <p className="mt-3 border-t border-line/70 pt-2 text-xs font-semibold text-ink-3">Only this kitchen's share</p>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
        </div>
      </div>
    </section>
  );
}
