import { useContext, useEffect, useState, type ComponentType } from 'react';
import { BarChart3, History, Menu, UserCog, Boxes, HeartPulse, House, MapPin, LogOut, Megaphone, MessageSquareWarning, Radio, Settings2, ShieldAlert, Store, TicketPercent, UserPlus, Users, Wallet } from 'lucide-react';
import { CourtFinance } from '@foodcourt/finance-ui';
import { MASTER_LEVEL_LABEL, VENDOR_LOGIN_LABEL, type MasterLevel } from '@foodcourt/shared';
import { ActionToast, BrandMark, Button, ConfirmSheet, SetPassword, Sheet, cx, useNow } from '@foodcourt/ui';
import { finishInvite, lookupInvite } from '@foodcourt/firebase-client/vendor-access';
import MasterLogin from './login/MasterLogin';
import { Overview } from './features/overview/Overview';
import { connectMaster, whenVisible } from '@foodcourt/firebase-client/live';
import { staffSignOut, watchStaff, type StaffUser } from '@foodcourt/firebase-client/staff';
import { Coupons } from './features/coupons/Coupons';
import { Complaints, useComplaints } from '@foodcourt/finance-ui/complaints';
import { Customers } from './features/customers/Customers';
import { Insights } from './features/insights/Insights';
import { Inventory } from './features/inventory/Inventory';
import { Locations } from './features/locations/Locations';
import { Messages } from './features/messages/Messages';
import { LiveOrders } from './features/live/LiveOrders';
import { MoneyHealth } from './features/money/MoneyHealth';
import { Settings } from './features/settings/Settings';
import { Shops } from './features/shops/Shops';
import { Vendors } from './features/vendors/Vendors';
import { Activity } from './features/activity/Activity';
import { Team } from './features/team/Team';
import { LevelContext, handlesMoney, isListed } from './lib/level';
import { jsonEqual, useLocal } from './lib/store';

type Page = 'overview' | 'live' | 'complaints' | 'money' | 'shops' | 'vendors' | 'insights' | 'customers' | 'coupons' | 'messages' | 'finance' | 'inventory' | 'locations' | 'settings' | 'activity' | 'team';
type Group = 'Company' | 'Operations' | 'Growth';

function Finance() {
  const level = useContext(LevelContext);
  return <CourtFinance founders={level === 'owner'} canAct={handlesMoney(level)} />;
}

const EVERY: MasterLevel[] = ['owner', 'manager', 'finance', 'viewer'];
const RUN: MasterLevel[] = ['owner', 'manager'];

/** `who`: the logins that see the page. The server and the rules enforce the same list. */
const PAGES: Array<{ key: Page; group: Group; label: string; title?: string; blurb: string; icon: typeof Radio; component: ComponentType; who: MasterLevel[] }> = [
  { key: 'overview', group: 'Company', label: 'Overview', title: 'Qrave today', blurb: 'The whole company: every shop, every order, what needs you.', icon: House, component: Overview, who: EVERY },
  { key: 'finance', group: 'Company', label: 'Finance', blurb: "Qrave's money: fee income, shop balances, payouts, and revenue and expenses for the year.", icon: Wallet, component: Finance, who: ['owner', 'finance', 'viewer'] },
  { key: 'inventory', group: 'Company', label: 'Inventory', blurb: 'Tablets, printers and supplies at every campus.', icon: Boxes, component: Inventory, who: RUN },
  { key: 'locations', group: 'Company', label: 'Locations', blurb: 'Every campus Qrave runs in, and opening new ones.', icon: MapPin, component: Locations, who: RUN },
  { key: 'live', group: 'Operations', label: 'Live orders', blurb: 'Every order in every kitchen, as it happens.', icon: Radio, component: LiveOrders, who: EVERY },
  { key: 'complaints', group: 'Operations', label: 'Complaints', blurb: 'What customers reported about their orders, and your replies.', icon: MessageSquareWarning, component: Complaints, who: ['owner', 'manager', 'finance'] },
  { key: 'money', group: 'Operations', label: 'Money health', blurb: 'Stuck payments, refunds, bank disputes and the nightly checks against Razorpay.', icon: HeartPulse, component: MoneyHealth, who: ['owner', 'manager', 'finance'] },
  { key: 'shops', group: 'Operations', label: 'Shops', blurb: 'How each shop is doing today, and pausing or reopening it.', icon: Store, component: Shops, who: RUN },
  { key: 'vendors', group: 'Operations', label: 'Shop setup', blurb: 'Add or remove shops, their licence and bank details, and their logins.', icon: UserPlus, component: Vendors, who: RUN },
  { key: 'settings', group: 'Operations', label: 'Settings', blurb: 'Switches that affect every shop at once.', icon: Settings2, component: Settings, who: RUN },
  { key: 'activity', group: 'Operations', label: 'Activity log', blurb: 'Who changed what, and when.', icon: History, component: Activity, who: EVERY },
  { key: 'team', group: 'Company', label: 'Team', blurb: 'Who can open this console, and what each person may do.', icon: UserCog, component: Team, who: ['owner'] },
  { key: 'insights', group: 'Growth', label: 'Insights', blurb: "Orders, sales and kitchen speed.", icon: BarChart3, component: Insights, who: EVERY },
  { key: 'customers', group: 'Growth', label: 'Customers', blurb: 'Who comes, how often, and what they order.', icon: Users, component: Customers, who: RUN },
  { key: 'coupons', group: 'Growth', label: 'Coupons', blurb: 'Discount codes for the court, chosen shops or kinds of food.', icon: TicketPercent, component: Coupons, who: RUN },
  { key: 'messages', group: 'Growth', label: 'Messages', blurb: 'Offers, urgent notices to everyone, and notes to kitchens.', icon: Megaphone, component: Messages, who: RUN },
];
const GROUPS: Group[] = ['Company', 'Operations', 'Growth'];

