import { useEffect, useState } from 'react';
import { LogOut, ShieldAlert } from 'lucide-react';
import type { SubOrder } from '@foodcourt/shared';
import { VENDOR_LOGIN_LABEL } from '@foodcourt/shared';
import { Complaints, useComplaints } from '@foodcourt/finance-ui/complaints';
import { ActionToast, Button, ConfirmSheet, PauseSheet, Sheet, SetPassword, run, useNow, useWakeLock } from '@foodcourt/ui';
import KitchenLogin from './login/KitchenLogin';
import { finishInvite, lookupInvite } from '@foodcourt/firebase-client/vendor-access';
import { connectVendor, loadShopList } from '@foodcourt/firebase-client/live';
import { AnnouncementBar } from '@foodcourt/finance-ui/announcements';

import { staffSignOut, watchStaff, type StaffUser } from '@foodcourt/firebase-client/staff';
import { pauseOrders, resumeOrders, sendHeartbeat } from '@foodcourt/firebase-client/ops';
import { Board } from './features/board/Board';

import { MoreSheet } from './features/controls/MoreSheet';
import { SoundSheet } from './features/controls/SoundSheet';
import { StockSheet } from './features/controls/StockSheet';
import { TodaySheet } from './features/controls/TodaySheet';
import { CounterOrderSheet } from './features/controls/CounterOrderSheet';
import { PrintBill } from './features/print/PrintBill';
import { TopBar } from './features/controls/TopBar';
import { ShopPicker } from './features/shop/ShopPicker';
import { StartOverlay } from './features/shop/StartOverlay';
import { useIsPhone } from './lib/device';
import { playOfflineWarning, playTestSound, unlockAudio, useSoundState } from './lib/sound';
import { rememberService, serviceStarted } from './lib/service';
import { jsonEqual, useLocal, useSyncStatus } from './lib/store';

const SHOP_KEY = 'fc_vendor_shop';

function readShop(): string | null {
  const code = new URLSearchParams(window.location.search).get('shop');
  if (code) return `code:${code.toUpperCase()}`;
  try {
    return localStorage.getItem(SHOP_KEY);
  } catch {
    return null;
  }
}

function saveShop(vendorId: string | null) {
  try {
    if (vendorId) localStorage.setItem(SHOP_KEY, vendorId);
    else localStorage.removeItem(SHOP_KEY);
  } catch {
    // storage blocked; the picker will show again next load
  }
}

const inviteLookup = async (token: string) => {
  const i = await lookupInvite(token);
  return { email: i.email, shopName: i.shopName, roleLabel: i.role === 'master' ? 'Court console' : VENDOR_LOGIN_LABEL[i.role] };
};
const inviteFinish = async (token: string, password: string) => {
  await finishInvite(token, password);
};

/** The emailed link opens /set-password?t=…: choose a password once, then land in the kitchen already signed in. */
export default function App() {
  const [settingPassword, setSettingPassword] = useState(window.location.pathname === '/set-password');
  if (settingPassword) return <SetPassword lookup={inviteLookup} finish={inviteFinish} onDone={() => setSettingPassword(false)} />;
  return <Main />;
}

function Main() {
  // undefined while Firebase restores the session, null when signed out.
  const [staff, setStaff] = useState<StaffUser | null | undefined>(undefined);
  useEffect(() => watchStaff(setStaff), []);

  if (staff === undefined) return <div className="grain ambient min-h-[100dvh]" aria-busy="true" />;
  if (!staff) return <KitchenLogin />;
  // Kitchen roles only: a shop's finance login has a vendorId too but must not run the kitchen.
  const kitchen = staff.role === 'master' || ((staff.role === 'vendorAdmin' || staff.role === 'vendorStaff') && staff.vendorId);
  if (!kitchen) return <NoAccess email={staff.email} owner={staff.role === 'vendorFinance'} />;
  return <Kitchen staff={staff} />;
}

function NoAccess({ email, owner }: { email: string | null; owner: boolean }) {
  return (
    <main className="grain ambient grid min-h-[100dvh] place-items-center px-6">
      <div className="max-w-sm text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-danger-tint text-danger">
          <ShieldAlert className="h-6 w-6" />
        </span>
        <h1 className="mt-5 text-xl font-semibold tracking-tight text-ink">{owner ? 'This login is for Shop admin' : 'This account has no kitchen'}</h1>
        <p className="mt-2 text-sm text-ink-3">{owner ? `${email} runs the shop's menu, hours and money. Open Shop admin to use it, and sign in here with the kitchen's own login.` : `${email} is signed in but not linked to a shop. Ask the court manager to set it up.`}</p>
        <Button variant="outline" className="mt-6" onClick={() => void staffSignOut()} icon={<LogOut className="h-4 w-4" />}>
          Sign out
        </Button>
      </div>
    </main>
  );
}

