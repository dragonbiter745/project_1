import { useState } from 'react';
import { formatPaise, type GlobalConfig } from '@foodcourt/shared';
import { setKitchenScreenRequired, setMaintenance, setPaymentsEnabled, setTaxAndFees } from '@foodcourt/firebase-client/ops';
import { Button, ConfirmSheet, Sheet, cx, run } from '@foodcourt/ui';
import { jsonEqual, useLocal } from '../../lib/store';

type Pending = { flag: 'payments' | 'maintenance' | 'kitchen'; next: boolean } | null;

const COPY = {
  payments: {
    title: (on: boolean) => (on ? 'Turn on online payments?' : 'Turn off online payments?'),
    body: (on: boolean) =>
      on
        ? 'Customers pay with UPI or card through Razorpay before their order reaches the kitchen.'
        : 'Online ordering pauses until you turn it back on. Customers can still order at each shop counter, and the kitchen takes those orders as counter orders. Use this if the payment gateway is down.',
  },
  maintenance: {
    title: (on: boolean) => (on ? 'Stop orders in every shop?' : 'Let shops take orders again?'),
    body: (on: boolean) =>
      on
        ? 'New online orders stop in every shop and customers see a notice. Orders already placed carry on.'
        : 'Every shop that is not paused starts taking orders again.',
  },
  kitchen: {
    title: (on: boolean) => (on ? 'Require the kitchen screen?' : 'Stop requiring the kitchen screen?'),
    body: (on: boolean) =>
      on
        ? 'A shop whose kitchen screen has been closed for 4 minutes stops taking orders until the screen is opened again. Turn on only once every kitchen keeps its tablet open.'
        : 'Shops take orders whether or not their kitchen screen is open. A shop that misses two orders in a row is still paused automatically.',
  },
};

export function Settings() {
  const config = useLocal((s) => s.config, jsonEqual);
  const [pending, setPending] = useState<Pending>(null);

  const apply = () => {
    if (!pending) return;
    const action = { payments: setPaymentsEnabled, maintenance: setMaintenance, kitchen: setKitchenScreenRequired }[pending.flag];
    void run(action(pending.next));
    setPending(null);
  };

  return (
    <div className="max-w-3xl space-y-8">
      <section aria-labelledby="ops">
        <h2 id="ops" className="text-lg font-semibold tracking-tight text-ink">
          Operations
        </h2>
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-card bg-surface ring-1 ring-inset ring-line">
          <ToggleRow
            title="Online payments"
            description={config.flags.paymentsEnabled ? 'Customers pay online before ordering.' : 'Online ordering is paused. Counter orders still work.'}
            checked={config.flags.paymentsEnabled}
            onChange={(next) => setPending({ flag: 'payments', next })}
          />
          <ToggleRow
            title="Stop all orders (maintenance)"
            description={config.flags.maintenance ? 'New orders are stopped in every shop.' : 'All shops can take orders.'}
            checked={config.flags.maintenance}
            danger
            onChange={(next) => setPending({ flag: 'maintenance', next })}
          />
          <ToggleRow
            title="Require kitchen screen"
            description={config.flags.kitchenScreenRequired ? 'Shops with a closed kitchen screen stop taking orders.' : 'Shops take orders even if their kitchen screen is closed.'}
            checked={config.flags.kitchenScreenRequired === true}
            onChange={(next) => setPending({ flag: 'kitchen', next })}
          />
        </ul>
      </section>

      <TaxAndFees key={`${config.gstPct}|${config.taxInclusive}|${config.platformFeePaise}|${config.maxOrderPaise}`} config={config} />

      <section aria-labelledby="pricing">
        <h2 id="pricing" className="text-lg font-semibold tracking-tight text-ink">
          Points
        </h2>
        <dl className="mt-3 divide-y divide-line overflow-hidden rounded-card bg-surface text-sm ring-1 ring-inset ring-line">
          <Row label="Qrave points" value={`1 point per ₹${Math.round(1 / (config.pointsPerRupee || 0.1))} spent`} />
          <Row label="Points expire after" value={`${config.pointsExpiryDays} days`} />
        </dl>
      </section>

      <Sheet
        open={pending !== null}
        onClose={() => setPending(null)}
        title={pending ? COPY[pending.flag].title(pending.next) : ''}
        description={pending ? COPY[pending.flag].body(pending.next) : undefined}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" size="lg" onClick={() => setPending(null)}>
              Keep as is
            </Button>
            <Button variant={pending?.flag === 'maintenance' && pending.next ? 'danger' : 'ink'} size="lg" onClick={apply}
              className={cx(pending?.flag === 'maintenance' && pending.next && 'bg-danger-tint ring-1 ring-inset ring-danger/30')}
            >
              Confirm
            </Button>
          </div>
        }
      >
        <span />
      </Sheet>
    </div>
  );
}

const FIELD = 'h-12 w-full rounded-field bg-surface px-3.5 text-base text-ink ring-1 ring-inset ring-line-strong outline-none focus:ring-2 focus:ring-accent/60';
const DEFAULT_MAX = 500_000;

