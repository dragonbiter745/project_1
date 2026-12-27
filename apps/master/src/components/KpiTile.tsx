import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cx } from '@foodcourt/ui';

type Tone = 'accent' | 'prep' | 'ready' | 'danger' | 'neutral';

interface KpiTileProps {
  label: string;
  value: string;
  icon: LucideIcon;
  tone?: Tone;
  hint?: ReactNode;
  muted?: boolean;
  alert?: boolean;
  feature?: boolean;
  className?: string;
  children?: ReactNode;
}

export function KpiTile({ label, value, tone: _tone, icon: _Icon, hint, muted, alert, feature, className, children }: KpiTileProps) {
  return (
    <div className={cx('relative flex flex-col overflow-hidden rounded-[20px] bg-surface p-5 ring-inset', feature ? 'ring-2 ring-accent' : 'ring-1 ring-line/70', className)}>
      <dt className="text-[0.75rem] font-extrabold uppercase tracking-wider text-ink-2">{label}</dt>
      <dd
        className={cx(
          'mt-2 font-display font-extrabold leading-none tracking-tight tabular-nums',
          muted ? 'text-lg text-ink-3' : feature ? 'text-[2.5rem]' : 'text-[2.25rem]',
          alert ? 'text-danger' : !muted && 'text-ink'
        )}
      >
        {value}
      </dd>
      {hint && <p className="mt-2 text-[0.8125rem] text-ink-3">{hint}</p>}
      {children && <div className="mt-auto pt-4">{children}</div>}
    </div>
  );
}
