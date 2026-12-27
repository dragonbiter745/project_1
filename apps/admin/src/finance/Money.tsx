import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Check } from 'lucide-react';
import { downloadCsv, rupees } from '@foodcourt/finance-ui';
import { allShopTickets, getShopReport, listShopPayouts, listShopTickets, type TicketPage } from '@foodcourt/firebase-client/finance';
import { addDays, formatPaise, getIstDateKey, type Payout, type ShopReport, type SubOrder } from '@foodcourt/shared';
import { Skeleton, cx, run } from '@foodcourt/ui';

type Grain = 'day' | 'week' | 'month';
type Metric = 'food' | 'earnings' | 'orders';

const fmt = (p: number) => formatPaise(p, p % 100 !== 0);
const utc = (d: string) => new Date(`${d}T00:00:00Z`);
const longDay = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayMonth = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthYear = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const monthOnly = new Intl.DateTimeFormat('en-IN', { month: 'long', timeZone: 'UTC' });
const placedAt = new Intl.DateTimeFormat('en-IN', { weekday: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });

interface Period {
  from: string;
  to: string;
  prevFrom: string;
  prevTo: string;
  label: string;
  prevLabel: string;
  nextAnchor: string;
  prevAnchor: string;
}

/** The calendar day, week (Mon–Sun) or month that holds `anchor`, cut off at today, and the one before it. */
function periodOf(grain: Grain, anchor: string, today: string): Period {
  if (grain === 'day') {
    const prev = addDays(anchor, -1);
    return { from: anchor, to: anchor, prevFrom: prev, prevTo: prev, label: longDay.format(utc(anchor)), prevLabel: longDay.format(utc(prev)), nextAnchor: addDays(anchor, 1), prevAnchor: prev };
  }
  if (grain === 'week') {
    const from = addDays(anchor, -((utc(anchor).getUTCDay() + 6) % 7));
    const end = addDays(from, 6);
    const to = end > today ? today : end;
    const prevFrom = addDays(from, -7);
    return { from, to, prevFrom, prevTo: addDays(prevFrom, 6), label: `${dayMonth.format(utc(from))} – ${dayMonth.format(utc(end))}`, prevLabel: 'last week', nextAnchor: addDays(from, 7), prevAnchor: prevFrom };
  }
  const from = `${anchor.slice(0, 8)}01`;
  const last = new Date(Date.UTC(Number(anchor.slice(0, 4)), Number(anchor.slice(5, 7)), 0)).getUTCDate();
  const end = `${anchor.slice(0, 8)}${String(last).padStart(2, '0')}`;
  const to = end > today ? today : end;
  const prevEnd = addDays(from, -1);
  const prevFrom = `${prevEnd.slice(0, 8)}01`;
  const days = Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000) + 1;
  const prevTo = addDays(prevFrom, days - 1) > prevEnd ? prevEnd : addDays(prevFrom, days - 1);
  return { from, to, prevFrom, prevTo, label: monthYear.format(utc(from)), prevLabel: monthOnly.format(utc(prevFrom)), nextAnchor: addDays(end, 1), prevAnchor: prevFrom };
}

const totals = (r: ShopReport) => ({
  food: r.salesPaise + r.counterSalesPaise,
  earnings: r.payablePaise + r.counterSalesPaise,
  orders: r.orders + r.counterOrders,
  refunds: r.refundsPaise,
});
const pct = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

