/**
 * Format daily vendor token e.g. RM-042
 */
export function formatVendorToken(vendorCode: string, sequenceNumber: number): string {
  const padded = String(sequenceNumber).padStart(3, '0');
  return `${vendorCode.toUpperCase()}-${padded}`;
}

/**
 * Format customer daily sequence e.g. #042
 */
export function formatDailyCustomerNo(dailyNo: number): string {
  return `#${String(dailyNo).padStart(3, '0')}`;
}

/**
 * Get dateKey in IST timezone (Asia/Kolkata) - YYYY-MM-DD
 */
export function getIstDateKey(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date); // outputs YYYY-MM-DD
}

/** Minutes since midnight in IST (a fixed UTC+5:30; India has no daylight saving). */
export function istMinutesOfDay(date: Date = new Date()): number {
  return Math.floor((date.getTime() + 330 * 60_000) / 60_000) % 1440;
}

const clockMinutes = (s: string | undefined): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s ?? '');
  if (!m) return null;
  const v = Number(m[1]) * 60 + Number(m[2]);
  return Number(m[2]) < 60 && v <= 1440 ? v : null;
};

type Hours = { open?: string; close?: string; week?: Partial<Record<string, { open?: string; close?: string } | null>>; holidays?: string[] };

const DAY_MS = 86_400_000;
/** 0 = Sunday, in India time. */
export const istWeekday = (date: Date = new Date()): number => new Date(date.getTime() + 330 * 60_000).getUTCDay();

/** The opening and closing time that apply on one day; null when the shop is closed that day. */
export function hoursOn(hours: Hours | undefined | null, date: Date): { open?: string; close?: string } | null {
  if (!hours) return {};
  if (Array.isArray(hours.holidays) && hours.holidays.includes(getIstDateKey(date))) return null;
  const day = hours.week?.[String(istWeekday(date))];
  return day === undefined ? hours : day;
}

/**
 * Is a shop open at this moment, by its saved hours ("HH:MM", IST), weekly days off and holidays? Hours that
 * cross midnight (18:00 to 02:00) work, and belong to the day they started. A shop with no hours saved,
 * unreadable hours, or the same opening and closing time is treated as always open: bad data must never close a shop.
 */
export function isOpenAt(hours: Hours | undefined | null, date: Date = new Date()): boolean {
  const now = istMinutesOfDay(date);
  // Still inside a shift that began yesterday evening.
  const before = hoursOn(hours, new Date(date.getTime() - DAY_MS));
  const bo = clockMinutes(before?.open);
  const bc = clockMinutes(before?.close);
  if (bo !== null && bc !== null && bo > bc && now < bc) return true;
  const today = hoursOn(hours, date);
  if (!today) return false;
  const open = clockMinutes(today.open);
  const close = clockMinutes(today.close);
  if (open === null || close === null || open === close) return true;
  return open < close ? now >= open && now < close : now >= open;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const clock12 = (s: string): string => {
  const m = clockMinutes(s) ?? 0;
  const h = Math.floor(m / 60) % 24;
  return `${h % 12 || 12}${m % 60 ? `:${String(m % 60).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`;
};

/** When a closed shop opens next, in words: "at 9 am", "tomorrow at 9 am", "on Monday at 9 am". Null when unknown. */
export function nextOpening(hours: Hours | undefined | null, date: Date = new Date()): string | null {
  if (isOpenAt(hours, date)) return null;
  for (let i = 0; i < 14; i++) {
    const at = new Date(date.getTime() + i * DAY_MS);
    const day = hoursOn(hours, at);
    const open = clockMinutes(day?.open);
    if (!day || open === null) continue;
    if (i === 0 && istMinutesOfDay(date) >= open) continue;
    const when = i === 0 ? '' : i === 1 ? 'tomorrow ' : i < 7 ? `on ${WEEKDAYS[istWeekday(at)]} ` : `on ${getIstDateKey(at).split('-').reverse().join('/')} `;
    return `${when}at ${clock12(day.open!)}`;
  }
  return null;
}
