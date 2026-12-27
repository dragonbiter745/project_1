import { useCallback, useEffect, useState } from 'react';
import { Mail, Power, Trash2, UserPlus } from 'lucide-react';
import { MASTER_LEVELS, MASTER_LEVEL_LABEL, type MasterLevel, type TeamMember } from '@foodcourt/shared';
import { inviteTeam, listTeam, removeTeam, setTeamEnabled, setTeamLevel } from '@foodcourt/firebase-client/vendor-access';
import { Button, ConfirmSheet, Sheet, cx } from '@foodcourt/ui';

const HELP: Record<MasterLevel, string> = {
  owner: 'Everything, including the founders’ books and these logins.',
  manager: 'Runs the court: shops, orders, customers, offers, messages and settings. No Finance page.',
  finance: 'Payments, payouts, refunds and commission. Cannot change shops or message customers.',
  viewer: 'Can look at orders and figures. Cannot change anything.',
};
const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const inputClass = 'h-12 w-full rounded-field bg-surface px-3.5 text-base text-ink ring-1 ring-inset ring-line-strong outline-none focus:ring-2 focus:ring-accent/60';

type Ask = { kind: 'level'; who: TeamMember; level: MasterLevel } | { kind: 'off' | 'remove'; who: TeamMember };

/** Who can open this console, and what each person may do. Founders only. */
export function Team() {
  const [members, setMembers] = useState<TeamMember[] | null>(null);
  const [me, setMe] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [adding, setAdding] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await listTeam();
      setMembers(r.members);
      setMe(r.me);
      setError('');
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);
  useEffect(() => void load(), [load]);

  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setNotice('');
    try {
      await fn();
      setNotice(done);
      setError('');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      setAsk(null);
    }
  };

  return (
    <div className="max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-ink-2">Give each person their own login. The activity log then shows who did what, and you can switch one person off without changing anyone else's password.</p>
        <Button variant="accent" onClick={() => setAdding(true)} icon={<UserPlus className="h-4 w-4" />}>
          Add a person
        </Button>
      </div>
      {notice && <p role="status" className="rounded-card bg-ready-tint px-4 py-3 text-sm font-medium text-ready">{notice}</p>}
      {error && (
        <p role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-danger-tint px-4 py-3 text-sm font-medium text-danger">
          {error}
          <Button size="sm" variant="outline" onClick={() => void load()}>Try again</Button>
        </p>
      )}
      <ul className="divide-y divide-line overflow-hidden rounded-sheet bg-surface shadow-card ring-1 ring-inset ring-line/70">
        {members === null && !error && <li className="px-5 py-5 text-sm text-ink-3">Loading…</li>}
        {members?.map((m) => {
          const mine = m.uid === me;
          return (
            <li key={m.uid} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
              <div className="min-w-0 flex-1 basis-56">
                <p className="truncate text-base font-semibold text-ink">
                  {m.email}
                  {mine && <span className="ml-2 text-sm font-normal text-ink-3">you</span>}
                </p>
                <p className="mt-0.5 text-sm text-ink-3">
                  {m.status === 'invited' ? 'Invite sent, no password chosen yet' : m.status === 'disabled' ? 'Switched off' : m.lastSignInAt ? `Last signed in ${day.format(m.lastSignInAt)}` : 'Has not signed in yet'}
                </p>
              </div>
              {mine ? (
                <span className="text-sm font-semibold text-ink-2">{MASTER_LEVEL_LABEL[m.level]}</span>
              ) : (
                <>
                  <label>
                    <span className="sr-only">What {m.email} may do</span>
                    <select value={m.level} onChange={(e) => setAsk({ kind: 'level', who: m, level: e.target.value as MasterLevel })} className="h-11 rounded-field bg-surface px-3 text-sm font-semibold text-ink ring-1 ring-inset ring-line-strong">
                      {MASTER_LEVELS.map((l) => (
                        <option key={l} value={l}>{MASTER_LEVEL_LABEL[l]}</option>
                      ))}
                    </select>
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {m.status !== 'disabled' && (
                      <Button size="sm" variant="ghost" disabled={busy} icon={<Mail className="h-4 w-4" />} onClick={() => void act(() => inviteTeam(m.email, m.level), `Password link sent to ${m.email}.`)}>
                        {m.status === 'invited' ? 'Send again' : 'Reset password'}
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" disabled={busy} icon={<Power className="h-4 w-4" />} onClick={() => (m.status === 'disabled' ? void act(() => setTeamEnabled(m.uid, true), `${m.email} can sign in again.`) : setAsk({ kind: 'off', who: m }))}>
                      {m.status === 'disabled' ? 'Switch on' : 'Switch off'}
                    </Button>
                    <Button size="sm" variant="danger" aria-label={`Remove ${m.email}`} icon={<Trash2 className="h-4 w-4" />} onClick={() => setAsk({ kind: 'remove', who: m })} />
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <section aria-labelledby="levels" className="rounded-sheet bg-surface p-5 ring-1 ring-inset ring-line/70">
        <h2 id="levels" className="text-lg font-semibold text-ink">What each one can do</h2>
        <dl className="mt-3 space-y-2.5 text-sm">
          {MASTER_LEVELS.map((l) => (
            <div key={l} className="sm:flex sm:gap-4">
              <dt className="shrink-0 font-semibold text-ink sm:w-32">{MASTER_LEVEL_LABEL[l]}</dt>
              <dd className="text-ink-2">{HELP[l]}</dd>
            </div>
          ))}
        </dl>
      </section>

      <AddSheet
        open={adding}
        onClose={() => setAdding(false)}
        onSent={(email) => {
          setAdding(false);
          setNotice(`Invite sent to ${email}. The link works once and lasts 72 hours.`);
          void load();
        }}
      />
      <ConfirmSheet
        open={ask !== null}
        busy={busy}
        danger={ask?.kind !== 'level'}
        title={ask?.kind === 'level' ? `Make this login ${MASTER_LEVEL_LABEL[ask.level]}?` : ask?.kind === 'off' ? 'Switch this login off?' : 'Remove this login?'}
        body={
          ask &&
          (ask.kind === 'level' ? (
            <>{ask.who.email} is signed out now and gets the new access at the next sign-in. {HELP[ask.level]}</>
          ) : ask.kind === 'off' ? (
            <>{ask.who.email} is signed out and cannot sign in until you switch it on again.</>
          ) : (
            <>{ask.who.email} is signed out for good. What this person did stays in the activity log.</>
          ))
        }
        yes={ask?.kind === 'level' ? 'Change access' : ask?.kind === 'off' ? 'Switch off' : 'Remove'}
        onClose={() => setAsk(null)}
        onYes={() => {
          if (!ask) return;
          const { who } = ask;
          void act(
            () => (ask.kind === 'level' ? setTeamLevel(who.uid, ask.level) : ask.kind === 'off' ? setTeamEnabled(who.uid, false) : removeTeam(who.uid)),
            ask.kind === 'level' ? `${who.email} is now ${MASTER_LEVEL_LABEL[ask.level]}.` : ask.kind === 'off' ? `${who.email} is switched off.` : `${who.email} is removed.`
          );
        }}
      />
    </div>
  );
}

function AddSheet({ open, onClose, onSent }: { open: boolean; onClose: () => void; onSent: (email: string) => void }) {
  const [email, setEmail] = useState('');
  const [level, setLevel] = useState<MasterLevel>('manager');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    setEmail('');
    setLevel('manager');
    setError('');
  }, [open]);
  const ready = /^\S+@\S+\.\S+$/.test(email.trim());
  const send = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError('');
    try {
      await inviteTeam(email.trim(), level);
      onSent(email.trim().toLowerCase());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Add a person"
      description="They get an email with a link to choose their own password."
      footer={
        <Button variant="accent" size="lg" block loading={busy} disabled={!ready} onClick={() => void send()} icon={<Mail className="h-4 w-4" />}>
          Send invite
        </Button>
      }
    >
      <div className="space-y-4">
        <label className="block">
          <span className="block text-sm font-medium text-ink">Their own email</span>
          <input type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} className={cx(inputClass, 'mt-1.5')} />
        </label>
        <fieldset className="space-y-2">
          <legend className="mb-1.5 text-sm font-medium text-ink">What they can do</legend>
          {MASTER_LEVELS.map((l) => (
            <label key={l} className={cx('flex cursor-pointer items-start gap-3 rounded-field px-3.5 py-3 ring-1 ring-inset', level === l ? 'bg-accent-tint ring-accent-line' : 'bg-surface ring-line-strong')}>
              <input type="radio" name="level" checked={level === l} onChange={() => setLevel(l)} className="mt-1 accent-[rgb(var(--accent-ink))]" />
              <span>
                <span className="block text-sm font-semibold text-ink">{MASTER_LEVEL_LABEL[l]}</span>
                <span className="block text-[0.8125rem] text-ink-2">{HELP[l]}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {error && <p role="alert" className="rounded-field bg-danger-tint px-3.5 py-2.5 text-sm font-medium text-danger">{error}</p>}
      </div>
    </Sheet>
  );
}
