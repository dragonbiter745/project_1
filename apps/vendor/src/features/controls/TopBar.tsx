import { ArrowLeftRight, BarChart3, Loader2, MessageSquareWarning, PackageX, PauseCircle, PlayCircle, PlusCircle, Volume2, VolumeX, WifiOff } from 'lucide-react';
import { pauseText, type Vendor } from '@foodcourt/shared';
import type { SyncStatus } from '../../lib/store';
import { BrandMark, Button, IconButton, Monogram, cx, useNow } from '@foodcourt/ui';

interface TopBarProps {
  vendor: Vendor;
  /** Phone layout: slim header; the other controls live in the More sheet. */
  phone?: boolean;
  sync: SyncStatus;
  alarmOn: boolean;
  soldOutCount: number;
  onOpenSound: () => void;
  /** The browser is keeping this page silent. */
  soundBlocked: boolean;
  /** The screen could not be kept awake. */
  wakeWarning: boolean;
  onOpenStock: () => void;
  onOpenToday: () => void;
  complaintCount: number;
  onOpenComplaints: () => void;
  onOpenCounterOrder: () => void;
  onPause: () => void;
  onResume: () => void;
  onSwitchShop: () => void;
  exitLabel?: string;
}

const timeFormat = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
// A bad value in the shop document must never crash the kitchen screen.
const formatTime = (iso: unknown) => {
  const t = typeof iso === 'string' ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? 'later' : timeFormat.format(t);
};

