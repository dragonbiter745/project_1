import { useCallback, useEffect, useState } from 'react';
import { listActivity, type Activity as Entry } from '@foodcourt/firebase-client/activity';
import { MASTER_LEVEL_LABEL, formatPaise, type MasterLevel } from '@foodcourt/shared';
import { Button, cx } from '@foodcourt/ui';
import { jsonEqual, useLocal } from '../../lib/store';

type Cursor = Awaited<ReturnType<typeof listActivity>>['cursor'];

const AREAS: Array<{ key: string; label: string; match: string[] }> = [
  { key: 'all', label: 'Everything', match: [] },
  { key: 'money', label: 'Money', match: ['finance', 'complaints', 'kitchen'] },
  { key: 'shops', label: 'Shops and menus', match: ['shops', 'shop-admin'] },
  { key: 'logins', label: 'Logins', match: ['team', 'vendor-access', 'account'] },
  { key: 'customers', label: 'Customers and offers', match: ['customers', 'coupons', 'messages'] },
  { key: 'settings', label: 'Settings', match: ['settings'] },
];

const text = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const money = (v: unknown) => (typeof v === 'number' ? formatPaise(v, true) : '');
const because = (v: unknown) => (text(v) ? `: ${text(v)}` : '');

/** One plain sentence per entry; an action nobody wrote a sentence for still shows, with its own name. */
function say(e: Entry): string {
  if (e.summary) return e.summary;
  const approved = text(e.person) ? ` (approved by ${text(e.person)})` : '';
  switch (e.action) {
    case 'REJECT': return `Refused order ${text(e.token)}${because(e.reason)}${approved}`;
    case 'CANCEL': return `Cancelled order ${text(e.token)}${because(e.reason)}${approved}`;
    case 'REFUND': return `Refunded order ${text(e.token)}${because(e.reply)}${approved}`;
    case 'REPLY': return `Answered a complaint${because(e.reply)}`;
    case 'RECORD_PAYOUT': return `Recorded a payout of ${money(e.amountPaise)}`;
    case 'VOID_PAYOUT': return `Voided a payout${because(e.reason)}`;
    case 'SET_PARTNERS': return 'Changed the founders’ shares';
    case 'RECORD_ENTRY': return `Added ${money(e.amountPaise)} to the founders’ books`;
    case 'VOID_ENTRY': return `Voided an entry in the founders’ books${because(e.reason)}`;
    case 'CHECK_PAYMENT': return `Checked a payment with Razorpay (${text(e.outcome)})`;
    case 'RUN_RECONCILE': return `Checked ${text(e.dateKey)} against Razorpay: ${e.ok ? 'it matches' : 'differences found'}`;
    case 'RESOLVE_ISSUE': return `Marked a problem handled${because(e.note)}`;
    case 'RETRY_REFUND': return `Tried a refund again (${text(e.outcome)})`;
    case 'SET_COMMISSION': return `Set commission to ${text(e.feePct)}% + ${money(e.perOrderFeePaise)} an order`;
    case 'INVITE':
    case 'SEND_INVITE': return `Invited ${text(e.email)}`;
    case 'SEND_RESET': return `Sent a password link to ${text(e.email)}`;
    case 'PASSWORD_SET': return `${text(e.email)} chose a password`;
    case 'SET_LEVEL': return `Made ${text(e.email)} ${MASTER_LEVEL_LABEL[e.level as MasterLevel] ?? text(e.level)}`;
    case 'ENABLE_LOGIN': return `Switched on the login ${text(e.email)}`;
    case 'DISABLE_LOGIN': return `Switched off the login ${text(e.email)}`;
    case 'REMOVE_LOGIN': return `Removed the login ${text(e.email)}`;
    case 'RESTORE_ISSUED_EMAIL': return `Put back the login email ${text(e.email)}`;
    case 'CREATE_SHOP': return `Added the shop ${text(e.name)}`;
    case 'ARCHIVE_SHOP': return `Removed the shop ${text(e.name)} (records kept)`;
    case 'DELETE_SHOP': return `Deleted the shop ${text(e.name)}`;
    case 'RESTORE_SHOP': return `Brought back the shop ${text(e.name)}`;
    case 'BLOCK': return `Stopped a customer from ordering${because(e.reason)}`;
    case 'UNBLOCK': return 'Let a customer order again';
    case 'SEND': return e.audience === 'EVERYONE' ? 'Sent an urgent notice to everyone' : 'Sent a message';
    case 'SCHEDULE': return 'Scheduled a message';
    case 'RECALL': return 'Took a message back';
    case 'CREATE': return `Created the coupon ${text(e.code)}`;
    case 'EDIT': return `Changed the coupon ${text(e.code)}`;
    case 'PAUSE': return `Paused the coupon ${text(e.code)}`;
    case 'RESUME': return `Switched the coupon ${text(e.code)} back on`;
    case 'DELETE_ACCOUNT': return 'A customer deleted their account';
    default: return (e.action ?? 'Change').toLowerCase().replace(/_/g, ' ');
  }
}

