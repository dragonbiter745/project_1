import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Boxes, MonitorSmartphone, PackagePlus, Wallet } from 'lucide-react';
import { listInventory, listInventoryLog, listLocations, saveInventoryItem, sendOut, type InventoryDraft, type Location } from '@foodcourt/firebase-client/operations';
import { formatPaise, inventoryValuePaise, needsReorder, type InventoryItem, type InventoryKind, type InventoryLogEntry } from '@foodcourt/shared';
import { Button, Sheet, cx, run } from '@foodcourt/ui';
import { KpiTile } from '../../components/KpiTile';

const inputClass = 'h-11 w-full rounded-field bg-surface px-3 text-base text-ink ring-1 ring-inset ring-line-strong outline-none focus:ring-2 focus:ring-accent/60';
const dayTime = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

/** Everything Qrave owns or stocks at each campus: tablets, printers, paper, posters. */
export function Inventory() {
  const [items, setItems] = useState<InventoryItem[] | null>(null);
  const [log, setLog] = useState<InventoryLogEntry[]>([]);
  const [venues, setVenues] = useState<Location[]>([]);
  const [error, setError] = useState('');
  const [kind, setKind] = useState<'all' | InventoryKind>('all');
  const [editing, setEditing] = useState<InventoryItem | 'new' | null>(null);
  const [moving, setMoving] = useState<InventoryItem | null>(null);

  const load = useCallback(() => {
    setError('');
    Promise.all([listInventory(), listInventoryLog(), listLocations()])
      .then(([i, l, v]) => {
        setItems(i);
        setLog(l);
        setVenues(v);
      })
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const shown = (items ?? []).filter((i) => kind === 'all' || i.kind === kind);
  const low = (items ?? []).filter(needsReorder);
  const devices = (items ?? []).filter((i) => i.kind === 'device').reduce((n, i) => n + i.inUse, 0);
  const venueName = (id: string) => venues.find((v) => v.id === id)?.name ?? 'Qrave office';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-ink-3">Everything Qrave owns or stocks at each campus. Every change to a count is kept in the history below.</p>
        <Button variant="accent" icon={<PackagePlus className="h-4 w-4" />} onClick={() => setEditing('new')}>
          Add an item
        </Button>
      </div>

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-card bg-danger-tint p-4 text-sm text-danger">
          {error}
          <Button size="sm" variant="outline" onClick={load}>
            Try again
          </Button>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile feature tone="accent" icon={Wallet} label="Worth of everything" value={items ? formatPaise(inventoryValuePaise(items)) : '…'} hint="At what each one cost" />
        <KpiTile icon={MonitorSmartphone} tone="ready" label="Devices in use" value={items ? String(devices) : '…'} hint="Tablets, printers, routers" />
        <KpiTile icon={AlertTriangle} tone={low.length ? 'danger' : 'neutral'} alert={low.length > 0} label="Running low" value={items ? String(low.length) : '…'} hint={low.length ? low.map((i) => i.name).join(', ') : 'Nothing to reorder'} />
        <KpiTile icon={Boxes} label="Items tracked" value={items ? String(items.length) : '…'} />
      </div>

      <section className="overflow-hidden rounded-sheet bg-surface shadow-card ring-1 ring-inset ring-line/70">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <h2 className="font-display text-xl text-ink">Stock</h2>
          <div role="radiogroup" aria-label="Show" className="flex rounded-full bg-surface-2 p-1">
            {(['all', 'device', 'supply'] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                onClick={() => setKind(k)}
                className={cx('h-8 rounded-full px-3 text-sm font-medium', kind === k ? 'bg-surface text-ink shadow-thumb' : 'text-ink-3')}
              >
                {k === 'all' ? 'Everything' : k === 'device' ? 'Devices' : 'Supplies'}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-y border-line bg-surface-2/60 text-xs text-ink-3">
              <tr>
                <th className="py-3 pl-5 pr-3 font-medium">Item</th>
                <th className="px-3 py-3 font-medium">Where</th>
                <th className="px-3 py-3 text-right font-medium">In use</th>
                <th className="px-3 py-3 text-right font-medium">Spare</th>
                <th className="px-3 py-3 text-right font-medium">Each</th>
                <th className="py-3 pl-3 pr-5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items === null && !error ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-ink-3">
                    Loading stock…
                  </td>
                </tr>
              ) : shown.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-ink-3">
                    Nothing here yet. Add the tablets, printers and paper rolls you send to each campus.
                  </td>
                </tr>
              ) : (
                shown.map((i) => (
                  <tr key={i.id}>
                    <td className="py-3.5 pl-5 pr-3">
                      <p className="font-semibold text-ink">{i.name}</p>
                      <p className="text-xs text-ink-3">{i.detail || (i.kind === 'device' ? 'Device' : 'Supply')}</p>
                    </td>
                    <td className="px-3 py-3.5 text-ink-2">{venueName(i.venueId)}</td>
                    <td className="px-3 py-3.5 text-right font-mono tabular-nums">{i.inUse}</td>
                    <td className="px-3 py-3.5 text-right font-mono tabular-nums">
                      <span className={cx(needsReorder(i) && 'rounded-md bg-danger-tint px-1.5 py-0.5 font-semibold text-danger')}>{i.spare}</span>
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono tabular-nums text-ink-2">{formatPaise(i.unitCostPaise)}</td>
                    <td className="py-3.5 pl-3 pr-5 text-right">
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="outline" onClick={() => setMoving(i)}>
                          Send out
                        </Button>
                        <Button size="sm" variant="quiet" onClick={() => setEditing(i)}>
                          Edit
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-sheet bg-surface p-5 shadow-card ring-1 ring-inset ring-line/70">
        <h2 className="font-display text-xl text-ink">History</h2>
        {log.length === 0 ? (
          <p className="mt-2 text-sm text-ink-3">Changes to counts show up here, with who made them.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {log.map((e) => (
              <li key={e.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2.5 text-sm">
                <span className="w-32 shrink-0 text-ink-3">{dayTime.format(e.at)}</span>
                <span className="min-w-0 flex-1 text-ink">
                  <b>{e.itemName}</b> · {describe(e)}
                  {e.note ? <span className="text-ink-3"> · {e.note}</span> : null}
                </span>
                <span className="text-xs text-ink-3">{e.by}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ItemSheet
        item={editing}
        venues={venues}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          load();
        }}
      />
      <SendOutSheet
        item={moving}
        onClose={() => setMoving(null)}
        onDone={() => {
          setMoving(null);
          load();
        }}
      />
    </div>
  );
}

function describe(e: InventoryLogEntry): string {
  const parts: string[] = [];
  if (e.spareDelta) parts.push(`${e.spareDelta > 0 ? '+' : ''}${e.spareDelta} spare`);
  if (e.inUseDelta) parts.push(`${e.inUseDelta > 0 ? '+' : ''}${e.inUseDelta} in use`);
  return parts.join(', ');
}

const toInt = (v: string) => (v.trim() === '' ? NaN : Number(v));

function ItemSheet({ item, venues, onClose, onSaved }: { item: InventoryItem | 'new' | null; venues: Location[]; onClose: () => void; onSaved: () => void }) {
  const existing = item && item !== 'new' ? item : undefined;
  return (
    <Sheet open={item !== null} onClose={onClose} title={existing ? `Edit ${existing.name}` : 'Add an item'} description="Counts are whole numbers; cost is for one.">
      <ItemForm key={existing?.id ?? 'new'} existing={existing} venues={venues} onSaved={onSaved} />
    </Sheet>
  );
}

function ItemForm({ existing, venues, onSaved }: { existing?: InventoryItem; venues: Location[]; onSaved: () => void }) {
  const [name, setName] = useState(existing?.name ?? '');
  const [detail, setDetail] = useState(existing?.detail ?? '');
  const [kind, setKind] = useState<InventoryKind>(existing?.kind ?? 'device');
  const [venueId, setVenueId] = useState(existing?.venueId ?? venues[0]?.id ?? '');
  const [inUse, setInUse] = useState(String(existing?.inUse ?? 0));
  const [spare, setSpare] = useState(String(existing?.spare ?? 0));
  const [reorderAt, setReorderAt] = useState(String(existing?.reorderAt ?? 1));
  const [cost, setCost] = useState(existing ? String(existing.unitCostPaise / 100) : '');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const nums = { inUse: toInt(inUse), spare: toInt(spare), reorderAt: toInt(reorderAt) };
    const rupees = Number(cost);
    if (!name.trim()) return setError('Give the item a name.');
    if (Object.values(nums).some((n) => !Number.isInteger(n) || n < 0)) return setError('Counts must be whole numbers, 0 or more.');
    if (!Number.isFinite(rupees) || rupees < 0) return setError('Enter what one costs, in rupees.');
    setError('');
    setSaving(true);
    const draft: InventoryDraft = { name: name.trim(), detail: detail.trim(), kind, venueId, ...nums, unitCostPaise: Math.round(rupees * 100) };
    const ok = await run(saveInventoryItem(draft, existing, note.trim()));
    setSaving(false);
    if (ok) onSaved();
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className="block text-sm font-medium text-ink">
        Name
        <input className={cx(inputClass, 'mt-1.5')} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Kitchen tablet" />
      </label>
      <label className="block text-sm font-medium text-ink">
        Details <span className="font-normal text-ink-3">(optional)</span>
        <input className={cx(inputClass, 'mt-1.5')} value={detail} maxLength={120} onChange={(e) => setDetail(e.target.value)} placeholder="10 inch, with stand" />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium text-ink">
          Type
          <select className={cx(inputClass, 'mt-1.5')} value={kind} onChange={(e) => setKind(e.target.value as InventoryKind)}>
            <option value="device">Device</option>
            <option value="supply">Supply</option>
          </select>
        </label>
        <label className="block text-sm font-medium text-ink">
          Where
          <select className={cx(inputClass, 'mt-1.5')} value={venueId} onChange={(e) => setVenueId(e.target.value)}>
            {venues.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
            <option value="">Qrave office</option>
          </select>
        </label>
      </div>
      <div className="grid grid-cols-3 gap-3">
        {(
          [
            ['In use', inUse, setInUse],
            ['Spare', spare, setSpare],
            ['Reorder at', reorderAt, setReorderAt],
          ] as const
        ).map(([label, value, set]) => (
          <label key={label} className="block text-sm font-medium text-ink">
            {label}
            <input className={cx(inputClass, 'mt-1.5 font-mono')} inputMode="numeric" value={value} onChange={(e) => set(e.target.value.replace(/\D/g, '').slice(0, 5))} />
          </label>
        ))}
      </div>
      <label className="block text-sm font-medium text-ink">
        Cost of one (₹)
        <input className={cx(inputClass, 'mt-1.5 font-mono')} inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value.replace(/[^\d.]/g, '').slice(0, 9))} placeholder="9500" />
      </label>
      {existing && (
        <label className="block text-sm font-medium text-ink">
          Why the counts changed <span className="font-normal text-ink-3">(kept in the history)</span>
          <input className={cx(inputClass, 'mt-1.5')} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Two rolls arrived" />
        </label>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
      <Button type="submit" variant="accent" size="lg" block loading={saving}>
        Save
      </Button>
    </form>
  );
}

function SendOutSheet({ item, onClose, onDone }: { item: InventoryItem | null; onClose: () => void; onDone: () => void }) {
  return (
    <Sheet open={item !== null} onClose={onClose} title={item ? `Send out ${item.name}` : ''} description={item ? `${item.spare} spare · ${item.inUse} in use` : undefined}>
      {item && <SendOutForm key={item.id} item={item} onDone={onDone} />}
    </Sheet>
  );
}

function SendOutForm({ item, onDone }: { item: InventoryItem; onDone: () => void }) {
  const [n, setN] = useState('1');
  const [back, setBack] = useState(false);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const count = Number(n);
  const valid = Number.isInteger(count) && count > 0 && count <= (back ? item.inUse : item.spare);

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid) return;
        setSaving(true);
        const ok = await run(sendOut(item, back ? -count : count, note.trim() || (back ? 'Back to the shelf' : 'Sent to a shop')));
        setSaving(false);
        if (ok) onDone();
      }}
    >
      <div role="radiogroup" aria-label="Direction" className="grid grid-cols-2 gap-2">
        {[false, true].map((b) => (
          <button
            key={String(b)}
            type="button"
            role="radio"
            aria-checked={back === b}
            onClick={() => setBack(b)}
            className={cx('h-11 rounded-field text-sm font-semibold ring-1 ring-inset', back === b ? 'bg-accent-tint text-accent-ink ring-accent-line' : 'bg-surface text-ink-2 ring-line-strong')}
          >
            {b ? 'Back to the shelf' : 'Into use at a shop'}
          </button>
        ))}
      </div>
      <label className="block text-sm font-medium text-ink">
        How many
        <input className={cx(inputClass, 'mt-1.5 font-mono')} inputMode="numeric" value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, '').slice(0, 4))} />
      </label>
      <label className="block text-sm font-medium text-ink">
        Note <span className="font-normal text-ink-3">(optional)</span>
        <input className={cx(inputClass, 'mt-1.5')} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Taamara counter" />
      </label>
      {!valid && n !== '' && (
        <p className="text-sm text-danger">
          {back ? `Only ${item.inUse} in use.` : `Only ${item.spare} spare.`}
        </p>
      )}
      <Button type="submit" variant="accent" size="lg" block loading={saving} disabled={!valid}>
        Save
      </Button>
    </form>
  );
}