const FAILED = new Set(['REJECTED', 'TIMED_OUT', 'CANCELLED']);
const STATUS: Record<string, [string, string]> = {
  NEW: ['New', 'bg-prep-tint text-prep'],
  ACCEPTED: ['Cooking', 'bg-prep-tint text-prep'],
  PREPARING: ['Cooking', 'bg-prep-tint text-prep'],
  READY: ['Ready', 'bg-ready-tint text-ready'],
  COLLECTED: ['Collected', 'bg-ready-tint text-ready'],
  REJECTED: ['Rejected · refunded', 'bg-surface-2 text-ink-3'],
  TIMED_OUT: ['Timed out · refunded', 'bg-surface-2 text-ink-3'],
  CANCELLED: ['Cancelled · refunded', 'bg-surface-2 text-ink-3'],
};
const statusOf = (t: SubOrder): [string, string] => {
  if (t.notCollected) return ['Nobody came for it', 'bg-prep-tint text-prep'];
  if (t.autoClosed) return ['Closed at night, pickup not confirmed', 'bg-surface-2 text-ink-2'];
  // Qrave refunds online payments; at the counter the shop hands the money back itself.
  if (t.paymentMode === 'COUNTER' && FAILED.has(t.status)) return [`Cancelled · given back${t.cancelledBy ? ` by ${t.cancelledBy}` : ''}`, 'bg-danger-tint text-danger'];
  return STATUS[t.status] ?? [t.status, 'bg-surface-2 text-ink-3'];
};
/** How the customer paid, so the till can be checked against it. */
const paidBy = (t: SubOrder) => (t.paymentMode === 'COUNTER' ? (t.paymentMethod === 'upi_direct' ? 'UPI at counter' : 'Cash') : 'Online');

type Point = ShopReport['series'][number];
const food = (s: Pick<Point, 'salesPaise' | 'counterSalesPaise'>) => s.salesPaise + s.counterSalesPaise;
const earned = (s: Pick<Point, 'payablePaise' | 'counterSalesPaise'>) => s.payablePaise + s.counterSalesPaise;
const valueOf = (s: Point, m: Metric) => (m === 'food' ? food(s) : m === 'earnings' ? earned(s) : s.orders);

