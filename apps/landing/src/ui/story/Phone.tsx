import type { CSSProperties } from 'react';
import { Bell, Check, QrCode } from 'lucide-react';
import { VegDot, cx } from '@foodcourt/ui';
import { SHOPS, SHOP_BY_ID } from '../../data/shops';

const SCREENS = [ScanScreen, BrowseScreen, CartScreen, TokenScreen, ReadyScreen];

/** A phone running the diner app, one screen per story step; screens push in and out like the app's own. */
export function Phone({ step }: { step: number }) {
  return (
    <div className="relative mx-auto h-full w-[300px] shrink-0">
      <div className="soft-glow absolute -inset-10 -z-10 rounded-[80px] bg-gradient-to-br from-accent/25 via-ready/15 to-surface-2 opacity-70 blur-3xl" />
      <div className="h-full rounded-[52px] bg-ink p-[11px] shadow-[0_40px_80px_-30px_rgba(52,58,54,0.45)]">
        <div className="relative h-full overflow-hidden rounded-[42px] bg-bg">
          <div className="absolute left-1/2 top-2.5 z-20 h-7 w-28 -translate-x-1/2 rounded-full bg-black" />
          {SCREENS.map((Screen, i) => (
            <div key={i} className="story-screen absolute inset-0 bg-bg" data-pos={i === step ? 'on' : i < step ? 'before' : 'after'}>
              <div className="story-screen-fit">
                <Screen />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Position in a screen's staggered entrance. */
const at = (i: number): CSSProperties => ({ ['--i' as string]: i });

function StatusBar() {
  return (
    <div className="flex h-12 shrink-0 items-end justify-between px-7 pb-1 text-[11px] font-semibold text-ink">
      <span>12:48</span>
      <span>5G</span>
    </div>
  );
}

function ScanScreen() {
  return (
    <div className="field-saffron flex h-full flex-col">
      <StatusBar />
      <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
        <div className="story-pop relative grid h-48 w-48 place-items-center rounded-[34px] bg-white shadow-card">
          <QrCode className="h-28 w-28 text-ink" strokeWidth={1.2} />
          {(['left-3 top-3 border-l-4 border-t-4', 'right-3 top-3 border-r-4 border-t-4', 'bottom-3 left-3 border-b-4 border-l-4', 'bottom-3 right-3 border-b-4 border-r-4'] as const).map((c) => (
            <span key={c} className={cx('absolute h-8 w-8 rounded-[6px] border-accent', c)} />
          ))}
          <span className="story-scan absolute inset-x-5 top-1/2 h-0.5 rounded-full bg-accent" />
        </div>
        <p style={at(1)} className="story-pop mt-6 text-xl font-semibold tracking-tight text-ink">REVA Food Court</p>
        <p style={at(2)} className="story-pop mt-1 text-sm text-ink-3">Opening every menu in the court…</p>
      </div>
    </div>
  );
}

function BrowseScreen() {
  const shop = SHOPS[0]!;
  return (
    <div className="flex h-full flex-col">
      <StatusBar />
      <div className="px-5">
        <p className="text-xs font-semibold text-ink-3">Pickup · REVA Food Court</p>
        <p className="mt-1 text-[22px] font-semibold tracking-tight text-ink">What are you craving?</p>
      </div>
      <div className="no-scrollbar mt-3 flex shrink-0 gap-2 overflow-hidden px-5">
        {SHOPS.slice(0, 5).map((s, i) => (
          <span key={s.id} className={cx('flex h-8 shrink-0 items-center gap-1.5 rounded-full pl-1 pr-3 text-xs font-semibold', i === 0 ? 'bg-ink text-white' : 'bg-white text-ink-2 shadow-thumb')}>
            <span className="grid h-6 w-6 place-items-center rounded-full font-mono text-[9px] text-white" style={{ background: s.color }}>
              {s.code}
            </span>
            {s.name.split(' ')[0]}
          </span>
        ))}
      </div>
      <ul className="mt-4 space-y-2 px-4">
        {shop.menu.slice(0, 5).map((m, i) => (
          <li key={m.id} style={at(i)} className="story-pop flex items-center gap-3 rounded-[18px] bg-white px-3.5 py-3 shadow-thumb">
            <VegDot veg={m.veg} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink">{m.name}</p>
              <p className="text-xs text-ink-3">
                Ready in about {m.prepMin} min
              </p>
            </div>
            <span className={cx('rounded-full px-3 py-1.5 text-xs font-semibold', i === 0 ? 'bg-accent-ink text-white' : 'bg-accent-tint text-accent-ink')}>{i === 0 ? '1' : 'Add'}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const CART = [
  { shop: 'dosa-corner', item: 'dc-masala', qty: 1 },
  { shop: 'wok-momos', item: 'wm-chkmomo', qty: 1 },
  { shop: 'chai-chaat', item: 'cc-chai', qty: 2 },
];

function CartScreen() {
  return (
    <div className="flex h-full flex-col">
      <StatusBar />
      <p className="px-5 text-[22px] font-semibold tracking-tight text-ink">Your cart</p>
      <p className="px-5 text-xs text-ink-3">Several shops · one token each · one payment</p>
      <ul className="mt-3 space-y-2 px-4">
        {CART.map((l, i) => {
          const s = SHOP_BY_ID[l.shop]!;
          const m = s.menu.find((x) => x.id === l.item)!;
          return (
            <li key={l.item} style={at(i)} className="story-pop rounded-[18px] bg-white p-3 shadow-thumb">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-3">
                <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
                {s.name}
              </p>
              <p className="mt-1 flex justify-between text-sm font-semibold text-ink">
                <span>
                  {l.qty} × {m.name}
                </span>
              </p>
            </li>
          );
        })}
      </ul>
      <div className="mt-auto space-y-3 p-4">
        <p className="text-center text-xs text-ink-3">Taxes shown before you pay</p>
        <div style={at(4)} className="story-pop flex h-12 items-center justify-center rounded-full bg-accent-ink text-sm font-semibold text-white">Pay once with UPI</div>
      </div>
    </div>
  );
}

function TokenScreen() {
  const rows = [
    { token: 'DC-042', shop: 'dosa-corner', label: 'Cooking', at: 3 },
    { token: 'WM-019', shop: 'wok-momos', label: 'Accepted', at: 2 },
    { token: 'CC-107', shop: 'chai-chaat', label: 'Ready', at: 4 },
  ];
  return (
    <div className="flex h-full flex-col">
      <StatusBar />
      <p className="px-5 text-[22px] font-semibold tracking-tight text-ink">Paid. A token per shop.</p>
      <p className="px-5 text-xs text-ink-3">Every kitchen got its ticket the same second.</p>
      <ul className="mt-4 space-y-2.5 px-4">
        {rows.map((r, n) => {
          const s = SHOP_BY_ID[r.shop]!;
          return (
            <li key={r.token} style={at(n)} className="story-pop rounded-[20px] bg-white p-3.5 shadow-thumb">
              <div className="flex items-center justify-between">
                <span className="font-mono text-lg font-semibold text-ink">{r.token}</span>
                <span className={cx('rounded-full px-2 py-0.5 text-[11px] font-semibold', r.label === 'Ready' ? 'bg-ready-tint text-ready' : 'bg-accent-tint text-accent-ink')}>{r.label}</span>
              </div>
              <p className="text-[11px] text-ink-3">{s.name}</p>
              <div className="mt-2.5 flex gap-1">
                {[0, 1, 2, 3, 4].map((i) => (
                  <span key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                    {i < r.at && <span style={at(n + i * 2)} className={cx('story-fill block h-full rounded-full', r.label === 'Ready' ? 'bg-ready' : 'bg-accent')} />}
                  </span>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ReadyScreen() {
  return (
    <div className="field-mint relative flex h-full flex-col">
      <StatusBar />
      <div className="story-pop mx-3 mt-2 flex items-center gap-3 rounded-[20px] bg-white/90 p-3 shadow-card">
        <span className="grid h-10 w-10 place-items-center rounded-[12px] bg-ready text-white">
          <Bell className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">DC-042 is ready</p>
          <p className="text-xs text-ink-3">Collect it at the Dosa Corner counter</p>
        </div>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
        <span style={at(2)} className="story-pop grid h-24 w-24 place-items-center rounded-full bg-ready text-white shadow-[0_20px_40px_-12px_rgba(21,128,61,0.55)]">
          <Check className="h-12 w-12" strokeWidth={2.5} />
        </span>
        <p style={at(3)} className="story-pop mt-6 text-2xl font-semibold tracking-tight text-ink">Ready to collect</p>
        <p style={at(4)} className="story-pop mt-1 text-sm text-ink-2">Show your token at the counter. You never stood in a line.</p>
      </div>
    </div>
  );
}
