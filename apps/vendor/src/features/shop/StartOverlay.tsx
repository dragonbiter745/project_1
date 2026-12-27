import { BellRing, MonitorSmartphone, Timer } from 'lucide-react';
import { BrandMark } from '@foodcourt/ui';

const CHECKS = [
  { icon: BellRing, text: 'Rings for every new order until it is accepted. You will hear the sound when you start.' },
  { icon: MonitorSmartphone, text: 'Keeps this screen awake while it is open' },
  { icon: Timer, text: 'Shows how long is left to accept each order' },
];

export function StartOverlay({ shopName, onStart }: { shopName: string; onStart: () => void }) {
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="start-title" className="ambient fixed inset-0 z-spotlight grid place-items-center bg-bg/95 px-6 backdrop-blur-md">
      <div className="spotlight w-full max-w-md rounded-[28px] bg-surface p-8 text-center shadow-float ring-1 ring-inset ring-line/70">
        <BrandMark size="lg" className="mx-auto" />
        <h1 id="start-title" className="mt-6 font-display text-[2.125rem] font-extrabold leading-tight tracking-tight text-ink">
          {shopName} kitchen
        </h1>
        <p className="mt-2 text-base text-ink-3">One tap to start service.</p>
        <ul className="mt-6 space-y-3 text-left">
          {CHECKS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-3 rounded-card bg-bg px-4 py-3 text-sm text-ink-2">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-accent-tint text-accent-ink ring-1 ring-inset ring-accent-line">
                <Icon className="h-4 w-4" strokeWidth={2} />
              </span>
              {text}
            </li>
          ))}
        </ul>
        <button type="button" onClick={onStart} autoFocus className="pressable mt-7 h-[64px] w-full rounded-[18px] bg-accent text-[1.1875rem] font-extrabold text-ink">
          Start service
        </button>
      </div>
    </div>
  );
}
