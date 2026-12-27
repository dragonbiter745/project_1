import { useState } from 'react';
import { MonitorX } from 'lucide-react';
import { shopAdmin } from '@foodcourt/firebase-client/shop-admin';
import { ConfirmSheet } from '@foodcourt/ui';
import { OUTLINE_BUTTON } from '../menu/formStyles';

/** A lost tablet, or someone who left with the password on their phone. */
export function SignOutKitchens() {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const go = async () => {
    setBusy(true);
    try {
      const { count = 0 } = await shopAdmin({ action: 'SIGN_OUT_KITCHENS' });
      setNote({ ok: true, text: count === 0 ? 'No kitchen login was found for this shop.' : 'Done. Every kitchen device is signed out within an hour. Sign your own tablet in again.' });
    } catch (err) {
      setNote({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };
  return (
    <div className="mt-5 border-t border-line pt-5">
      <p className="text-[0.9375rem] font-bold text-ink">Lost a tablet, or someone left?</p>
      <p className="mt-0.5 text-[0.8438rem] leading-relaxed text-ink-2">Change the password first, then sign out every kitchen device.</p>
      <button type="button" onClick={() => setAsking(true)} className={`${OUTLINE_BUTTON} mt-3 !h-12 w-full gap-2`}>
        <MonitorX className="h-4 w-4" /> Sign out all kitchen devices
      </button>
      {note && (
        <p role="status" className={`mt-3 rounded-[12px] px-3.5 py-3 text-[0.875rem] ${note.ok ? 'bg-ready-tint text-ready' : 'bg-danger-tint text-danger'}`}>
          {note.text}
        </p>
      )}
      <ConfirmSheet
        open={asking}
        title="Sign out all kitchen devices?"
        body="Every tablet and phone using your kitchen login stops, including the one at your counter. Until someone signs in again, new orders will not ring."
        yes="Sign them out"
        danger
        busy={busy}
        onYes={() => void go()}
        onClose={() => setAsking(false)}
      />
    </div>
  );
}
