import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { getShopReport } from '@foodcourt/firebase-client/finance';
import { pauseOrders, resumeOrders } from '@foodcourt/firebase-client/ops';
import { listOpenIssues, type ShopIssue } from '@foodcourt/firebase-client/shop-admin';
import { formatPaise, getIstDateKey, isSpecialLive, nextOpening, pauseText, thumbUrlOf, todayStats, type ShopReport, type SubOrder } from '@foodcourt/shared';
import { Monogram, PauseSheet, Skeleton, cx, run } from '@foodcourt/ui';
import { useLocal } from '../lib/store';

const PLUM = 'bg-[rgb(var(--plum))] text-[rgb(var(--plum-ink))]';

/**
 * The first screen, laid out like the design canvas (O1 on a desktop, P1 on a phone): is the shop
 * taking orders, how is today going, what is in the kitchen, and what needs the owner. Everything
 * except the money totals comes from tickets the app already listens to, so it costs no extra reads.
 */
export function Home({ vendorId, onOpenMoney, onOpenMenu, onOpenSpecial }: { vendorId: string; onOpenMoney: () => void; onOpenMenu: () => void; onOpenSpecial: () => void }) {
  const vendor = useLocal((s) => s.vendors.find((v) => v.id === vendorId) ?? null);
  const menu = useLocal((s) => s.menus[vendorId] ?? null);
  const soldOutIds = useLocal((s) => Object.entries(s.availability[vendorId]?.unavailable ?? {}).filter(([, v]) => v).map(([k]) => k), (a, b) => a.join() === b.join());
  const tickets = useLocal((s) => s.subOrders);
  const today = useToday(vendorId);
  const [issues, setIssues] = useState<ShopIssue[]>([]);
  const [toggling, setToggling] = useState(false);
  const [pausing, setPausing] = useState(false);
  useEffect(() => {
    let on = true;
    listOpenIssues(vendorId).then((r) => on && setIssues(r)).catch(() => undefined);
    return () => {
      on = false;
    };
  }, [vendorId]);

  const live = useMemo(() => Object.values(tickets).filter((t) => t.vendorId === vendorId), [tickets, vendorId]);
  const kitchen = useMemo(
    () => ({
      waiting: live.filter((t) => t.status === 'NEW').length,
      cooking: live.filter((t) => t.status === 'ACCEPTED' || t.status === 'PREPARING').length,
      ready: live.filter((t) => t.status === 'READY').length,
    }),
    [live]
  );
  const dishes = useMemo(() => menu?.categories.flatMap((c) => c.items) ?? [], [menu]);
  const stats = useMemo(() => dayStats(live, dishes), [live, dishes]);
  // Only what the drawer and the UPI app should show tonight: the day so far, from tickets already on screen.
  const till = useMemo(() => todayStats(live, Date.now()), [live]);
  const soldOutNames = useMemo(() => {
    const names = new Map(dishes.map((i) => [i.id, i.name]));
    return soldOutIds.map((id) => names.get(id)).filter((n): n is string => Boolean(n));
  }, [soldOutIds, dishes]);

  const open = vendor?.acceptingOrders ?? false;
  const resume = async () => {
    setToggling(true);
    await run(resumeOrders(vendorId));
    setToggling(false);
  };
  const until = vendor?.pausedUntil ? ` until ${new Date(vendor.pausedUntil).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}` : '';
  // Paused by whom and why, so the owner never has to call the shop to find out.
  const pausedText = vendor ? `${pauseText(vendor)}${until}` : '';
  const opens = vendor && open ? nextOpening(vendor.hours) : null;
  const special = vendor?.special && isSpecialLive(vendor.special) ? vendor.special : null;
  const specialItem = special ? dishes.find((d) => d.id === special.itemId) : undefined;
  const pauseBtn = (
    <button type="button" onClick={() => (open ? setPausing(true) : void resume())} disabled={!vendor || toggling || vendor.managerHold} className="pressable min-h-11 shrink-0 whitespace-nowrap rounded-[12px] bg-surface px-4 text-[0.9062rem] font-bold text-ink ring-1 ring-inset ring-ink disabled:opacity-50">
      {open ? 'Pause online orders' : 'Resume online orders'}
    </button>
  );
  const dateLong = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' }).format(new Date());
  const dateShort = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }).format(new Date());
  const hello = greeting();
  const hoursText = vendor ? `${vendor.hours.open} – ${vendor.hours.close}` : '';

  const orders = today ? today.orders + today.counterOrders : 0;
  const soldPaise = today ? today.salesPaise + today.counterSalesPaise : 0;
  // Whole rupees, like the canvas: the average is a guide, not a bill.
  const average = orders > 0 ? Math.round(soldPaise / orders / 100) * 100 : 0;
  const change = today ? pctChange(today.salesPaise, today.previous.salesPaise) : null;
  const hours = useMemo(() => hourBars(today, vendor?.hours.open, vendor?.hours.close), [today, vendor]);
  const soldText = today ? formatPaise(soldPaise) : '—';

  return (
    <div className="space-y-4 md:space-y-5">
      <PauseSheet
        shopName={vendor?.name ?? 'your shop'}
        open={pausing}
        onClose={() => setPausing(false)}
        onPause={(end, reason) => {
          void run(pauseOrders(vendorId, end, 'owner', reason));
          setPausing(false);
        }}
      />
      <header className="hidden items-end justify-between gap-4 md:flex">
        <div>
          <p className="text-[0.8125rem] font-medium text-ink-3">{dateLong}</p>
          <h1 className="font-display text-[2.125rem] font-bold leading-[1.1] tracking-tight text-ink">
            {hello}, {vendor?.name ?? 'there'}
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <span className={cx('inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-[0.875rem] font-bold', open ? 'bg-ready-tint text-ready' : 'bg-prep-tint text-prep')} role="status">
            <span className={cx('h-2 w-2 rounded-full', open ? 'bg-ready' : 'bg-prep')} aria-hidden />
            {vendor ? (opens ? `Closed now · opens ${opens}` : open ? `Taking orders · ${hoursText}` : pausedText) : 'Loading shop…'}
          </span>
          {pauseBtn}
        </div>
      </header>

      <header className="flex items-center gap-3 md:hidden">
        {vendor ? <Monogram code={vendor.code} tone="solid" /> : <Skeleton className="h-11 w-11 rounded-full" />}
        <div className="min-w-0">
          <h1 className="font-display text-[1.75rem] font-bold leading-none tracking-tight text-ink">{hello}</h1>
          <p className="mt-1 truncate text-[0.8125rem] text-ink-3">
            {vendor?.name} · {dateShort}
          </p>
        </div>
      </header>
      <section className={cx('flex items-center gap-3 rounded-[20px] p-4 md:hidden', open ? 'bg-ready-tint' : 'bg-prep-tint')} aria-live="polite">
        <span className={cx('h-2.5 w-2.5 shrink-0 rounded-full', open ? 'bg-ready' : 'bg-prep')} aria-hidden />
        <div>
          <p className={cx('text-[1.0625rem] font-bold leading-tight', open ? 'text-ready' : 'text-prep')}>{vendor ? (opens ? 'Closed now' : open ? 'Taking orders' : 'Online orders paused') : 'Loading shop…'}</p>
          <p className="text-[0.8125rem] text-ink-2">{vendor ? (opens ? `Opens ${opens}` : open ? `Open ${hoursText}` : pausedText) : ' '}</p>
        </div>
        <span className="ml-auto">{pauseBtn}</span>
      </section>

      <section aria-label="Today" className="hidden grid-cols-4 gap-4 md:grid">
        <div className={cx('rounded-[20px] p-5', PLUM)}>
          <p className="text-[0.8125rem] opacity-75">Sold today</p>
          <p className="mt-2 font-display text-[2.125rem] font-bold leading-none tabular-nums">{soldText}</p>
          <Change change={change} className="mt-2" />
        </div>
        <Tile label="Orders" value={today ? orders.toLocaleString('en-IN') : '—'} note={today ? `${today.orders} app · ${today.counterOrders} counter` : ' '} />
        <Tile label="Average order" value={today ? formatPaise(average) : '—'} note={stats.dishesPerOrder ? `${stats.dishesPerOrder} dishes per order` : ' '} />
        <Tile label="Ready time" value={stats.readyTime ?? '—'} note="accept to ready, median" />
      </section>
      <section aria-label="Today" className={cx('rounded-[24px] p-5 md:hidden', PLUM)}>
        <p className="text-[0.8125rem] opacity-75">Sold today</p>
        <p className="mt-1 font-display text-[2.5rem] font-bold leading-none tabular-nums">{soldText}</p>
        <Change change={change} className="mt-1.5" />
        <div className="mt-4 grid grid-cols-3 gap-2">
          <Mini label="Orders" value={today ? orders.toLocaleString('en-IN') : '—'} />
          <Mini label="Avg order" value={today ? formatPaise(average) : '—'} />
          <Mini label="Ready in" value={stats.readyTime ?? '—'} />
        </div>
      </section>

      <section aria-label="How customers paid today" className="rounded-[20px] bg-surface p-4 shadow-card ring-1 ring-inset ring-line/70 md:p-5">
        <h2 className="text-[1.0625rem] font-bold text-ink">How customers paid today</h2>
        <dl className="mt-3 grid gap-x-5 gap-y-3 sm:grid-cols-3">
          <Paid label="Cash in the drawer" orders={till.cash.orders} paise={till.cash.paise} />
          <Paid label="UPI at your counter" orders={till.upi.orders} paise={till.upi.paise} />
          <Paid label="Online on Qrave" orders={till.online.orders} paise={till.online.paise} />
        </dl>
        {till.givenBack.orders > 0 && (
          <p className="mt-3 text-[0.8125rem] text-ink-3">
            Not counted: {formatPaise(till.givenBack.paise)} from {till.givenBack.orders} cancelled counter {till.givenBack.orders === 1 ? 'order' : 'orders'}, handed back.
          </p>
        )}
      </section>

      <div className="grid gap-4 md:grid-cols-[1fr_minmax(280px,360px)] md:gap-5">
        <div className="contents md:block md:space-y-5">
          <Card title="Orders by hour" aside={hours.peak} className="hidden md:block">
            {today ? <Bars bars={hours.bars} /> : <Skeleton className="h-52 w-full rounded-card" />}
          </Card>
          <div className="order-last md:order-none">
            <Card title="Best sellers today">
              {stats.best.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-3">Sales will show here once orders come in.</p>
              ) : (
                <ol>
                  {stats.best.map((b, i) => (
                    <li key={b.id} className="flex items-center gap-3 border-b border-line/70 py-2.5 last:border-b-0">
                      <span className="w-4 text-[0.9375rem] font-bold text-accent-ink">{i + 1}</span>
                      <Thumb name={b.name} url={b.imageUrl} />
                      <span className="min-w-0 flex-1 truncate text-[0.9375rem] font-semibold text-ink">{b.name}</span>
                      <span className="text-[0.9375rem] font-bold tabular-nums text-ink">
                        {b.qty}
                        <span className="hidden md:inline"> sold</span>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </div>
        </div>

        <div className="space-y-4 md:space-y-5">
          <Card title="In the kitchen now" sub="Orders are handled in the kitchen app">
            <div className="grid grid-cols-3 gap-2.5">
              <Count label="New" n={kitchen.waiting} cls="bg-accent-tint text-accent-ink" />
              <Count label="Cooking" n={kitchen.cooking} cls="bg-surface-2 text-ink" />
              <Count label="Ready" n={kitchen.ready} cls="bg-ready-tint text-ready" />
            </div>
          </Card>

          {special && specialItem ? (
            <section aria-label="Today's special" className="overflow-hidden rounded-[20px] ring-2 ring-ink">
              <div className="flex items-center justify-between bg-accent px-4 py-2.5 text-[0.875rem] font-extrabold text-ink">
                <span>★ Today's special</span>
                <span className="text-[0.7812rem]">Live on the app</span>
              </div>
              <div className="flex items-center gap-3 bg-surface p-3.5">
                <Thumb name={specialItem.name} url={specialItem.imageUrl ? (thumbUrlOf(specialItem.imageUrl) ?? specialItem.imageUrl) : null} big />
                <div className="min-w-0 flex-1">
                  <p className="text-[0.9688rem] font-extrabold leading-tight text-ink">{specialItem.name}</p>
                  <p className="text-[0.7812rem] text-ink-3">{special.until ? `Until ${new Date(special.until).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}` : 'Until you switch it off'}</p>
                </div>
                <button type="button" onClick={onOpenSpecial} className="pressable h-10 shrink-0 rounded-[12px] border-[1.5px] border-[#C2410C] bg-accent-tint px-4 text-[0.875rem] font-bold text-accent-ink">
                  Change
                </button>
              </div>
            </section>
          ) : (
            <button type="button" onClick={onOpenSpecial} className="pressable flex w-full items-center justify-between gap-3 rounded-[20px] border-[1.5px] border-dashed border-line-strong bg-surface-2/60 px-5 py-4 text-left">
              <span>
                <span className="block text-[0.9375rem] font-extrabold text-ink">★ Today's special</span>
                <span className="block text-[0.8125rem] text-ink-3">Feature one dish at the top of the customer home page</span>
              </span>
              <span className="shrink-0 text-[0.875rem] font-bold text-accent-ink">Set one ›</span>
            </button>
          )}

          <Card title="Needs your attention">
            <ul className="space-y-2.5">
              {issues.slice(0, 2).map((i) => (
                <Alert
                  key={i.id}
                  tone="bg-prep-tint"
                  mark="text-prep"
                  lead="!"
                  title="Customer reported a problem"
                  text={`${tokenOf(i, tickets)} · ${REASON[i.reason] ?? 'Other'}${i.text ? ` · “${i.text.slice(0, 50)}”` : ''}`}
                />
              ))}
              {soldOutNames.length > 0 && (
                <Alert
                  tone="bg-danger-tint"
                  mark="text-danger"
                  lead={String(soldOutNames.length)}
                  title="Dishes sold out"
                  text={soldOutNames.slice(0, 3).join(', ') + (soldOutNames.length > 3 ? ` +${soldOutNames.length - 3}` : '')}
                  onClick={onOpenMenu}
                />
              )}
              <Alert
                tone="bg-surface-2"
                mark="text-ink"
                lead="₹"
                title={today ? `${formatPaise(today.balanceDuePaise)} to receive` : 'Money to receive'}
                text="Still owed by the court. See Money."
                onClick={onOpenMoney}
              />
              {soldOutNames.length === 0 && issues.length === 0 && <li className="px-1 pt-1 text-[0.8125rem] text-ink-3">Every dish is in stock and nothing is waiting on you.</li>}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}

function greeting(): string {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }).format(new Date()));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

const pctChange = (now: number, before: number): number | null => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

function Change({ change, className }: { change: number | null; className?: string }) {
  if (change === null) return <p className={cx('text-[0.75rem] opacity-60', className)}>Nothing sold yesterday to compare</p>;
  const up = change >= 0;
  return (
    <p className={cx('text-[0.7812rem] font-bold', up ? 'text-[#7CF0B0]' : 'text-[#FFB4A8]', className)}>
      {up ? '▲' : '▼'} {Math.abs(change)}% vs yesterday
    </p>
  );
}

interface DayStats {
  dishesPerOrder: string | null;
  readyTime: string | null;
  best: Array<{ id: string; name: string; qty: number; imageUrl: string | null }>;
}

const FAILED = new Set(['REJECTED', 'CANCELLED', 'TIMED_OUT']);

function dayStats(tickets: SubOrder[], items: Array<{ id: string; imageUrl?: string | null }>): DayStats {
  const good = tickets.filter((t) => !FAILED.has(t.status));
  const dishCount = good.reduce((n, t) => n + t.items.reduce((m, i) => m + i.qty, 0), 0);
  const waits = good.flatMap((t) => (t.ts.ready && t.ts.accepted ? [t.ts.ready - t.ts.accepted] : [])).sort((a, b) => a - b);
  const mid = waits.length ? waits[Math.floor(waits.length / 2)]! : null;
  const sold = new Map<string, { id: string; name: string; qty: number }>();
  for (const t of good) for (const i of t.items) sold.set(i.id, { id: i.id, name: i.name, qty: (sold.get(i.id)?.qty ?? 0) + i.qty });
  const photo = new Map(items.map((i) => [i.id, thumbUrlOf(i.imageUrl) ?? i.imageUrl ?? null]));
  return {
    dishesPerOrder: good.length ? (dishCount / good.length).toFixed(1) : null,
    readyTime: mid === null ? null : `${Math.floor(mid / 60_000)}m ${String(Math.round((mid % 60_000) / 1000)).padStart(2, '0')}s`,
    best: [...sold.values()].sort((a, b) => b.qty - a.qty).slice(0, 5).map((b) => ({ ...b, imageUrl: photo.get(b.id) ?? null })),
  };
}

interface Bar {
  label: string;
  n: number;
  peak: boolean;
}

/** One bar per hour of the shop's day (at least eight, widened to take in any hour that has orders). */
function hourBars(report: ShopReport | null, open?: string, close?: string): { bars: Bar[]; peak: string } {
  const byHour = new Map<number, number>();
  for (const p of report?.series ?? []) {
    const h = Number(p.key.split('T')[1]);
    if (Number.isFinite(h) && p.orders > 0) byHour.set(h, p.orders);
  }
  const hasOrders = byHour.size > 0;
  const lo = hasOrders ? Math.min(...byHour.keys()) : Math.max(Number(open?.slice(0, 2) ?? 8), 8);
  const hi = hasOrders ? Math.max(...byHour.keys()) : Math.min(Number(close?.slice(0, 2) ?? 20), 20);
  const end = Math.min(23, Math.max(hi, lo + 7));
  const start = Math.max(0, Math.min(lo, end - 7));
  const sorted = [...byHour.values()].sort((a, b) => b - a);
  const cut = sorted[1] ?? sorted[0] ?? 1;
  const bars = Array.from({ length: end - start + 1 }, (_, i) => {
    const h = start + i;
    const n = byHour.get(h) ?? 0;
    return { label: String(h % 12 || 12), n, peak: n > 0 && n >= cut };
  });
  const top = [...byHour.entries()].sort((a, b) => b[1] - a[1])[0];
  const clock = (h: number) => `${h % 12 || 12} ${h % 24 >= 12 ? 'PM' : 'AM'}`;
  return { bars, peak: top ? `Busiest ${clock(top[0])}–${clock(top[0] + 1)}` : '' };
}

function Bars({ bars }: { bars: Bar[] }) {
  const max = Math.max(1, ...bars.map((b) => b.n));
  return (
    <div className="flex h-[210px] items-end gap-2.5" role="img" aria-label={`Orders by hour: ${bars.map((b) => `${b.label}: ${b.n}`).join(', ')}`}>
      {bars.map((b, i) => (
        <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
          <div className={cx('w-full rounded-[8px]', b.peak ? 'bg-accent' : 'bg-[#FFC9A3]')} style={{ height: `${(b.n / max) * 88}%`, minHeight: 4 }} title={`${b.n} orders`} />
          <span className="text-[0.75rem] font-medium text-ink-3">{b.label}</span>
        </div>
      ))}
    </div>
  );
}

function Card({ title, aside, sub, className, children }: { title: string; aside?: string; sub?: string; className?: string; children: ReactNode }) {
  return (
    <section className={cx('rounded-[20px] bg-surface p-5 shadow-card ring-1 ring-inset ring-line/70 md:p-6', className)}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-[1.0625rem] font-bold tracking-tight text-ink">{title}</h2>
        {aside && <span className="text-[0.75rem] text-ink-3">{aside}</span>}
      </div>
      {sub && <p className="-mt-2 mb-3 text-[0.8125rem] text-ink-3 md:hidden">{sub}</p>}
      {children}
    </section>
  );
}

function Paid({ label, orders, paise }: { label: string; orders: number; paise: number }) {
  return (
    <div className="flex items-baseline justify-between gap-3 sm:block">
      <dt className="text-[0.875rem] text-ink-2">
        {label} <span className="block text-[0.8125rem] text-ink-3">{orders} {orders === 1 ? 'order' : 'orders'}</span>
      </dt>
      <dd className="font-display text-[1.375rem] font-bold tabular-nums text-ink sm:mt-1">{formatPaise(paise)}</dd>
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-[20px] bg-surface p-5 ring-1 ring-inset ring-line/70">
      <p className="text-[0.8125rem] text-ink-3">{label}</p>
      <p className="mt-2 font-display text-[2.125rem] font-bold leading-none tabular-nums text-ink">{value}</p>
      <p className="mt-2 text-[0.75rem] text-ink-3">{note}</p>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[12px] bg-white/10 px-3 py-2.5">
      <p className="text-[0.75rem] opacity-75">{label}</p>
      <p className="mt-0.5 text-[1.0625rem] font-bold tabular-nums">{value}</p>
    </div>
  );
}

function Count({ label, n, cls }: { label: string; n: number; cls: string }) {
  return (
    <div className={cx('rounded-[14px] py-3 text-center', cls)}>
      <p className="font-display text-[1.75rem] font-bold leading-none tabular-nums">{n}</p>
      <p className="mt-1 text-[0.8125rem] font-semibold">{label}</p>
    </div>
  );
}

function Alert({ tone, mark, lead, title, text, onClick }: { tone: string; mark: string; lead: string; title: string; text: string; onClick?: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className={cx('pressable flex w-full items-center gap-3 rounded-[14px] px-3.5 py-3 text-left', tone)}>
        <span className={cx('w-5 text-center text-[1.25rem] font-bold', mark)}>{lead}</span>
        <span className="min-w-0">
          <span className="block text-[0.875rem] font-bold text-ink">{title}</span>
          <span className="block text-[0.8125rem] text-ink-2">{text}</span>
        </span>
      </button>
    </li>
  );
}

function Thumb({ name, url, big }: { name: string; url: string | null; big?: boolean }) {
  const size = big ? 'h-14 w-14' : 'h-10 w-10';
  return url ? (
    <img src={url} alt="" width={big ? 56 : 40} height={big ? 56 : 40} loading="lazy" className={cx(size, 'shrink-0 rounded-[10px] object-cover')} />
  ) : (
    <span aria-hidden className={cx(size, 'grid shrink-0 place-items-center rounded-[10px] bg-accent-tint text-[0.9375rem] font-bold text-accent-ink')}>
      {name.slice(0, 1)}
    </span>
  );
}

const REASON: Record<string, string> = { missing_item: 'Item missing', wrong_item: 'Wrong item', quality: 'Quality', wait: 'Long wait', payment: 'Payment', other: 'Other' };
const tokenOf = (i: ShopIssue, tickets: Record<string, SubOrder>) => tickets[i.subOrderId ?? '']?.token ?? `Order #${i.orderId.slice(-4).toUpperCase()}`;

const REPORT_REFRESH_MS = 5 * 60_000;

function useToday(vendorId: string): ShopReport | null {
  const [report, setReport] = useState<ShopReport | null>(null);
  useEffect(() => {
    let live = true;
    let last = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      last = Date.now();
      const day = getIstDateKey();
      getShopReport(day, day, vendorId).then((r) => live && setReport(r)).catch(() => undefined);
    };
    // Every call runs several database queries, so: once on open, every five minutes while the page is in
    // front, and again on return only if it has been a while. Never from a tab nobody is looking at.
    const schedule = () => {
      timer = setTimeout(() => {
        if (document.visibilityState === 'visible') load();
        schedule();
      }, REPORT_REFRESH_MS);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - last > 60_000) load();
    };
    load();
    schedule();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      live = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [vendorId]);
  return report;
}
