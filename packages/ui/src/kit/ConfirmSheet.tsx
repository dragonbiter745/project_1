import type { ReactNode } from 'react';
import { Button } from './Button';
import { Sheet } from './Sheet';

/** One question, two clear answers. For the few taps that are hard to take back. */
export function ConfirmSheet({ open, title, body, yes, no = 'Go back', danger = false, busy = false, onYes, onClose }: { open: boolean; title: string; body?: ReactNode; yes: string; no?: string; danger?: boolean; busy?: boolean; onYes: () => void; onClose: () => void }) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" size="lg" onClick={onClose} disabled={busy}>
            {no}
          </Button>
          <Button variant={danger ? 'ink' : 'accent'} size="lg" onClick={onYes} loading={busy} className={danger ? 'bg-danger text-white' : undefined}>
            {yes}
          </Button>
        </div>
      }
    >
      <div className="pb-2 text-base leading-relaxed text-ink-2">{body}</div>
    </Sheet>
  );
}
