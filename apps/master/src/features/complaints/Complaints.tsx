import { useEffect, useState } from 'react';
import { MessageSquareWarning } from 'lucide-react';
import { ISSUE_REASON_LABELS } from '@foodcourt/shared';
import { answerComplaint } from '@foodcourt/firebase-client/finance';
import { watchComplaints, type Complaint } from '@foodcourt/firebase-client/issues';
import { whenVisible } from '@foodcourt/firebase-client/live';
import { Button, cx, run } from '@foodcourt/ui';

const when = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

/** Live list of complaints; the listener sleeps while the tab is hidden. */
export function useComplaints(status: Complaint['status']): { rows: Complaint[] | null; error: string } {
  const [rows, setRows] = useState<Complaint[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setRows(null);
    setError('');
    return whenVisible(() => watchComplaints(status, (r) => { setRows(r); setError(''); }, setError));
  }, [status]);
  return { rows, error };
}

/** Everything diners reported about their orders. The reply written here appears on the diner's order. */
export function Complaints() {
  const [status, setStatus] = useState<Complaint['status']>('open');
  const { rows, error } = useComplaints(status);

  return (
    <div className="max-w-4xl space-y-5">
      <div role="tablist" aria-label="Which complaints" className="inline-flex rounded-full bg-surface-2 p-1">
        {(['open', 'resolved'] as const).map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={status === s}
            onClick={() => setStatus(s)}
            className={cx('h-10 rounded-full px-5 text-sm font-semibold', status === s ? 'bg-surface text-ink shadow-card' : 'text-ink-2')}
          >
            {s === 'open' ? 'Waiting for a reply' : 'Answered'}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="rounded-card bg-danger-tint p-4 text-sm text-danger">Could not load complaints: {error}</p>}
      {!rows && !error && <div className="shimmer h-40 rounded-sheet" aria-busy="true" aria-label="Loading complaints" />}
      {rows?.length === 0 && (
        <div className="rounded-sheet bg-surface px-6 py-14 text-center ring-1 ring-inset ring-line/70">
          <MessageSquareWarning className="mx-auto h-7 w-7 text-ink-3" />
          <p className="mt-3 text-base font-semibold text-ink">{status === 'open' ? 'No complaints waiting' : 'No answered complaints yet'}</p>
        </div>
      )}
      {rows && rows.length > 0 && (
        <ul className="space-y-3">
          {rows.map((c) => (
            <ComplaintCard key={c.id} complaint={c} />
          ))}
        </ul>
      )}
      {rows?.length === 100 && <p className="text-sm text-ink-3">Showing 100 complaints. Answer some to see the rest.</p>}
    </div>
  );
}

function ComplaintCard({ complaint: c }: { complaint: Complaint }) {
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const send = async () => {
    setSending(true);
    await run(answerComplaint(c.id, reply.trim()));
    setSending(false);
  };
  const entries = c.entries ?? [{ from: 'diner' as const, reason: c.reason, text: c.text, at: c.createdAt }];
  return (
    <li className="rounded-sheet bg-surface p-5 shadow-card ring-1 ring-inset ring-line/70">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-lg font-bold text-ink">{ISSUE_REASON_LABELS[c.reason] ?? c.reason}</h2>
        <p className="text-sm text-ink-2">
          {c.vendorName ?? 'Whole order'}
          {c.token ? ` · token ${c.token}` : ''}
        </p>
        <p className="ml-auto font-mono text-sm font-semibold text-ink-2">{c.number ?? `Order ${c.orderId.slice(-6)}`}</p>
      </div>
      <ul className="mt-3 space-y-2">
        {entries.map((e, i) => (
          <li key={i} className={cx('rounded-card px-4 py-3 text-sm', e.from === 'manager' ? 'bg-ready-tint' : 'bg-surface-2')}>
            <p className="text-ink [overflow-wrap:anywhere]">{e.text || <span className="text-ink-3">No message, only the reason above.</span>}</p>
            <p className="mt-1 text-xs text-ink-3">
              {e.from === 'manager' ? `Reply${e.by ? ` by ${e.by}` : ''}` : 'Diner'} · {when.format(e.at)}
            </p>
          </li>
        ))}
      </ul>
      {c.status === 'open' && (
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <label className="block text-sm font-medium text-ink" htmlFor={`reply-${c.id}`}>
            Reply to the diner
          </label>
          <textarea
            id={`reply-${c.id}`}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            maxLength={300}
            rows={2}
            placeholder="Sorry about that. Please come to the counter with your token."
            className="mt-1.5 w-full rounded-field bg-surface px-3.5 py-2.5 text-sm text-ink outline-none ring-1 ring-inset ring-line-strong placeholder:text-ink-3 focus:ring-2 focus:ring-accent/60"
          />
          <div className="mt-2 flex items-center justify-between gap-3">
            <p className="text-xs text-ink-3">The diner sees this on their order. Sending it closes the complaint.</p>
            <Button type="submit" variant="accent" size="sm" loading={sending} disabled={reply.trim().length < 3}>
              Send reply
            </Button>
          </div>
        </form>
      )}
    </li>
  );
}
