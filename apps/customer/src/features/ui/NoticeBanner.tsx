import { useEffect, useState } from 'react';
import { TriangleAlert, X } from 'lucide-react';
import { jsonEqual, useLocal } from '../../lib/store';
import { t } from '../../lib/i18n';

const KEY = 'qrave.noticeRead';
const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

/** The court manager's urgent notice ("The court is closed today"). It goes when it ends, is taken back, or is read. */
export function NoticeBanner() {
  const notice = useLocal((s) => s.notice ?? null, jsonEqual);
  const [done, setDone] = useState(read);
  const [, tick] = useState(0);
  const until = notice?.until ?? 0;
  useEffect(() => {
    const left = until - Date.now();
    if (left <= 0) return;
    // Longer than a browser timer can count: nobody keeps the page open that long.
    const timer = setTimeout(() => tick((n) => n + 1), Math.min(left + 500, 86_400_000));
    return () => clearTimeout(timer);
  }, [until]);
  const showing = notice && notice.id !== done && until > Date.now();
  const close = () => {
    if (!notice) return;
    try {
      localStorage.setItem(KEY, notice.id);
    } catch {
      // storage blocked: closed for this visit
    }
    setDone(notice.id);
  };
  // The region is always there, so a notice that arrives while someone is reading the menu is spoken.
  return (
    <div role="alert">
      {showing && (
        <div className="flex items-start gap-3 bg-ink px-4 py-3 text-white">
          <TriangleAlert className="mt-0.5 h-6 w-6 shrink-0 text-accent" strokeWidth={2.2} aria-hidden />
          <p className="min-w-0 flex-1 text-[0.9375rem] leading-snug [overflow-wrap:anywhere]">
            <b className="block text-[1rem]">{notice.title}</b>
            {notice.body}
          </p>
          <button type="button" onClick={close} aria-label={t('Close this notice')} className="pressable -my-1 grid h-11 w-11 shrink-0 place-items-center rounded-full">
            <X className="h-5 w-5" strokeWidth={2.2} />
          </button>
        </div>
      )}
    </div>
  );
}
