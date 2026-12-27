import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import type { StaffMember } from '@foodcourt/shared';
import { Field, FormError, inputClass } from '@foodcourt/finance-ui';
import { newRequestKey, shopAdmin } from '@foodcourt/firebase-client/shop-admin';
import { PinField, Sheet, Skeleton, cx } from '@foodcourt/ui';
import { OUTLINE_BUTTON, REMOVE_BUTTON, SAVE_BUTTON } from '../menu/formStyles';

/** Who works here. Once there is one person, giving money back on the kitchen screen needs a PIN. */
export function StaffPins() {
  const [staff, setStaff] = useState<StaffMember[] | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<{ seq: number; member: StaffMember | null; open: boolean }>({ seq: 0, member: null, open: false });

  const load = useCallback(() => {
    setError('');
    shopAdmin({ action: 'LIST_STAFF' })
      .then((r) => setStaff(r.staff ?? []))
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const open = (member: StaffMember | null) => setEditing((e) => ({ seq: e.seq + 1, member, open: true }));

  return (
    <>
      <h2 id="staff-h" className="text-[1.1875rem] font-bold tracking-tight text-ink">
        Staff PINs
      </h2>
      <p className="mt-1.5 text-[0.8438rem] leading-relaxed text-ink-2">
        Add the people who work here and give each a PIN. After that, cancelling a paid order or refunding one needs a PIN, and you see who did it. Cash can only be given back by the people you allow.
      </p>
      {error && (
        <p role="alert" className="mt-3 flex items-center justify-between gap-3 rounded-[12px] bg-danger-tint px-3.5 py-3 text-[0.875rem] text-danger">
          {error}
          <button type="button" onClick={load} className="pressable min-h-11 font-bold underline">
            Try again
          </button>
        </p>
      )}
      {!staff ? (
        !error && <Skeleton className="mt-4 h-24 w-full rounded-card" />
      ) : staff.length === 0 ? (
        <p className="mt-4 rounded-[14px] bg-surface-2 px-4 py-3.5 text-[0.875rem] text-ink-2">No one added yet. Right now anyone at the kitchen screen can cancel and refund, and nobody's name is kept.</p>
      ) : (
        <ul className="mt-4 divide-y divide-line/70 rounded-[14px] ring-1 ring-inset ring-line">
          {staff.map((m) => (
            <li key={m.id} className="flex items-center gap-3 px-4 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-[0.9688rem] font-bold text-ink [overflow-wrap:anywhere]">{m.name}</span>
                <span className="block text-[0.8125rem] text-ink-3">{m.canApprove ? 'Can give cash back' : 'Cannot give cash back'}</span>
              </span>
              <button type="button" onClick={() => open(m)} aria-label={`Change ${m.name}`} className={cx(OUTLINE_BUTTON, '!h-11 shrink-0')}>
                Change
              </button>
            </li>
          ))}
        </ul>
      )}
      {staff && (
        <button type="button" onClick={() => open(null)} className={cx(OUTLINE_BUTTON, '!h-12 mt-4 w-full gap-2')}>
          <Plus className="h-4 w-4" /> Add a person
        </button>
      )}
      <Sheet open={editing.open} onClose={() => setEditing((e) => ({ ...e, open: false }))} title={editing.member ? editing.member.name : 'Add a person'}>
        <StaffForm
          key={editing.seq}
          member={editing.member}
          first={(staff?.length ?? 0) === 0}
          onDone={(list) => {
            setStaff(list);
            setEditing((e) => ({ ...e, open: false }));
          }}
        />
      </Sheet>
    </>
  );
}

function StaffForm({ member, first, onDone }: { member: StaffMember | null; first: boolean; onDone: (list: StaffMember[]) => void }) {
  const [id] = useState(member?.id ?? newRequestKey());
  const [name, setName] = useState(member?.name ?? '');
  const [pin, setPin] = useState('');
  // The first person has to be able to approve, or nobody could give cash back.
  const [canApprove, setCanApprove] = useState(member?.canApprove ?? first);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);

  const send = async (input: Parameters<typeof shopAdmin>[0]) => {
    setBusy(true);
    setError('');
    try {
      onDone((await shopAdmin(input)).staff ?? []);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  const save = () => {
    if (name.trim().length < 2) return setError('Enter the name.');
    if (!member && pin.length < 4) return setError('Choose a PIN of 4 to 6 digits.');
    if (pin && pin.length < 4) return setError('A PIN has 4 to 6 digits.');
    void send({ action: 'SAVE_STAFF', staffId: id, name: name.trim(), canApprove, ...(pin ? { pin } : {}) });
  };

  return (
    <form
      className="space-y-5 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Field label="Name">{(fid) => <input id={fid} className={inputClass} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="off" />}</Field>
      <PinField value={pin} onChange={setPin} label={member ? 'New PIN (leave empty to keep the old one)' : 'PIN'} hint="4 to 6 digits. Give each person a different one, and don't share it." />
      <label className="flex min-h-[56px] cursor-pointer items-center gap-3 rounded-[14px] bg-surface px-4 py-3 ring-1 ring-inset ring-line-strong">
        <input type="checkbox" checked={canApprove} disabled={first && !member} onChange={(e) => setCanApprove(e.target.checked)} className="h-5 w-5 accent-[rgb(var(--accent-ink))]" />
        <span>
          <span className="block text-[0.9375rem] font-bold text-ink">Can give cash back</span>
          <span className="block text-[0.8125rem] text-ink-3">Needed to cancel an order paid at the counter</span>
        </span>
      </label>
      <FormError text={error} />
      <button type="submit" disabled={busy} className={SAVE_BUTTON}>
        {busy ? 'Saving…' : 'Save'}
      </button>
      {member &&
        (removing ? (
          <button type="button" className={cx(REMOVE_BUTTON, 'bg-danger-tint')} disabled={busy} onClick={() => void send({ action: 'REMOVE_STAFF', staffId: member.id })}>
            Yes, remove {member.name}
          </button>
        ) : (
          <button type="button" className={REMOVE_BUTTON} disabled={busy} onClick={() => setRemoving(true)}>
            Remove this person
          </button>
        ))}
    </form>
  );
}