const readPage = (): Page => {
  const key = window.location.hash.replace('#/', '') as Page;
  return PAGES.some((p) => p.key === key) ? key : 'overview';
};

const dateFormat = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });
const timeFormat = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

const inviteLookup = async (token: string) => {
  const i = await lookupInvite(token);
  return { email: i.email, shopName: i.shopName, roleLabel: i.role === 'master' ? MASTER_LEVEL_LABEL[i.level ?? 'viewer'] : VENDOR_LOGIN_LABEL[i.role] };
};
const inviteFinish = async (token: string, password: string) => {
  await finishInvite(token, password);
};

/** The emailed link opens /set-password?t=…: choose a password once, then land in the console already signed in. */
export default function App() {
  const [settingPassword, setSettingPassword] = useState(window.location.pathname === '/set-password');
  if (settingPassword) return <SetPassword lookup={inviteLookup} finish={inviteFinish} onDone={() => setSettingPassword(false)} />;
  return <Main />;
}

function Main() {
  // undefined while Firebase restores the session, null when signed out.
  const [staff, setStaff] = useState<StaffUser | null | undefined>(undefined);
  useEffect(() => watchStaff(setStaff), []);
  if (staff === undefined) return <div className="grain min-h-[100dvh]" aria-busy="true" />;
  if (!staff) return <MasterLogin />;
  if (staff.role !== 'master') return <NoAccess email={staff.email} />;
  return (
    <LevelContext.Provider value={staff.level ?? 'viewer'}>
      <Console staff={staff} level={staff.level ?? 'viewer'} />
    </LevelContext.Provider>
  );
}

function NoAccess({ email }: { email: string | null }) {
  return (
    <main className="grain grid min-h-[100dvh] place-items-center px-6">
      <div className="max-w-sm text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-danger-tint text-danger">
          <ShieldAlert className="h-6 w-6" />
        </span>
        <h1 className="mt-5 text-xl font-semibold tracking-tight text-ink">Manager access only</h1>
        <p className="mt-2 text-sm text-ink-3">{email} cannot open the operations console.</p>
        <Button variant="outline" className="mt-6" onClick={() => void staffSignOut()} icon={<LogOut className="h-4 w-4" />}>
          Sign out
        </Button>
      </div>
    </main>
  );
}