const when = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

/** Who changed what, newest first. Written by the server; nobody can edit or delete a line. */
export function Activity() {
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [cursor, setCursor] = useState<Cursor>(null);
  const [area, setArea] = useState('all');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const shops = useLocal((s) => Object.fromEntries(s.vendors.map((v) => [v.id, v.name])), jsonEqual);

  const load = useCallback(async (after: Cursor) => {
    setBusy(true);
    try {
      const page = await listActivity(after);
      setRows((r) => (after ? [...(r ?? []), ...page.rows] : page.rows));
      setCursor(page.cursor);
      setError('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => void load(null), [load]);

  const match = AREAS.find((a) => a.key === area)!.match;
  const shown = (rows ?? []).filter((r) => match.length === 0 || match.includes(r.area));

  return (
    <section aria-label="Activity" className="max-w-4xl">
      <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
        {AREAS.map((a) => (
          <button key={a.key} type="button" aria-pressed={area === a.key} onClick={() => setArea(a.key)} className={cx('min-h-11 rounded-full px-4 text-sm font-semibold ring-1 ring-inset', area === a.key ? 'bg-accent-tint text-accent-ink ring-accent-line' : 'bg-surface text-ink-2 ring-line')}>
            {a.label}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-card bg-danger-tint px-4 py-3 text-sm font-medium text-danger">
          {error}
          <Button size="sm" variant="outline" onClick={() => void load(null)}>Try again</Button>
        </p>
      )}
      <ol className="mt-4 divide-y divide-line overflow-hidden rounded-sheet bg-surface shadow-card ring-1 ring-inset ring-line/70">
        {rows === null && !error && <li className="px-5 py-5 text-sm text-ink-3">Loading…</li>}
        {rows !== null && shown.length === 0 && <li className="px-5 py-8 text-center text-sm text-ink-3">{cursor ? 'Nothing of this kind in the lines loaded so far. Show older ones below.' : 'Nothing here yet.'}</li>}
        {shown.map((e) => (
          <li key={e.id} className="px-5 py-3.5 sm:flex sm:items-baseline sm:gap-5">
            <time dateTime={new Date(e.at).toISOString()} className="block shrink-0 text-[0.8125rem] tabular-nums text-ink-3 sm:w-36">{when.format(e.at)}</time>
            <div className="min-w-0 flex-1">
              <p className="break-words text-[0.9375rem] font-medium text-ink">{say(e)}</p>
              <p className="mt-0.5 break-all text-[0.8125rem] text-ink-3">
                {e.area === 'account' ? 'Customer' : e.by}
                {e.vendorId ? ` · ${shops[e.vendorId] ?? e.vendorId}` : ''}
              </p>
            </div>
          </li>
        ))}
      </ol>
      {cursor && (
        <Button variant="outline" className="mt-4" loading={busy} onClick={() => void load(cursor)}>
          Show older
        </Button>
      )}
    </section>
  );
}