export function TopBar(props: TopBarProps) {
  const { vendor, sync, alarmOn, soldOutCount, phone } = props;
  const paused = !vendor.acceptingOrders;
  const now = useNow(15_000);

  return (
    <>
      <header
        className={cx(
          'relative z-header flex shrink-0 items-center justify-between gap-3 border-b border-line/70 bg-surface/80 backdrop-blur-xl',
          phone ? 'h-[60px] px-3 pt-[env(safe-area-inset-top)]' : 'h-[72px] px-4 lg:px-6'
        )}
      >
        <div className="flex min-w-0 items-center gap-3">
          {phone ? <BrandMark size="sm" className="h-8 w-8" /> : <img src="/qrave-wordmark.png" alt="Qrave" width="420" height="149" className="h-8 w-auto shrink-0 select-none" draggable={false} />}
          <span aria-hidden className="h-8 w-px shrink-0 bg-line" />
          <Monogram code={vendor.code} tone="solid" size={phone ? 'sm' : 'md'} />
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold leading-tight tracking-tight text-ink">{vendor.name}</p>
            <SyncLabel sync={sync} paused={paused} />
          </div>
          {!phone && (
            <IconButton label={props.exitLabel ?? "Switch shop"} onClick={props.onSwitchShop}>
              <ArrowLeftRight className="h-4 w-4" strokeWidth={2} />
            </IconButton>
          )}
        </div>

        <p className="pointer-events-none absolute left-1/2 hidden -translate-x-1/2 font-mono text-[1.75rem] font-semibold tabular-nums tracking-tight text-ink min-[1700px]:block" aria-label="Current time">
          {timeFormat.format(now)}
        </p>

        <div className="flex shrink-0 items-center gap-2">
          {phone && <p className="font-mono text-base font-semibold tabular-nums text-ink-2">{timeFormat.format(now)}</p>}
          <IconButton
            label={alarmOn && !props.soundBlocked ? 'Order sound: on. Test or mute' : 'Order sound: off. Open sound settings'}
            onClick={props.onOpenSound}
            tone="quiet"
            className={cx((!alarmOn || props.soundBlocked) && '[&>span]:bg-danger-tint [&>span]:text-danger')}
          >
            {alarmOn && !props.soundBlocked ? <Volume2 className="h-[18px] w-[18px]" strokeWidth={2} /> : <VolumeX className="h-[18px] w-[18px]" strokeWidth={2} />}
          </IconButton>
          {!phone && (
          <>
          <button type="button" onClick={props.onOpenCounterOrder} className="pressable inline-flex h-12 items-center gap-1.5 rounded-[14px] bg-accent px-5 text-[0.9375rem] font-extrabold text-ink">
            <PlusCircle className="h-4 w-4" strokeWidth={2.4} /> New order
          </button>
          <div className="flex items-center gap-1 rounded-full bg-surface-2 p-1">
            <Button variant="ghost" onClick={props.onOpenToday} icon={<BarChart3 className="h-4 w-4" strokeWidth={2} />} className="hover:bg-surface">
              Today
            </Button>
            <Button variant="ghost" onClick={props.onOpenComplaints} icon={<MessageSquareWarning className="h-4 w-4" strokeWidth={2} />} className="hover:bg-surface">
              Complaints
              {props.complaintCount > 0 && <span className="ml-0.5 inline-flex h-6 items-center rounded-full bg-[#B3261E] px-2 text-[0.75rem] font-bold text-white">{props.complaintCount}</span>}
            </Button>
            <Button variant="ghost" onClick={props.onOpenStock} icon={<PackageX className="h-4 w-4" strokeWidth={2} />} className="hover:bg-surface">
              Stock
              {soldOutCount > 0 && (
                <span className="ml-0.5 inline-flex h-6 items-center rounded-full bg-[#B3261E] px-2 text-[0.75rem] font-bold text-white">
                  {soldOutCount} out
                </span>
              )}
            </Button>
          </div>
          {vendor.managerHold ? null : paused ? (
            <Button variant="positive" onClick={props.onResume} icon={<PlayCircle className="h-4 w-4" strokeWidth={2} />}>
              Resume online orders
            </Button>
          ) : (
            <Button variant="outline" onClick={props.onPause} icon={<PauseCircle className="h-4 w-4" strokeWidth={2} />}>
              Pause online
            </Button>
          )}
          </>
          )}
        </div>
      </header>

      {sync === 'disconnected' && (
        <div role="alert" className="flex shrink-0 items-center gap-3 bg-[#B3261E] px-5 py-3 text-white">
          <Loader2 className="spinner h-5 w-5 shrink-0" strokeWidth={2.5} aria-hidden />
          <div>
            <p className="text-[1.0625rem] font-extrabold">No internet. New orders are not showing here.</p>
            <p className="text-[0.875rem]">Check the Wi-Fi now. Paid orders appear as soon as it is back; any not accepted in time are refunded.</p>
          </div>
        </div>
      )}
      {props.soundBlocked && alarmOn && (
        <button type="button" onClick={props.onOpenSound} className="flex w-full shrink-0 items-center gap-3 bg-[#B3261E] px-5 py-3 text-left text-white">
          <VolumeX className="h-5 w-5 shrink-0" strokeWidth={2.5} aria-hidden />
          <span role="alert">
            <b className="block text-[1.0625rem]">Sound is off on this screen. Tap here to turn it on.</b>
            <span className="text-[0.875rem]">The browser keeps a page silent until someone touches it. New orders won't ring until then.</span>
          </span>
        </button>
      )}
      {props.wakeWarning && (
        <p role="status" className="shrink-0 border-b border-prep/15 bg-prep-tint px-6 py-2.5 text-sm font-medium text-prep">
          This screen may go to sleep by itself. Keep it plugged in and set it to never sleep in the device settings.
        </p>
      )}
      {paused && (
        <p role="status" className="shrink-0 border-b border-danger/15 bg-danger-tint px-6 py-2.5 text-sm font-medium text-danger">
          {vendor.managerHold
            ? `${pauseText(vendor)}. Only the manager can reopen this shop, and the counter is closed too.`
            : `${pauseText(vendor)}. No online orders ${vendor.pausedUntil ? `until ${formatTime(vendor.pausedUntil)}` : 'until you resume'}. You can still take counter orders.`}
        </p>
      )}
      {!alarmOn && (
        <p role="status" className="shrink-0 border-b border-prep/15 bg-prep-tint px-6 py-2.5 text-sm font-medium text-prep">
          New-order alarm is muted. Turn it back on with the speaker button.
        </p>
      )}
    </>
  );
}

function SyncLabel({ sync, paused }: { sync: SyncStatus; paused: boolean }) {
  if (sync === 'disconnected') {
    return (
      <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-danger">
        <WifiOff className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden />
        Offline
      </p>
    );
  }
  if (sync === 'connecting') {
    return (
      <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-prep">
        <Loader2 className="spinner h-3 w-3" strokeWidth={2.5} aria-hidden />
        Connecting
      </p>
    );
  }
  return (
    <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-ink-3">
      <span className={cx('h-2 w-2 rounded-full', paused ? 'bg-danger' : 'live-dot bg-ready')} aria-hidden />
      {paused ? 'Paused' : 'Live kitchen display'}
    </p>
  );
}