function Console({ staff, level }: { staff: StaffUser; level: MasterLevel }) {
  const pages = PAGES.filter((p) => p.who.includes(level));
  const [menu, setMenu] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // Listeners pause while the tab sits in the background, so a console left open overnight stops being billed.
  useEffect(() => whenVisible(() => connectMaster()), []);
  const [page, setPage] = useState<Page>(readPage);
  const flags = useLocal((s) => s.config.flags, jsonEqual);
  const live = useLocal(
    (s) => ({
      active: Object.values(s.subOrders).filter((o) => ['NEW', 'ACCEPTED', 'PREPARING', 'READY'].includes(o.status)).length,
      open: s.vendors.filter((v) => isListed(v) && v.acceptingOrders).length,
      shops: s.vendors.filter(isListed).length,
    }),
    jsonEqual
  );
  const openComplaints = useComplaints(null, 'open').rows?.length ?? 0;
  const now = useNow(30_000);
  // A page this login may not open (a typed or saved address) falls back to the first one it may.
  const current = pages.find((p) => p.key === page) ?? pages[0]!;
  const Page = current.component;

  useEffect(() => {
    const onHash = () => setPage(readPage());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const go = (key: Page) => {
    window.location.hash = `/${key}`;
    setPage(key);
    setMenu(false);
    window.scrollTo(0, 0);
  };

  return (
    <div className="grain min-h-[100dvh] lg:flex">
      <aside
        data-print="hide"
        className="hidden border-r border-line/80 bg-surface/70 backdrop-blur-xl lg:sticky lg:top-0 lg:flex lg:h-[100dvh] lg:w-[264px] lg:shrink-0 lg:flex-col lg:px-4 lg:py-6"
      >
        <div className="flex items-center gap-3 px-2">
          <div className="min-w-0">
            <img src="/qrave-wordmark.png" alt="Qrave" width="420" height="149" className="h-9 w-auto select-none" draggable={false} />
            <p className="mt-1 text-[0.75rem] font-extrabold uppercase tracking-[0.12em] text-ink-3">Company console</p>
          </div>
        </div>

        <nav aria-label="Sections" className="-mx-1 mt-5 min-h-0 flex-1 space-y-1 overflow-y-auto px-1">
          {GROUPS.filter((g) => pages.some((p) => p.group === g)).map((group) => (
            <div key={group} className="pt-3 first:pt-0">
              <p className="px-3 pb-1 text-[0.75rem] font-bold uppercase tracking-[0.08em] text-ink-3">{group}</p>
          {pages.filter((p) => p.group === group).map(({ key, label, icon: Icon }) => {
            const active = current.key === key;
            return (
              <button
                key={key}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => go(key)}
                className={cx(
                  'group relative flex h-11 w-full items-center gap-3 rounded-field px-3 text-sm font-medium transition-[background-color,color,box-shadow] duration-200',
                  active ? 'bg-accent-tint text-accent-ink' : 'text-ink-3 hover:bg-surface/80 hover:text-ink'
                )}
              >
                <span
                  aria-hidden
                  className={cx(
                    'absolute -left-4 top-2.5 h-6 w-1 rounded-r-full bg-accent transition-transform duration-300 ease-out',
                    active ? 'scale-y-100' : 'scale-y-0'
                  )}
                />
                <Icon className={cx('h-[18px] w-[18px] transition-colors', active ? 'text-accent-ink' : 'text-ink-3 group-hover:text-ink-2')} strokeWidth={2} />
                {label}
                {key === 'complaints' && openComplaints > 0 && <span className="ml-auto grid h-6 min-w-6 place-items-center rounded-full bg-danger-tint px-1.5 text-[0.75rem] font-bold text-danger">{openComplaints}</span>}
                {key === 'live' && live.active > 0 && <span className="ml-auto grid h-6 min-w-6 place-items-center rounded-full bg-ready-tint px-1.5 text-[0.75rem] font-bold text-ready">{live.active}</span>}
              </button>
            );
          })}
            </div>
          ))}
        </nav>

        <section aria-label="Right now" className="mt-3 rounded-sheet bg-surface p-4 shadow-card ring-1 ring-inset ring-line/70">
          <p className="flex items-center gap-2 text-xs font-semibold text-ink-2">
            <span className="live-dot h-2 w-2 rounded-full bg-ready" aria-hidden />
            Right now
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <dt className="text-xs text-ink-3">Active orders</dt>
              <dd className="mt-0.5 text-xl font-semibold tabular-nums text-ink">{live.active}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">Shops open</dt>
              <dd className="mt-0.5 text-xl font-semibold tabular-nums text-ink">
                {live.open}
                <span className="text-sm font-medium text-ink-3">/{live.shops}</span>
              </dd>
            </div>
          </dl>
          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-line pt-3">
            <Flag on={flags.paymentsEnabled} label={flags.paymentsEnabled ? 'Online payments' : 'Pay at counter'} />
            {flags.maintenance && <Flag on={false} danger label="Maintenance on" />}
          </div>
        </section>
        <button
          type="button"
          onClick={() => setLeaving(true)}
          className="mt-3 flex h-11 shrink-0 items-center gap-2 rounded-field px-3 text-sm font-medium text-ink-3 transition-colors hover:bg-surface hover:text-ink"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span className="truncate">Sign out {staff.email}</span>
        </button>
      </aside>

      <div className="ambient min-w-0 flex-1">
        <header data-print="hide" className="sticky top-0 z-header border-b border-line/70 bg-bg/75 backdrop-blur-xl">
          <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-3 px-4 py-3 sm:gap-6 sm:px-5 sm:py-4 lg:px-10">
            <div className="flex min-w-0 items-center gap-3">
              <span className="lg:hidden">
                <BrandMark size="sm" />
              </span>
              <div className="min-w-0">
                <h1 className="truncate font-display text-[1.625rem] font-extrabold leading-tight tracking-tight text-ink sm:text-[2.125rem]">{current.title ?? current.label}</h1>
                <p className="mt-0.5 hidden text-sm text-ink-3 sm:block">{current.blurb}</p>
              </div>
            </div>
            <button type="button" onClick={() => setMenu(true)} className="pressable relative inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-surface px-4 text-[0.9375rem] font-bold text-ink ring-1 ring-inset ring-line-strong lg:hidden">
              <Menu className="h-5 w-5" aria-hidden /> Menu
              {openComplaints > 0 && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-danger px-1.5 text-[0.75rem] font-bold text-white"><span className="sr-only">Open complaints: </span>{openComplaints}</span>}
            </button>
            <div className="hidden shrink-0 text-right lg:block">
              <p className="font-mono text-xl font-semibold tabular-nums tracking-tight text-ink">{timeFormat.format(now)}</p>
              <p className="text-xs text-ink-3">{dateFormat.format(now)}</p>
            </div>
          </div>
        </header>

        {flags.maintenance && (
          <div data-print="hide" className="mx-auto max-w-[1320px] px-5 pt-5 lg:px-10">
            <p role="status" className="rounded-card bg-danger-tint px-4 py-3 text-sm font-medium text-danger ring-1 ring-inset ring-danger/20">
              Maintenance mode is on. No shop can take new orders until it is switched off in Settings.
            </p>
          </div>
        )}

        <main key={current.key} className="enter-up mx-auto max-w-[1320px] px-4 py-6 sm:px-5 sm:py-7 lg:px-10">
          <Page />
        </main>
        <ActionToast />
      </div>

      <Sheet open={menu} onClose={() => setMenu(false)} title="Menu" description={`${staff.email ?? ''} · ${MASTER_LEVEL_LABEL[level]}`}>
        <nav aria-label="All pages" className="space-y-4 pb-4">
          {GROUPS.filter((g) => pages.some((p) => p.group === g)).map((group) => (
            <div key={group}>
              <p className="pb-1.5 text-[0.8125rem] font-bold text-ink-3">{group}</p>
              <div className="grid grid-cols-2 gap-2">
                {pages.filter((p) => p.group === group).map(({ key, label, icon: Icon }) => (
                  <button key={key} type="button" aria-current={current.key === key ? 'page' : undefined} onClick={() => go(key)} className={cx('pressable flex min-h-[52px] items-center gap-2.5 rounded-field px-3 text-left text-[0.9375rem] font-semibold ring-1 ring-inset', current.key === key ? 'bg-accent-tint text-accent-ink ring-accent-line' : 'bg-surface text-ink ring-line')}>
                    <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={2} aria-hidden />
                    {label}
                    {key === 'complaints' && openComplaints > 0 && <span className="ml-auto rounded-full bg-danger-tint px-2 text-[0.8125rem] font-bold text-danger">{openComplaints}</span>}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <Button
            variant="outline"
            size="lg"
            block
            icon={<LogOut className="h-4 w-4" />}
            onClick={() => {
              setMenu(false);
              // Sheets close through the browser's back stack: let this one finish before the next opens.
              setTimeout(() => setLeaving(true), 400);
            }}
          >
            Sign out
          </Button>
        </nav>
      </Sheet>
      <ConfirmSheet open={leaving} title="Sign out?" body={`${staff.email ?? 'You'} will need the password to come back in.`} yes="Sign out" no="Stay" onYes={() => void staffSignOut()} onClose={() => setLeaving(false)} />
    </div>
  );
}

function Flag({ on, label, danger }: { on: boolean; label: string; danger?: boolean }) {
  return (
    <span
      className={cx(
        'inline-flex h-6 items-center rounded-full px-2.5 text-xs font-semibold',
        danger ? 'bg-danger-tint text-danger' : on ? 'bg-ready-tint text-ready' : 'bg-prep-tint text-prep'
      )}
    >
      {label}
    </span>
  );
}