function Kitchen({ staff }: { staff: StaffUser }) {
  const isMaster = staff.role === 'master';
  const vendors = useLocal((s) => s.vendors, jsonEqual);
  // Kitchen accounts are bound to their own shop; only the court master may pick one.
  const [shopRef, setShopRef] = useState<string | null>(() => (isMaster ? readShop() : staff.vendorId));
  const vendorId = isMaster ? (shopRef?.startsWith('code:') ? vendors.find((v) => v.code === shopRef.slice(5))?.id ?? null : shopRef) : staff.vendorId;
  const vendor = vendors.find((v) => v.id === vendorId);

  useEffect(() => {
    if (isMaster && !vendorId) void loadShopList().catch(() => undefined);
  }, [isMaster, vendorId]);
  useEffect(() => (vendorId ? connectVendor(vendorId) : undefined), [vendorId]);
  const soldOutCount = useLocal((s) => (vendor ? Object.keys(s.availability[vendor.id]?.unavailable ?? {}).length : 0));
  const complaintCount = useComplaints(vendorId ?? null, 'open', Boolean(vendorId)).rows?.length ?? 0;
  const sync = useSyncStatus();
  const [started, setStarted] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const sound = useSoundState();
  const [alarmOn, setAlarmOn] = useState(true);
  const [sheet, setSheet] = useState<'stock' | 'pause' | 'today' | 'more' | 'counter' | 'complaints' | 'sound' | null>(null);
  const [printSub, setPrintSub] = useState<SubOrder | null>(null);
  const phone = useIsPhone();
  const now = useNow(15_000, Boolean(vendor && !vendor.acceptingOrders));

  const triggerPrint = (sub: SubOrder) => {
    setPrintSub(sub);
    requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  };

  // Back from a reload in the middle of service: straight to the board, never behind the Start button.
  useEffect(() => {
    if (vendorId && !vendorId.startsWith('code:') && serviceStarted(vendorId)) {
      setStarted(true);
      unlockAudio();
    }
  }, [vendorId]);
  // The browser keeps a reloaded page silent until someone touches it, so the first touch anywhere turns the sound on.
  useEffect(() => {
    if (!started || sound !== 'blocked') return;
    window.addEventListener('pointerdown', unlockAudio);
    window.addEventListener('keydown', unlockAudio);
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, [started, sound]);

  const wake = useWakeLock(started && Boolean(vendor));

  // No internet means paid orders are not reaching this screen: keep sounding until it is back.
  const offline = sync === 'disconnected';
  useEffect(() => {
    if (!started || !offline) return;
    playOfflineWarning();
    const timer = window.setInterval(playOfflineWarning, 10_000);
    return () => window.clearInterval(timer);
  }, [started, offline]);

  // While the board is open and in front, tell the server this kitchen can see new orders. If the tablet
  // sleeps, loses Wi-Fi or the tab is closed, the beats stop and checkout stops taking money for this shop.
  useEffect(() => {
    if (!started || !vendorId || isMaster) return;
    const beat = () => {
      if (document.visibilityState === 'visible') void sendHeartbeat(vendorId).catch(() => undefined);
    };
    beat();
    const timer = window.setInterval(beat, 60_000);
    document.addEventListener('visibilitychange', beat);
    window.addEventListener('online', beat);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', beat);
      window.removeEventListener('online', beat);
    };
  }, [started, vendorId, isMaster]);

  // Timed pauses end on their own (PRD FR-V3 auto-resume). The server does the same within a minute, if this screen is off.
  useEffect(() => {
    if (vendor && !vendor.managerHold && !vendor.acceptingOrders && vendor.pausedUntil && now >= Date.parse(vendor.pausedUntil)) {
      void run(resumeOrders(vendor.id));
    }
  }, [vendor, now]);

  if (!vendorId && isMaster) {
    return (
      <ShopPicker
        onPick={(id) => {
          saveShop(id);
          setShopRef(id);
        }}
      />
    );
  }
  if (!vendor) return <div className="grain ambient min-h-[100dvh]" aria-busy="true" />;

  const switchShop = () => {
    rememberService(null);
    setLeaving(false);
    setStarted(false);
    setSheet(null);
    if (!isMaster) {
      void staffSignOut();
      return;
    }
    saveShop(null);
    setShopRef(null);
  };

  return (
    <div className="grain ambient flex h-[100dvh] flex-col">
      <TopBar
        phone={phone}
        vendor={vendor}
        sync={sync}
        alarmOn={alarmOn}
        soldOutCount={soldOutCount}
        onOpenSound={() => setSheet('sound')}
        soundBlocked={started && sound === 'blocked'}
        wakeWarning={started && !isMaster && (wake === 'refused' || wake === 'unsupported')}
        onOpenStock={() => setSheet('stock')}
        onOpenToday={() => setSheet('today')}
        complaintCount={complaintCount}
        onOpenComplaints={() => setSheet('complaints')}
        onOpenCounterOrder={() => setSheet('counter')}
        onPause={() => setSheet('pause')}
        onResume={() => void run(resumeOrders(vendor.id))}
        onSwitchShop={() => (isMaster ? switchShop() : (setSheet(null), setLeaving(true)))}
        exitLabel={isMaster ? 'Switch shop' : 'Sign out'}
      />
      {!isMaster && <AnnouncementBar vendorId={vendor.id} />}
      <Board
        vendorId={vendor.id}
        acceptSlaSec={vendor.acceptSlaSec || 180}
        prepMin={vendor.defaultPrepMin}
        pins={Boolean(vendor.staffPins) && !isMaster}
        alarmOn={started && alarmOn}
        phone={phone}
        onMore={() => setSheet('more')}
        onPrint={triggerPrint}
        moreAlert={!vendor.acceptingOrders || !alarmOn || sound === 'blocked' || soldOutCount > 0 || complaintCount > 0}
      />

      <MoreSheet
        vendor={vendor}
        open={sheet === 'more'}
        alarmOn={alarmOn}
        soldOutCount={soldOutCount}
        onClose={() => setSheet(null)}
        onToday={() => setSheet('today')}
        complaintCount={complaintCount}
        onComplaints={() => setSheet('complaints')}
        onCounterOrder={() => setSheet('counter')}
        onStock={() => setSheet('stock')}
        onPause={() => setSheet('pause')}
        onResume={() => void run(resumeOrders(vendor.id))}
        onSound={() => setSheet('sound')}
        onSwitchShop={() => (isMaster ? switchShop() : (setSheet(null), setLeaving(true)))}
        exitLabel={isMaster ? 'Switch shop' : 'Sign out'}
      />

      <StockSheet vendorId={vendor.id} open={sheet === 'stock'} onClose={() => setSheet(null)} />
      <SoundSheet open={sheet === 'sound'} onClose={() => setSheet(null)} alarmOn={alarmOn} onToggleAlarm={() => setAlarmOn((on) => !on)} wake={wake} />
      <TodaySheet vendor={vendor} money={staff.role !== 'vendorStaff'} pins={Boolean(vendor.staffPins) && !isMaster} open={sheet === 'today'} onClose={() => setSheet(null)} onPrint={triggerPrint} />
      <CounterOrderSheet vendor={vendor} open={sheet === 'counter'} onClose={() => setSheet(null)} onPrint={triggerPrint} />
      <Sheet open={sheet === 'complaints'} onClose={() => setSheet(null)} title="Complaints" description="Check what went wrong, then reply or refund">
        {sheet === 'complaints' && <Complaints vendorId={vendor.id} pins={Boolean(vendor.staffPins) && !isMaster} />}
      </Sheet>
      <PauseSheet
        shopName={vendor.name}
        open={sheet === 'pause'}
        onClose={() => setSheet(null)}
        onPause={(until, reason) => {
          void run(pauseOrders(vendor.id, until, isMaster ? 'manager' : 'kitchen', reason));
          setSheet(null);
        }}
      />

      {!started && (
        <StartOverlay
          shopName={vendor.name}
          onStart={() => {
            unlockAudio();
            // The real order sound, once, so the volume is known before the first order.
            window.setTimeout(playTestSound, 150);
            rememberService(vendor.id);
            setStarted(true);
          }}
        />
      )}
      <ConfirmSheet
        open={leaving}
        title="Sign this kitchen out?"
        body={`New orders for ${vendor.name} will not ring or show here until someone signs in again. If no other kitchen screen is open, customers can't order.`}
        yes="Sign out"
        no="Stay"
        danger
        onYes={switchShop}
        onClose={() => setLeaving(false)}
      />
      <ActionToast />
      <PrintBill sub={printSub} vendor={vendor} />
    </div>
  );
}
