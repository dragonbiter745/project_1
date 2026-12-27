import { useState } from 'react';
import { Bell, CheckCircle2, MonitorSmartphone, TriangleAlert, VolumeX } from 'lucide-react';
import { Button, Sheet, cx, type WakeState } from '@foodcourt/ui';
import { playTestSound, unlockAudio, useSoundState } from '../../lib/sound';

/** Is this screen able to ring and stay awake? One place to check before the rush. */
export function SoundSheet({ open, onClose, alarmOn, onToggleAlarm, wake }: { open: boolean; onClose: () => void; alarmOn: boolean; onToggleAlarm: () => void; wake: WakeState }) {
  const sound = useSoundState();
  const [tested, setTested] = useState<'played' | 'silent' | null>(null);
  const test = () => {
    unlockAudio();
    // Give a blocked sound engine a moment to wake after this tap.
    window.setTimeout(() => setTested(playTestSound() ? 'played' : 'silent'), 120);
  };
  return (
    <Sheet
      open={open}
      onClose={() => {
        setTested(null);
        onClose();
      }}
      title="Order sound"
      description="Rings for every new order until it is accepted or rejected."
    >
      <div className="space-y-3 pb-2">
        <Button size="lg" block variant="ink" onClick={test} icon={<Bell className="h-5 w-5" />} className="h-16 text-[1.125rem]">
          Play test sound
        </Button>
        {tested === 'played' && (
          <p role="status" className="flex items-start gap-2.5 rounded-card bg-ready-tint px-4 py-3 text-[0.9375rem] font-semibold text-ready">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
            Sound sent. If you didn't hear it, turn up this device's volume and check it isn't connected to headphones or a speaker elsewhere.
          </p>
        )}
        {(tested === 'silent' || sound === 'blocked') && (
          <p role="alert" className="flex items-start gap-2.5 rounded-card bg-danger-tint px-4 py-3 text-[0.9375rem] font-semibold text-danger">
            <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" />
            This browser is blocking sound. Tap the test button again. If it stays silent, close this page, open it again and tap Start service.
          </p>
        )}
        <Button size="lg" block variant="outline" onClick={onToggleAlarm} icon={alarmOn ? <VolumeX className="h-5 w-5" /> : <Bell className="h-5 w-5" />}>
          {alarmOn ? 'Mute the order sound' : 'Turn the order sound back on'}
        </Button>
        {!alarmOn && <p className="text-[0.875rem] font-semibold text-danger">The sound is off. New orders will only show on the screen.</p>}
        <p className={cx('flex items-start gap-2.5 rounded-card px-4 py-3 text-[0.875rem]', wake === 'refused' || wake === 'unsupported' ? 'bg-prep-tint font-semibold text-prep' : 'bg-surface-2 text-ink-2')}>
          <MonitorSmartphone className="mt-0.5 h-5 w-5 shrink-0" />
          {wake === 'refused' || wake === 'unsupported'
            ? "This screen can't be kept awake from here. Plug it in, turn off battery saver, and set the screen to never sleep in the device settings."
            : wake === 'held'
              ? 'This screen stays awake while the board is open.'
              : 'The screen is kept awake once service starts.'}
        </p>
      </div>
    </Sheet>
  );
}