/** The shop's money, laid out like the design canvas (O3 on a desktop, P3 on a phone). */
export default function Money({ vendorId }: { vendorId: string }) {
  const today = getIstDateKey();
  const [grain, setGrain] = useState<Grain>('month');
  const [anchor, setAnchor] = useState(today);
  const [compare, setCompare] = useState(true);
  const [metric, setMetric] = useState<Metric>('food');
  const [report, setReport] = useState<ShopReport | null>(null);
  const [before, setBefore] = useState<ShopReport | null>(null);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [tickets, setTickets] = useState<SubOrder[] | null>(null);
  const [cursor, setCursor] = useState<TicketPage['cursor']>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [dishes, setDishes] = useState<Array<{ name: string; paise: number; qty: number }> | null>(null);
  const [dishesBusy, setDishesBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [tick, setTick] = useState(0);

  const p = useMemo(() => periodOf(grain, anchor, today), [grain, anchor, today]);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    setDishes(null);
    Promise.all([
      getShopReport(p.from, p.to, vendorId),
      compare ? getShopReport(p.prevFrom, p.prevTo, vendorId) : Promise.resolve(null),
      listShopPayouts(vendorId),
      listShopTickets(vendorId, p.from, p.to),
    ])
      .then(([r, b, pay, t]) => {
        if (!live) return;
        setReport(r);
        setBefore(b);
        setPayouts(pay);
        setTickets(t.rows);
        setCursor(t.cursor);
      })
      .catch((e: Error) => live && setError(e.message))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [vendorId, p.from, p.to, p.prevFrom, p.prevTo, compare, tick]);

  const now = report ? totals(report) : null;
  const was = before ? totals(before) : null;
  const hourly = report?.granularity === 'hour';
  const unit = hourly ? 'hour' : 'day';
  const points = useMemo(() => (report?.series ?? []).map((s, i) => ({ key: s.key, v: valueOf(s, metric), was: before?.series[i] ? valueOf(before.series[i]!, metric) : null })), [report, before, metric]);
  const hourName = (key: string) => `${Number(key.slice(11, 13)) % 12 || 12} ${Number(key.slice(11, 13)) < 12 ? 'am' : 'pm'}`;
  const axis = (key: string) => (hourly ? hourName(key).replace(' ', '') : String(Number(key.slice(8, 10))));
  const title = (key: string) => (hourly ? hourName(key) : dayMonth.format(utc(key.slice(0, 10))));

  const withSales = (report?.series ?? []).filter((s) => food(s) > 0);
  const best = withSales.reduce<Point | null>((b, s) => (!b || food(s) > food(b) ? s : b), null);
  const slow = withSales.reduce<Point | null>((b, s) => (!b || food(s) < food(b) ? s : b), null);
  const buckets = Math.max(1, report?.series.length ?? 1);

  const received = payouts.filter((x) => x.status === 'RECORDED' && x.paidOn >= p.from && x.paidOn <= p.to);
  const receivedTotal = received.reduce((n, x) => n + x.amountPaise, 0);

  const shown = (tickets ?? []).filter((t) => {
    const q = search.trim().toLowerCase();
    return !q || t.token.toLowerCase().includes(q) || t.items.some((i) => i.name.toLowerCase().includes(q));
  });

  const loadMore = async () => {
    if (!cursor) return;
    const next = await listShopTickets(vendorId, p.from, p.to, cursor);
    setTickets((t) => [...(t ?? []), ...next.rows]);
    setCursor(next.cursor);
  };

  const workOutDishes = async () => {
    setDishesBusy(true);
    await run(
      allShopTickets(vendorId, p.from, p.to, 5000).then((list) => {
        const m = new Map<string, { name: string; paise: number; qty: number }>();
        for (const t of list) if (!FAILED.has(t.status)) for (const i of t.items) m.set(i.id, { name: i.name, paise: (m.get(i.id)?.paise ?? 0) + i.pricePaise * i.qty, qty: (m.get(i.id)?.qty ?? 0) + i.qty });
        setDishes([...m.values()].sort((a, b) => b.paise - a.paise).slice(0, 5));
      })
    );
    setDishesBusy(false);
  };

  const exportDays = () => {
    if (!report) return;
    downloadCsv(`${report.code || 'shop'}-${p.from}_to_${p.to}.csv`, [hourly ? 'Hour' : 'Day', 'App orders', 'Food sold app (Rs)', 'Counter sales (Rs)', 'Commission (Rs)', 'Earnings (Rs)'], report.series.map((s) => [title(s.key), s.orders, rupees(s.salesPaise), rupees(s.counterSalesPaise), rupees(s.commissionPaise), rupees(earned(s))]));
  };
  const exportOrders = async () => {
    await run(
      allShopTickets(vendorId, p.from, p.to).then((list) =>
        downloadCsv(`${report?.code || 'shop'}-orders-${p.from}_to_${p.to}.csv`, ['Placed at', 'Token', 'Items', 'Paid', 'Amount (Rs)', 'Commission (Rs)', 'Status'],
          list.map((t) => [placedAt.format(t.ts.placed), t.token, t.items.map((i) => `${i.qty} x ${i.name}`).join('; '), paidBy(t), rupees(t.subtotalPaise), rupees(FAILED.has(t.status) ? 0 : t.commissionPaise ?? 0), statusOf(t)[0]]))
      )
    );
  };

  const go = (g: Grain) => {
    setGrain(g);
    setAnchor(today);
  };
  const GRAINS: Array<[Grain, string]> = [['day', 'Day'], ['week', 'Week'], ['month', 'Month']];
  const METRICS: Array<[Metric, string]> = [['food', 'Food sold'], ['earnings', 'Earnings'], ['orders', 'Orders']];
  const metricName = METRICS.find((m) => m[0] === metric)![1];
  const max = Math.max(1, ...points.flatMap((x) => [x.v, x.was ?? 0]));
  const mFmt = (v: number) => (metric === 'orders' ? `${v} ${v === 1 ? 'order' : 'orders'}` : fmt(v));
  const bucketNo = (s: Point | null) => (s ? (hourly ? hourName(s.key) : String(Number(s.key.slice(8, 10)))) : '—');

  return (
    <div className={cx('space-y-4 md:space-y-5', loading && report && 'opacity-60 transition-opacity')} aria-busy={loading}>
      <header>
        <h1 className="font-display text-[1.75rem] font-bold leading-none tracking-tight text-ink md:text-[2.125rem]">Money</h1>
        <p className="mt-1 text-[0.8125rem] text-ink-3">GST included · updates each time you open it</p>
      </header>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex rounded-full bg-surface p-1 ring-1 ring-inset ring-line-strong" role="group" aria-label="Period">
          {GRAINS.map(([g, l]) => (
            <button key={g} type="button" aria-pressed={grain === g} onClick={() => go(g)} className={cx('pressable h-10 rounded-full px-5 text-[0.9062rem] font-bold', grain === g ? 'bg-ink text-white' : 'text-ink-2')}>
              {l}
            </button>
          ))}
        </div>
        <div className="flex h-12 flex-1 items-center justify-between gap-1 rounded-full bg-surface px-1.5 ring-1 ring-inset ring-line-strong md:min-w-[270px] md:flex-none">
          <button type="button" aria-label="Earlier" onClick={() => setAnchor(p.prevAnchor)} className="pressable grid h-9 w-9 place-items-center rounded-full bg-surface-2">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="px-2 text-center text-[0.9375rem] font-bold text-ink">{p.label}</span>
          <button type="button" aria-label="Later" disabled={p.nextAnchor > today} onClick={() => setAnchor(p.nextAnchor)} className="pressable grid h-9 w-9 place-items-center rounded-full bg-surface-2 disabled:opacity-30">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <button type="button" role="switch" aria-checked={compare} onClick={() => setCompare((c) => !c)} className="pressable flex h-12 items-center gap-2.5 rounded-[14px] bg-surface px-4 text-[0.875rem] font-bold text-ink ring-1 ring-inset ring-ink">
          <span className={cx('grid h-5 w-5 place-items-center rounded-md', compare ? 'bg-ink text-white' : 'ring-1 ring-inset ring-line-strong')}>{compare && <Check className="h-3.5 w-3.5" />}</span>
          Compare with <b>{p.prevLabel}</b>
        </button>
        <button type="button" onClick={exportDays} disabled={!report} className="pressable hidden h-12 items-center rounded-[14px] bg-accent-tint px-5 text-[0.875rem] font-bold text-accent-ink ring-1 ring-inset ring-accent-line disabled:opacity-50 md:inline-flex">
          Download report
        </button>
      </div>

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-[14px] bg-danger-tint px-4 py-3 text-[0.875rem] text-danger">
          {error}
          <button type="button" onClick={() => setTick((t) => t + 1)} className="pressable font-bold underline">
            Try again
          </button>
        </div>
      )}

      {!report || !now ? (
        error ? null : <Skeleton className="h-64 w-full rounded-[20px]" />
      ) : (
        <>
          <section aria-label="Totals" className="grid grid-cols-2 gap-3 md:grid-cols-5 md:gap-4">
            <Kpi dark label="Your earnings" value={fmt(now.earnings)} delta={was ? [now.earnings, was.earnings, fmt(was.earnings)] : null} className="col-span-2 md:col-span-1" />
            <Kpi label="Food sold" value={fmt(now.food)} delta={was ? [now.food, was.food, fmt(was.food)] : null} />
            <Kpi label="Orders" value={now.orders.toLocaleString('en-IN')} delta={was ? [now.orders, was.orders, was.orders.toLocaleString('en-IN')] : null} />
            <Kpi label="Average order" value={now.orders ? fmt(Math.round(now.food / now.orders / 100) * 100) : '—'} delta={was && now.orders && was.orders ? [Math.round(now.food / now.orders), Math.round(was.food / was.orders), fmt(Math.round(was.food / was.orders / 100) * 100)] : null} />
            <Kpi label="Refunds" value={fmt(now.refunds)} delta={was ? [now.refunds, was.refunds, fmt(was.refunds)] : null} goodWhenDown />
          </section>

          <Card className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-[1.125rem] font-bold tracking-tight text-ink">
                  {metricName} by {unit} · {p.label}
                </h2>
                {compare && before && (
                  <p className="mt-1 flex items-center gap-3 text-[0.7812rem] text-ink-3">
                    <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-accent" /> {grain === 'month' ? monthOnly.format(utc(p.from)) : 'This period'}</span>
                    <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-[#E3D8CB]" /> {p.prevLabel}</span>
                  </p>
                )}
              </div>
              <div className="flex rounded-[12px] bg-surface-2 p-1" role="group" aria-label="Chart shows">
                {METRICS.map(([m, l]) => (
                  <button key={m} type="button" aria-pressed={metric === m} onClick={() => setMetric(m)} className={cx('pressable h-9 rounded-[9px] px-3.5 text-[0.8438rem] font-bold', metric === m ? 'bg-ink text-white' : 'text-ink-2')}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-4 flex h-[220px] items-end gap-[3px] border-b border-line md:h-[240px]" role="img" aria-label={`${metricName} by ${unit}: ${points.map((x) => `${title(x.key)} ${mFmt(x.v)}`).join(', ')}`}>
              {points.map((x, i) => (
                <div key={x.key} className="relative flex h-full min-w-0 flex-1 items-end justify-center gap-px" title={`${title(x.key)}: ${mFmt(x.v)}${x.was !== null && compare ? ` (before: ${mFmt(x.was)})` : ''}`}>
                  {compare && x.was !== null && <div className="w-1/2 rounded-t-[3px] bg-[#E3D8CB]" style={{ height: `${(x.was / max) * 100}%` }} />}
                  <div className={cx('rounded-t-[3px]', compare && x.was !== null ? 'w-1/2' : 'w-full', best && x.key === best.key && metric === 'food' ? 'bg-[#C2410C]' : 'bg-accent')} style={{ height: `${(x.v / max) * 100}%`, minHeight: x.v > 0 ? 3 : 0 }} />
                  {(points.length <= 12 || i % 5 === 0 || i === points.length - 1) && <span className="absolute -bottom-6 text-[0.75rem] text-ink-3">{axis(x.key)}</span>}
                </div>
              ))}
            </div>
            <div className="h-6" />
          </Card>

          <div className="grid gap-4 md:grid-cols-3 md:gap-5">
            <Card className="p-5">
              <h2 className="mb-3 text-[1.0625rem] font-bold text-ink">Best and slowest</h2>
              <div className="space-y-2.5">
                <Row tone="bg-ready-tint" k={`Best ${unit}: ${bucketNo(best)}`} v={best ? fmt(food(best)) : '—'} />
                <Row tone="bg-danger-tint" k={`Slowest ${unit}: ${bucketNo(slow)}`} v={slow ? fmt(food(slow)) : '—'} />
                <Row tone="bg-surface-2" k={`Average per ${unit}`} v={fmt(Math.round(now.food / buckets))} />
              </div>
            </Card>
            <Card className="p-5">
              <h2 className="mb-3 text-[1.0625rem] font-bold text-ink">Top dishes by money</h2>
              {dishes ? (
                dishes.length === 0 ? (
                  <p className="text-sm text-ink-3">No sales in this period.</p>
                ) : (
                  <ol className="space-y-3">
                    {dishes.map((d) => (
                      <li key={d.name}>
                        <div className="flex justify-between gap-2 text-[0.875rem]">
                          <b className="min-w-0 truncate text-ink">{d.name}</b>
                          <span className="shrink-0 text-ink-2"><b className="text-ink">{fmt(d.paise)}</b> · {d.qty} sold</span>
                        </div>
                        <div className="mt-1 h-1.5 rounded-full bg-surface-2"><div className="h-full rounded-full bg-accent" style={{ width: `${(d.paise / dishes[0]!.paise) * 100}%` }} /></div>
                      </li>
                    ))}
                  </ol>
                )
              ) : (
                <div>
                  <p className="text-sm text-ink-3">This reads every order of the period once, so it only runs when you ask.</p>
                  <button type="button" onClick={() => void workOutDishes()} disabled={dishesBusy} className="pressable mt-3 h-10 rounded-[12px] bg-accent-tint px-4 text-[0.875rem] font-bold text-accent-ink ring-1 ring-inset ring-accent-line disabled:opacity-60">
                    {dishesBusy ? 'Working it out…' : 'Show top dishes'}
                  </button>
                </div>
              )}
            </Card>
            <Card className="p-5">
              <h2 className="mb-3 text-[1.0625rem] font-bold text-ink">Where the money came from</h2>
              <div className="flex h-3.5 overflow-hidden rounded-full bg-surface-2">
                <div className="bg-accent" style={{ width: `${now.food ? (report.salesPaise / now.food) * 100 : 0}%` }} />
                <div className="bg-[rgb(var(--plum))]" style={{ width: `${now.food ? (report.counterSalesPaise / now.food) * 100 : 0}%` }} />
              </div>
              <div className="mt-2 flex justify-between gap-2 text-[0.8125rem] text-ink">
                <span><b>App</b> {fmt(report.salesPaise)} · {now.food ? Math.round((report.salesPaise / now.food) * 100) : 0}%</span>
                <span><b>Counter</b> {fmt(report.counterSalesPaise)} · {now.food ? Math.round((report.counterSalesPaise / now.food) * 100) : 0}%</span>
              </div>
              <dl className="mt-4 space-y-2 text-[0.875rem] text-ink-2">
                <div className="flex justify-between gap-3"><dt>Refunded to diners</dt><dd className="font-bold text-ink">{fmt(report.refundsPaise)}</dd></div>
                {report.shopRefundsPaise > 0 && <div className="flex justify-between gap-3"><dt>Refunds you paid (off your payout)</dt><dd className="font-bold text-ink">− {fmt(report.shopRefundsPaise)}</dd></div>}
                <div className="flex justify-between gap-3"><dt>Court commission</dt><dd className="font-bold text-ink">{fmt(report.commissionPaise)}</dd></div>
              </dl>
            </Card>
          </div>

          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-3">
              <div>
                <h2 className="text-[1.125rem] font-bold tracking-tight text-ink">{hourly ? 'Hour by hour' : 'Day by day'} · {p.label}</h2>
                <p className="mt-0.5 text-[0.8125rem] text-ink-3">Every {unit} in the period.{compare && before ? ` The last column compares earnings with ${p.prevLabel}.` : ''}</p>
              </div>
              <button type="button" onClick={exportDays} className="pressable h-10 rounded-[12px] bg-accent-tint px-4 text-[0.875rem] font-bold text-accent-ink ring-1 ring-inset ring-accent-line">Download CSV</button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-right text-[0.875rem] tabular-nums">
                <thead>
                  <tr className="bg-surface-2/60 text-[0.75rem] font-bold uppercase tracking-wider text-ink-3">
                    <th className="px-5 py-2.5 text-left">{hourly ? 'Hour' : 'Day'}</th><th className="px-3 py-2.5">App orders</th><th className="px-3 py-2.5">Food sold</th><th className="px-3 py-2.5">Counter</th><th className="px-3 py-2.5">Commission</th><th className="px-3 py-2.5">Earnings</th>{compare && before && <th className="px-5 py-2.5">Vs before</th>}
                  </tr>
                </thead>
                <tbody>
                  {report.series.map((s, i) => {
                    const b = before?.series[i];
                    return (
                      <tr key={s.key} className="border-t border-line/60">
                        <td className="px-5 py-3 text-left font-bold text-ink">{title(s.key)}</td>
                        <td className="px-3 py-3 text-ink-2">{s.orders}</td>
                        <td className="px-3 py-3 font-bold text-ink">{fmt(food(s))}</td>
                        <td className="px-3 py-3 text-ink-2">{fmt(s.counterSalesPaise)}</td>
                        <td className="px-3 py-3 text-ink-3">{fmt(s.commissionPaise)}</td>
                        <td className="px-3 py-3 font-bold text-ink">{fmt(earned(s))}</td>
                        {compare && before && <td className="px-5 py-3"><Pct v={b ? pct(earned(s), earned(b)) : null} /></td>}
                      </tr>
                    );
                  })}
                  <tr className="border-t border-line bg-surface-2/40 font-bold text-ink">
                    <td className="px-5 py-3 text-left">Total</td><td className="px-3 py-3">{report.orders}</td><td className="px-3 py-3">{fmt(now.food)}</td><td className="px-3 py-3">{fmt(report.counterSalesPaise)}</td><td className="px-3 py-3">{fmt(report.commissionPaise)}</td><td className="px-3 py-3">{fmt(now.earnings)}</td>{compare && before && <td className="px-5 py-3"><Pct v={was ? pct(now.earnings, was.earnings) : null} /></td>}
                  </tr>
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid gap-4 md:grid-cols-[1fr_1.1fr] md:gap-5">
            <Card className="p-5">
              <p className="text-[0.875rem] font-bold text-ink-2">Due from the court</p>
              <p className="mt-1 font-display text-[2.5rem] font-bold leading-none tabular-nums text-ink">{fmt(Math.max(0, report.balanceDuePaise))}</p>
              <p className="mt-1.5 text-[0.8125rem] text-ink-3">All time, after every payment you have received.</p>
              <dl className="mt-4 space-y-2.5 text-[0.9062rem] text-ink">
                <Line k={`Paid online (app) · ${report.orders} orders`} v={fmt(report.salesPaise)} />
                <Line k={`Paid at your counter · ${report.counterOrders} orders`} v={fmt(report.counterSalesPaise)} />
                <Line k="Court commission" v={`− ${fmt(report.commissionPaise)}`} accent />
                <Line k="Paid to you this period" v={fmt(report.paidOutPaise)} />
              </dl>
              <p className="mt-4 text-[0.7812rem] leading-relaxed text-ink-3">You already hold counter cash, so the commission on it is taken from what the court pays you.</p>
            </Card>
            <Card className="p-5">
              <h2 className="text-[1.0625rem] font-bold text-ink">Payments received</h2>
              <p className="mb-3 text-[0.8125rem] text-ink-3">Every transfer from the court in this period, with its bank reference.</p>
              {received.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-3">No payments in this period.</p>
              ) : (
                <table className="w-full text-left text-[0.875rem] tabular-nums">
                  <thead><tr className="text-[0.75rem] font-bold uppercase tracking-wider text-ink-3"><th className="py-2">Date</th><th className="py-2">Amount</th><th className="py-2">Reference</th></tr></thead>
                  <tbody>
                    {received.map((x) => (
                      <tr key={x.id} className="border-t border-line/60"><td className="py-3 font-bold text-ink">{longDay.format(utc(x.paidOn))}</td><td className="py-3 font-bold text-ink">{fmt(x.amountPaise)}</td><td className="py-3 text-ink-3">{x.reference}</td></tr>
                    ))}
                    <tr className="border-t border-line font-bold text-ink"><td className="py-3">Total this period</td><td className="py-3" colSpan={2}>{fmt(receivedTotal)}</td></tr>
                  </tbody>
                </table>
              )}
            </Card>
          </div>

          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-3">
              <div>
                <h2 className="text-[1.125rem] font-bold tracking-tight text-ink">Orders in this period</h2>
                <p className="mt-0.5 text-[0.8125rem] text-ink-3">Each order, the court's commission on it and what happened to it</p>
              </div>
              <div className="flex items-center gap-2.5">
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Token or dish" aria-label="Search orders" className="h-10 w-40 rounded-[12px] bg-surface px-3.5 text-[0.875rem] text-ink outline-none ring-1 ring-inset ring-line-strong placeholder:text-ink-3 focus:ring-2 focus:ring-accent md:w-56" />
                <button type="button" onClick={() => void exportOrders()} className="pressable h-10 rounded-[12px] bg-accent-tint px-4 text-[0.875rem] font-bold text-accent-ink ring-1 ring-inset ring-accent-line">Download CSV</button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-[0.875rem]">
                <thead><tr className="bg-surface-2/60 text-[0.75rem] font-bold uppercase tracking-wider text-ink-3"><th className="px-5 py-2.5">Placed</th><th className="px-3 py-2.5">Token</th><th className="px-3 py-2.5">Items</th><th className="px-3 py-2.5">Paid</th><th className="px-3 py-2.5 text-right">Amount</th><th className="px-3 py-2.5 text-right">Commission</th><th className="px-5 py-2.5">Status</th></tr></thead>
                <tbody>
                  {shown.map((t) => {
                    const [text, tone] = statusOf(t);
                    return (
                      <tr key={t.id} className="border-t border-line/60">
                        <td className="whitespace-nowrap px-5 py-3.5 text-ink-2">{placedAt.format(t.ts.placed)}</td>
                        <td className="px-3 py-3.5 font-bold tabular-nums text-ink">{t.token}</td>
                        <td className="max-w-[260px] truncate px-3 py-3.5 text-ink">{t.items.map((i) => `${i.qty > 1 ? `${i.qty}× ` : ''}${i.name}`).join(', ')}</td>
                        <td className="px-3 py-3.5 text-ink-2">{paidBy(t)}</td>
                        <td className="px-3 py-3.5 text-right font-bold tabular-nums text-ink">{fmt(t.subtotalPaise)}</td>
                        <td className="px-3 py-3.5 text-right tabular-nums text-ink-3">{fmt(FAILED.has(t.status) ? 0 : t.commissionPaise ?? 0)}</td>
                        <td className="px-5 py-3.5"><span className={cx('whitespace-nowrap rounded-lg px-2.5 py-1 text-[0.7812rem] font-bold', tone)}>{text}</span></td>
                      </tr>
                    );
                  })}
                  {shown.length === 0 && <tr><td colSpan={7} className="px-5 py-10 text-center text-sm text-ink-3">{search ? 'No order matches.' : 'No orders in this period.'}</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-line/70 px-5 py-3 text-[0.8125rem] text-ink-3">
              <span>Showing {shown.length}{cursor ? ' so far' : ''}</span>
              {cursor && (
                <button type="button" onClick={() => void run(loadMore())} className="pressable font-bold text-accent-ink">
                  Show more
                </button>
              )}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cx('overflow-hidden rounded-[20px] bg-surface shadow-card ring-1 ring-inset ring-line/70', className)}>{children}</section>;
}

function Pct({ v }: { v: number | null }) {
  if (v === null) return <span className="text-ink-3">—</span>;
  return <b className={v >= 0 ? 'text-ready' : 'text-danger'}>{v >= 0 ? '▲' : '▼'} {Math.abs(v)}%</b>;
}

function Kpi({ label, value, delta, dark, goodWhenDown, className }: { label: string; value: string; delta: [number, number, string] | null; dark?: boolean; goodWhenDown?: boolean; className?: string }) {
  const d = delta ? pct(delta[0], delta[1]) : null;
  const good = d === null ? true : goodWhenDown ? d <= 0 : d >= 0;
  return (
    <div className={cx('rounded-[20px] p-4 md:p-5', dark ? 'bg-[rgb(var(--plum))] text-[rgb(var(--plum-ink))]' : 'bg-surface ring-1 ring-inset ring-line/70', className)}>
      <p className={cx('text-[0.8125rem]', dark ? 'opacity-75' : 'text-ink-3')}>{label}</p>
      <p className="mt-1.5 font-display text-[1.625rem] font-bold leading-none tabular-nums md:text-[1.875rem]">{value}</p>
      {delta && (
        <p className={cx('mt-2 text-[0.75rem] font-bold', d === null ? 'opacity-60' : good ? (dark ? 'text-[#7CF0B0]' : 'text-ready') : dark ? 'text-[#FFB4A8]' : 'text-danger')}>
          {d === null ? 'Nothing before to compare' : `${d >= 0 ? '▲' : '▼'} ${Math.abs(d)}% vs ${delta[2]}`}
        </p>
      )}
    </div>
  );
}

function Row({ tone, k, v }: { tone: string; k: string; v: string }) {
  return (
    <div className={cx('flex justify-between gap-3 rounded-[12px] px-3.5 py-2.5 text-[0.875rem] text-ink', tone)}>
      <span>{k}</span>
      <b className="tabular-nums">{v}</b>
    </div>
  );
}

function Line({ k, v, accent }: { k: string; v: string; accent?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className={accent ? 'text-accent-ink' : undefined}>{k}</dt>
      <dd className={cx('font-bold tabular-nums', accent ? 'text-accent-ink' : 'text-ink')}>{v}</dd>
    </div>
  );
}
