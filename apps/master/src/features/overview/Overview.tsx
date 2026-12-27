import { useMemo } from 'react';
import { countsAsOrder, formatPaise, pauseText, type SubOrder } from '@foodcourt/shared';
import { cx, useNow } from '@foodcourt/ui';
import { isListed } from '../../lib/level';
import { jsonEqual, useLocal } from '../../lib/store';

const go = (page: string) => {
  window.location.hash = `/${page}`;
};
const OPEN = new Set(['NEW', 'ACCEPTED', 'PREPARING', 'READY']);
const mins = (ms: number) => Math.max(0, Math.floor(ms / 60_000));

type Tone = 'money' | 'kitchen' | 'system';
interface Need {
  key: string;
  tone: Tone;
  title: string;
  detail: string;
  action: string;
  to: string;
}
const TAG: Record<Tone, { label: string; box: string; chip: string }> = {
  money: { label: 'Money', box: 'bg-[#FFF2F0] ring-[#F7CFC9]', chip: 'bg-[#FDE2E2] text-[#8A1C16]' },
  kitchen: { label: 'Kitchen', box: 'bg-[#FFF8E5] ring-[#F6E3A6]', chip: 'bg-[#FFEFC2] text-[#7A4E00]' },
  system: { label: 'Settings', box: 'bg-[#EEF3FF] ring-[#D3DEFA]', chip: 'bg-[#DCE6FF] text-[#2B3FA6]' },
};