/** Tax and fees for every new order. Orders already placed keep the prices they were placed with. */
function TaxAndFees({ config }: { config: GlobalConfig }) {
  const [gst, setGst] = useState(String(config.gstPct));
  const [inclusive, setInclusive] = useState(config.taxInclusive);
  const [fee, setFee] = useState(String((config.platformFeePaise || 0) / 100));
  const [max, setMax] = useState(String((config.maxOrderPaise ?? DEFAULT_MAX) / 100));
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(false);
  const next = { gstPct: Number(gst), taxInclusive: inclusive, platformFeePaise: Math.round(Number(fee) * 100), maxOrderPaise: Math.round(Number(max) * 100) };
  const changed = next.gstPct !== config.gstPct || inclusive !== config.taxInclusive || next.platformFeePaise !== (config.platformFeePaise || 0) || next.maxOrderPaise !== (config.maxOrderPaise ?? DEFAULT_MAX);

  const check = () => {
    if (gst === '' || !(next.gstPct >= 0 && next.gstPct <= 28)) return setError('GST is a number from 0 to 28.');
    if (fee === '' || !(next.platformFeePaise >= 0 && next.platformFeePaise <= 2000)) return setError('The Qrave fee is between ₹0 and ₹20.');
    if (!(next.maxOrderPaise >= 10_000 && next.maxOrderPaise <= 5_000_000)) return setError('The largest order is between ₹100 and ₹50,000.');
    setError('');
    setAsking(true);
  };

  return (
    <section aria-labelledby="tax">
      <h2 id="tax" className="text-lg font-semibold tracking-tight text-ink">Tax and fees</h2>
      <form
        className="mt-3 rounded-card bg-surface p-5 ring-1 ring-inset ring-line"
        onSubmit={(e) => {
          e.preventDefault();
          check();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block text-sm font-medium text-ink">
            GST (%)
            <input inputMode="decimal" value={gst} onChange={(e) => setGst(e.target.value.replace(/[^\d.]/g, ''))} className={cx(FIELD, 'mt-1.5')} />
          </label>
          <label className="block text-sm font-medium text-ink">
            Qrave fee (₹)
            <input inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value.replace(/[^\d.]/g, ''))} className={cx(FIELD, 'mt-1.5')} />
          </label>
          <label className="block text-sm font-medium text-ink">
            Largest online order (₹)
            <input inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ''))} className={cx(FIELD, 'mt-1.5')} />
          </label>
        </div>
        <fieldset className="mt-4">
          <legend className="text-sm font-medium text-ink">Prices on the menu</legend>
          <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
            {[true, false].map((v) => (
              <label key={String(v)} className={cx('flex min-h-12 cursor-pointer items-center gap-3 rounded-field px-3.5 text-sm font-medium ring-1 ring-inset', inclusive === v ? 'bg-accent-tint text-ink ring-accent-line' : 'bg-surface text-ink-2 ring-line-strong')}>
                <input type="radio" name="inclusive" checked={inclusive === v} onChange={() => setInclusive(v)} className="accent-[rgb(var(--accent-ink))]" />
                {v ? 'Already include GST' : 'GST is added in the cart'}
              </label>
            ))}
          </div>
        </fieldset>
        <p className="mt-3 text-sm text-ink-3">The Qrave fee is added once per dish in the cart, never to the price on the menu. Ask your accountant before you change GST.</p>
        {error && <p role="alert" className="mt-3 rounded-field bg-danger-tint px-3.5 py-2.5 text-sm font-medium text-danger">{error}</p>}
        <Button type="submit" variant="accent" className="mt-4" disabled={!changed}>Save</Button>
      </form>
      <ConfirmSheet
        open={asking}
        title="Change tax and fees for every shop?"
        body={
          <>
            From now on, new orders use: GST {gst || 0}% ({inclusive ? 'inside menu prices' : 'added in the cart'}), Qrave fee {formatPaise(next.platformFeePaise || 0, true)}, largest order {formatPaise(next.maxOrderPaise || 0)}. Orders already placed do not change.
          </>
        }
        yes="Change it"
        onClose={() => setAsking(false)}
        onYes={() => {
          void run(setTaxAndFees(next));
          setAsking(false);
        }}
      />
    </section>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  danger,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  danger?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <li className="flex items-center justify-between gap-4 px-5 py-4">
      <div className="min-w-0">
        <p className="text-base font-medium text-ink">{title}</p>
        <p className="mt-0.5 text-sm text-ink-3">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        onClick={() => onChange(!checked)}
        className="grid h-11 w-16 shrink-0 place-items-center"
      >
        <span
          className={cx(
            'relative block h-7 w-12 rounded-full transition-colors duration-200',
            checked ? (danger ? 'bg-danger' : 'bg-ready') : 'bg-line-strong'
          )}
        >
          <span
            className="switch-thumb absolute left-0.5 top-0.5 block h-6 w-6 rounded-full bg-surface shadow-thumb"
            style={{ transform: checked ? 'translateX(20px)' : undefined }}
          />
        </span>
      </button>
    </li>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 px-5 py-3.5">
      <dt className="text-ink-3">{label}</dt>
      <dd className="font-medium text-ink">{value}</dd>
    </div>
  );
}
