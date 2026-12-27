import { AlertTriangle, MessageSquareWarning, PauseCircle, Radio } from 'lucide-react';
import { cx } from '@foodcourt/ui';
import { SHOPS, SHOP_BY_ID } from '../../data/shops';
import { spotlight, useScrollProgress } from '../../lib/hooks';
import { RevealWords } from './ScrollFx';

const FEATURES = [
  { icon: Radio, title: 'Every order, as it happens', body: 'One live list across all shops, filterable by kitchen and status, with a cancel when something goes wrong.' },
    { icon: AlertTriangle, title: 'Spot stuck orders', body: 'Orders a kitchen has not accepted yet stand out on the live list, so you can step in early.' },
  { icon: PauseCircle, title: 'Pause a shop, or the court', body: 'Take one kitchen offline for a while, or switch the whole court to maintenance with a single toggle.' },
  { icon: MessageSquareWarning, title: 'Answer every complaint', body: 'What diners report lands on one page with a number, and your reply shows on their order.' },
];

const ORDERS = [
  { token: 'DC-042', shop: 'dosa-corner', items: '1 × Masala Dosa', status: 'Cooking' },
  { token: 'WM-019', shop: 'wok-momos', items: '1 × Chicken Momos', status: 'New' },
  { token: 'JS-063', shop: 'juice-shakes', items: '2 × Mango Shake', status: 'Ready' },
  { token: 'BH-118', shop: 'biryani-house', items: '2 × Chicken Biryani', status: 'Cooking' },
  { token: 'CC-107', shop: 'chai-chaat', items: '2 × Masala Chai', status: 'Ready' },
];
const STATUS_TONE: Record<string, string> = { New: 'bg-accent-tint text-accent-ink', Cooking: 'bg-prep-tint text-prep', Ready: 'bg-ready-tint text-ready' };
const PAUSED = 'burger-barn';
const HOURS = [
  ['9', 30],
  ['10', 45],
  ['11', 70],
  ['12', 95],
  ['1', 80],
  ['2', 55],
  ['3', 40],
  ['4', 60],
  ['5', 85],
  ['6', 50],
] as const;

/** The operations console with example orders, labelled as such: no totals or takings until real ones exist. */
function ConsoleSketch() {
  return (
    <div role="img" aria-label="Example of the operations console: live orders, kitchens and the day's busy hours" className="grid gap-3 md:grid-cols-[1.4fr_1fr]">
      <div className="rounded-[20px] bg-white p-4 ring-1 ring-inset ring-line/60">
        <div className="flex items-center justify-between gap-2">
          <p className="text-base font-semibold tracking-tight text-ink">Live orders</p>
          <span className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-semibold text-ink-3">Example</span>
        </div>
        <ul className="mt-3 space-y-2">
          {ORDERS.map((o) => {
            const shop = SHOP_BY_ID[o.shop]!;
            return (
              <li key={o.token} className="flex items-center gap-3 rounded-[12px] bg-bg px-3 py-2.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] font-mono text-xs font-semibold text-white" style={{ background: shop.color }}>
                  {shop.code}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-mono text-sm font-semibold text-ink">{o.token}</span>
                  <span className="block truncate text-xs text-ink-3">{o.items}</span>
                </span>
                <span className={cx('shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold', STATUS_TONE[o.status])}>{o.status}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="grid gap-3">
        <div className="rounded-[20px] bg-white p-4 ring-1 ring-inset ring-line/60">
          <p className="text-base font-semibold tracking-tight text-ink">Kitchens</p>
          <ul className="mt-2 grid grid-cols-2 gap-x-4">
            {SHOPS.map((s) => (
              <li key={s.id} className="flex items-center gap-2 py-1.5 text-xs font-medium text-ink-2">
                <span className={cx('h-2 w-2 shrink-0 rounded-full', s.id === PAUSED ? 'bg-prep' : 'bg-ready')} />
                <span className="truncate">{s.name}</span>
                {s.id === PAUSED && <span className="ml-auto text-[0.75rem] font-semibold text-prep">Paused</span>}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-[20px] bg-white p-4 ring-1 ring-inset ring-line/60">
          <p className="text-base font-semibold tracking-tight text-ink">Busy hours</p>
          <div className="mt-4 flex gap-1.5">
            {HOURS.map(([hour, h]) => (
              <span key={hour} className="flex-1 text-center">
                <span className="flex h-20 items-end">
                  <span className={cx('w-full rounded-t-[4px]', h > 75 ? 'bg-accent' : 'bg-accent/40')} style={{ height: `${h}%` }} />
                </span>
                <span className="mt-1.5 block text-[0.75rem] tabular-nums text-ink-3">{hour}</span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function Managers() {
  const ref = useScrollProgress<HTMLElement>('through');
  return (
    <section ref={ref} id="managers" className="field-violet relative scroll-mt-20 overflow-hidden py-16 md:py-24">
      <div className="mx-auto max-w-[1240px] px-5 md:px-10">
        <div className="grid gap-4 md:grid-cols-[1.1fr_1fr] md:items-end">
          <div>
            <p className="text-sm font-semibold text-accent-ink">For the court</p>
            <RevealWords text="Every shop, every order, one screen." accent={['one']} className="mt-2 text-[2.125rem] font-semibold leading-[1.04] tracking-[-0.03em] text-ink md:text-6xl" />
          </div>
          <p className="max-w-[46ch] text-base leading-relaxed text-ink-2 md:text-lg">
            The operations console gives the court manager the whole hall in one place: orders, complaints, kitchens and the switches that affect them all.
          </p>
        </div>

        {/* Lands flat as it scrolls into view. */}
        <div
          className="scroll-p mt-10 origin-top will-change-transform rounded-[32px] bg-white/75 p-4 shadow-[0_40px_80px_-40px_rgba(52,58,54,0.35)] ring-1 ring-inset ring-white md:p-6"
          style={{ transform: 'perspective(1600px) rotateX(calc((1 - min(1, var(--p) * 2.6)) * 24deg)) scale(calc(0.9 + min(1, var(--p) * 2.6) * 0.1))' }}
        >
          <ConsoleSketch />
        </div>

        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <li key={f.title} className="glass spot lift rounded-[22px] p-5" style={{ ['--spot' as string]: '124 58 237' }} onPointerMove={spotlight}>
              <span className="grid h-10 w-10 place-items-center rounded-[13px] bg-accent-tint text-accent-ink">
                <f.icon className="h-5 w-5" strokeWidth={2} />
              </span>
              <h3 className="mt-4 text-base font-semibold leading-snug tracking-tight text-ink">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{f.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