/** The first page of the company console, like the canvas (1): what needs a person now, today's numbers, and every shop. */
export function Overview() {
  const now = useNow(30_000);
  const vendors = useLocal((s) => s.vendors.filter(isListed), jsonEqual);
  const tickets = useLocal((s) => Object.values(s.subOrders) as SubOrder[], (a, b) => a.length === b.length && a.every((t, i) => t.id === b[i]?.id && t.status === b[i]?.status));
  const flags = useLocal((s) => s.config.flags, jsonEqual);
  const fee = useLocal((s) => s.config.platformFeePaise || 0);

  const stats = useMemo(() => {
    const good = tickets.filter(countsAsOrder);
    const online = good.filter((t) => t.paymentMode !== 'COUNTER');
    const waits = good.flatMap((t) => (t.ts.ready && t.ts.accepted ? [t.ts.ready - t.ts.accepted] : []));
    return {
      orders: good.length,
      active: tickets.filter((t) => OPEN.has(t.status)).length,
      dishes: online.reduce((n, t) => n + t.items.reduce((m, i) => m + i.qty, 0), 0),
      avgMin: waits.length ? waits.reduce((a, b) => a + b, 0) / waits.length / 60_000 : null,
    };
  }, [tickets]);

  const needs = useMemo<Need[]>(() => {
    const out: Need[] = [];
    for (const t of tickets) {
      if (t.status === 'NEW' && now - t.ts.placed > 3 * 60_000) {
        out.push({ key: `new-${t.id}`, tone: 'kitchen', title: `${t.token} at ${t.vendorName ?? 'a shop'} is waiting to be accepted`, detail: `Placed ${mins(now - t.ts.placed)} min ago. Call the shop: an order nobody accepts is refunded by itself.`, action: 'See order', to: 'live' });
      } else if ((t.status === 'ACCEPTED' || t.status === 'PREPARING') && now - (t.ts.accepted ?? t.ts.placed) > 12 * 60_000) {
        out.push({ key: `slow-${t.id}`, tone: 'kitchen', title: `${t.token} at ${t.vendorName ?? 'a shop'} cooking for ${mins(now - (t.ts.accepted ?? t.ts.placed))} min`, detail: 'Longer than usual. A nudge to the kitchen may help.', action: 'See order', to: 'live' });
      }
    }
    for (const v of vendors) {
      if (v.status === 'active' && !v.acceptingOrders) out.push({ key: `paused-${v.id}`, tone: 'kitchen', title: `${v.name} is not taking orders`, detail: `${pauseText(v) ?? 'Paused'}. ${v.pausedUntil ? `Opens again at ${new Date(v.pausedUntil).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}.` : 'It stays closed until someone reopens it.'}`, action: 'Shops', to: 'shops' });
    }
    if (flags.maintenance) out.push({ key: 'maintenance', tone: 'system', title: 'Maintenance mode is on', detail: 'No shop can take new orders until it is switched off in Settings.', action: 'Settings', to: 'settings' });
    if (!flags.paymentsEnabled) out.push({ key: 'payments-off', tone: 'money', title: 'Online payments are off', detail: 'Diners are told to order at the shop counter.', action: 'Settings', to: 'settings' });
    return out.slice(0, 6);
  }, [tickets, vendors, flags, now]);

  const kpis: Array<{ label: string; value: string; note: string; hot?: boolean }> = [
    { label: 'Orders today', value: String(stats.orders), note: `${stats.active} on the boards now`, hot: true },
    { label: 'Qrave fee today', value: formatPaise(stats.dishes * fee), note: fee > 0 ? `${stats.dishes} app dishes × ${formatPaise(fee)}` : 'The per-dish fee is off' },
    { label: 'Shops open', value: `${vendors.filter((v) => v.acceptingOrders).length}/${vendors.length}`, note: 'taking orders right now' },
    { label: 'Accept to ready', value: stats.avgMin === null ? '—' : `${Math.floor(stats.avgMin)}m ${String(Math.round((stats.avgMin % 1) * 60)).padStart(2, '0')}s`, note: 'average today' },
  ];

  return (
    <div className="space-y-5">
      <section className="rounded-[24px] bg-surface p-6 shadow-card ring-1 ring-inset ring-line/70" aria-labelledby="needs-you">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <h2 id="needs-you" className="font-display text-[1.625rem] font-extrabold tracking-tight text-ink">Needs you</h2>
          {needs.length > 0 && <span className="rounded-full bg-[#FDE2E2] px-3 py-1 text-[0.7812rem] font-bold text-[#8A1C16]">{needs.length} open</span>}
          <span className="ml-auto text-[0.8125rem] text-ink-3">Problems from every shop show here first.</span>
        </div>
        {needs.length === 0 ? (
          <p className="rounded-[16px] bg-ready-tint px-5 py-6 text-center text-[0.9375rem] font-semibold text-ready">Nothing needs you right now.</p>
        ) : (
          <ul className="space-y-3">
            {needs.map((n) => (
              <li key={n.key} className={cx('flex flex-wrap items-center gap-4 rounded-[18px] px-5 py-4 ring-1 ring-inset', TAG[n.tone].box)}>
                <span className={cx('rounded-full px-3 py-1 text-[0.75rem] font-extrabold', TAG[n.tone].chip)}>{TAG[n.tone].label}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-[1rem] font-extrabold text-ink">{n.title}</p>
                  <p className="text-[0.8438rem] text-ink-2">{n.detail}</p>
                </div>
                <button type="button" onClick={() => go(n.to)} className="pressable h-11 rounded-[12px] bg-ink px-5 text-[0.9062rem] font-bold text-white">
                  {n.action}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Today" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className={cx('rounded-[20px] bg-surface p-5 ring-inset', k.hot ? 'ring-2 ring-accent' : 'ring-1 ring-line/70')}>
            <p className="text-[0.75rem] font-extrabold uppercase tracking-wider text-ink-2">{k.label}</p>
            <p className="mt-2 font-display text-[2.5rem] font-extrabold leading-none tabular-nums text-ink">{k.value}</p>
            <p className="mt-2 text-[0.8125rem] text-ink-3">{k.note}</p>
          </div>
        ))}
      </section>

      <section aria-labelledby="shops-now">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 id="shops-now" className="font-display text-[1.625rem] font-extrabold tracking-tight text-ink">Shops</h2>
          <button type="button" onClick={() => go('shops')} className="min-h-11 text-[0.875rem] font-bold text-accent-ink">Manage shops →</button>
        </div>
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {vendors.map((v) => {
            const mine = tickets.filter((t) => t.vendorId === v.id);
            const active = mine.filter((t) => OPEN.has(t.status)).length;
            const late = mine.filter((t) => (t.status === 'ACCEPTED' || t.status === 'PREPARING') && now - (t.ts.accepted ?? t.ts.placed) > 12 * 60_000).length;
            const open = v.acceptingOrders;
            return (
              <li key={v.id} className={cx('rounded-[20px] bg-surface p-4 ring-inset', open ? 'ring-2 ring-[#9BDBB7]' : 'ring-1 ring-line/70')}>
                <div className="flex items-start gap-3">
                  <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface-2 text-[0.8125rem] font-extrabold text-ink-2">{v.code}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[1.0625rem] font-extrabold text-ink">{v.name}</p>
                    <p className="text-[0.7812rem] text-ink-3">{active} active{late > 0 ? ` · ${late} late` : ''}</p>
                  </div>
                  <span className={cx('rounded-full px-2.5 py-1 text-[0.75rem] font-bold', open ? 'bg-ready-tint text-ready' : 'bg-prep-tint text-prep')}>{open ? 'Live' : 'Paused'}</span>
                </div>
              </li>
            );
          })}
          {vendors.length === 0 && <li className="col-span-full rounded-[18px] bg-surface p-6 text-center text-sm text-ink-3">No shops yet.</li>}
        </ul>
      </section>
    </div>
  );
}
