import { hoursOn, isOpenAt, nextOpening, type Vendor } from '@foodcourt/shared';
import { t, useLang } from './i18n';

const time = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
export const clockTime = (ms: number): string => time.format(ms);

const clock = (hhmm: string): string => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h % 24 >= 12 ? 'pm' : 'am'}`;
};

/** "tomorrow at 9 am" and "on Monday at 9 am", in the diner's language. */
function whenWords(s: string): string {
  if (useLang.getState().lang === 'en') return s;
  const m = /^(?:(tomorrow) |on (\w+) )?at (.+)$/.exec(s);
  if (!m) return s;
  const at = m[3]!;
  return m[1] ? t('tomorrow at {time}', { time: at }) : m[2] ? t('on {day} at {time}', { day: t(m[2]), time: at }) : t('at {time}', { time: at });
}

/** When a closed shop opens next, in words; null when it is open or nobody knows. */
export const opensAt = (vendor: Pick<Vendor, 'hours'>): string | null => {
  const s = nextOpening(vendor.hours);
  return s ? whenWords(s) : null;
};

export type ShopState = 'open' | 'closed' | 'paused';
export const shopState = (v: Pick<Vendor, 'acceptingOrders' | 'hours'>, maintenance = false): ShopState => (maintenance || !v.acceptingOrders ? 'paused' : isOpenAt(v.hours) ? 'open' : 'closed');

/** One line about a shop, true at this moment: "Open till 8 pm", "Opens tomorrow at 9 am", "Back at about 1:20 pm". */
export function shopLine(v: Pick<Vendor, 'acceptingOrders' | 'hours' | 'pausedUntil'>, maintenance = false): string {
  const state = shopState(v, maintenance);
  if (state === 'open') {
    const close = hoursOn(v.hours, new Date())?.close;
    return close && close !== hoursOn(v.hours, new Date())?.open ? t('Open till {time}', { time: clock(close) }) : t('Open now');
  }
  const next = opensAt(v);
  if (next) return t('Opens {when}', { when: next });
  const back = v.pausedUntil ? Date.parse(v.pausedUntil) : 0;
  if (state === 'paused' && !maintenance && back > Date.now()) return t('Back at about {time}', { time: clockTime(back) });
  return state === 'closed' ? t('Closed now') : t('Not taking orders right now');
}

/** "Today", "Yesterday", "Monday", then "12 Dec", in the diner's language. */
export function dayWord(ms: number): string {
  const day = (x: number) => Math.floor((x + 19_800_000) / 86_400_000);
  const ago = day(Date.now()) - day(ms);
  if (ago <= 0) return t('Today');
  if (ago === 1) return t('Yesterday');
  return new Intl.DateTimeFormat(`${useLang.getState().lang}-IN`, { timeZone: 'Asia/Kolkata', ...(ago < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'short' }) }).format(ms);
}
