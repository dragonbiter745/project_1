import { useState } from 'react';
import { type Vendor } from '@foodcourt/shared';
import { Sheet } from '@foodcourt/ui';
import { cx } from '../../lib/format';
import { t } from '../../lib/i18n';
import { shopLine, shopState } from '../../lib/shop';
import { useLocal } from '../../lib/store';

/**
 * Shops joining the court soon. Names only, kept in the app's own list: nothing about these shops is read
 * from the database, and none of them can take orders. Remove a name here once its shop goes live (it then
 * arrives from the catalog like Taamara).
 */
export const COMING_SOON: ReadonlyArray<{ mono: string; name: string }> = [
  { mono: 'RM', name: 'Roll Me' },
  { mono: 'SV', name: 'Siddi Vinayaka Garden' },
  { mono: 'B', name: 'Basil' },
  { mono: 'YF', name: 'Yash Fruit Juice & Icecream Corner' },
  { mono: 'SC', name: 'Sweet Cravings' },
];

interface CourtShopsProps {
  vendors: Vendor[];
  activeId?: string;
  onPick: (vendorId: string) => void;
}

/** "Shops at the court": the live shops first, then the ones coming soon. */
export function CourtShops({ vendors, activeId, onPick }: CourtShopsProps) {
  const live = new Set(vendors.map((v) => v.name.trim().toLowerCase()));
  const soon = COMING_SOON.filter((s) => !live.has(s.name.toLowerCase()));
  const [opened, setOpened] = useState<string | null>(null);
  const maintenance = useLocal((s) => s.config.flags.maintenance);
  const isOpen = (v: Vendor) => shopState(v, maintenance) === 'open';
  const open = vendors.filter(isOpen).length;

  // Nothing until the catalogue arrives: otherwise a shop that is already live reads "Coming soon" for a moment.
  if (vendors.length === 0) return null;

  return (
    <section aria-labelledby="court-shops" className="mt-7">
      <div className="flex items-baseline justify-between gap-3 px-4">
        <h2 id="court-shops" className="font-display text-[1.375rem] leading-tight text-ink">
          {t('Shops at the court')}
        </h2>
        <span className="text-[0.8125rem] font-semibold text-ink-3">
          {t('{n} open', { n: open })}{soon.length > 0 ? ` · ${t('{n} coming soon', { n: soon.length })}` : ''}
        </span>
      </div>
      <div className="mt-3 flex gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:grid md:grid-cols-[repeat(auto-fill,minmax(170px,1fr))] md:overflow-visible [&::-webkit-scrollbar]:hidden">
        {vendors.map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => onPick(v.id)}
            aria-current={v.id === activeId ? 'page' : undefined}
            className={cx(
              'pressable flex w-[156px] shrink-0 flex-col gap-2.5 rounded-[20px] bg-surface p-3 text-left md:w-auto',
              isOpen(v) ? 'ring-[1.5px] ring-inset ring-ready' : 'ring-1 ring-inset ring-line'
            )}
          >
            {v.logoUrl ? (
              <img src={v.logoUrl} alt="" className="h-[52px] w-[52px] rounded-full object-cover" />
            ) : (
              <span className="grid h-[52px] w-[52px] place-items-center rounded-full bg-surface-2 font-display text-lg text-ink-3">{v.name.slice(0, 1)}</span>
            )}
            <span className="block text-[0.9375rem] font-extrabold leading-tight text-ink">{v.name}</span>
            <span
              className={cx(
                'inline-flex min-h-7 items-center gap-1.5 self-start rounded-[14px] px-2.5 py-1 text-[0.8125rem] font-extrabold leading-tight',
                isOpen(v) ? 'bg-ready-tint text-ready' : 'bg-prep-tint text-prep'
              )}
            >
              {isOpen(v) && <span className="h-[7px] w-[7px] rounded-full bg-ready" aria-hidden />}
              {shopLine(v, maintenance)}
            </span>
          </button>
        ))}
        {soon.map((s) => (
          <button
            key={s.name}
            type="button"
            onClick={() => setOpened(s.name)}
            className="pressable flex w-[156px] shrink-0 flex-col gap-2.5 rounded-[20px] border-[1.5px] border-dashed border-line-strong bg-surface-2/60 p-3 text-left md:w-auto"
          >
            <span aria-hidden className="grid h-[52px] w-[52px] place-items-center rounded-full bg-line font-display text-lg text-ink-3">
              {s.mono}
            </span>
            <span className="block min-h-[36px] text-[0.9375rem] font-extrabold leading-tight text-ink-2">{s.name}</span>
            <span className="inline-flex min-h-7 items-center self-start rounded-full bg-surface px-2.5 text-[0.8125rem] font-extrabold text-ink-2 ring-1 ring-inset ring-line-strong">
              {t('Coming soon')}
            </span>
          </button>
        ))}
      </div>
      <Sheet open={opened !== null} onClose={() => setOpened(null)} title={opened ?? ''} description={t('Coming soon')}>
        {opened && (
          <div className="pb-2">
            <div className="rounded-[26px] border-[1.5px] border-dashed border-line-strong bg-surface-2/60 px-5 py-7 text-center">
              <span aria-hidden className="mx-auto grid h-24 w-24 place-items-center rounded-full bg-line font-display text-[2.125rem] font-extrabold text-ink-2">
                {soon.find((x) => x.name === opened)?.mono}
              </span>
              <p className="mx-auto mt-4 inline-block rounded-full border border-line bg-surface px-4 py-1.5 text-[0.8125rem] font-extrabold text-accent-ink">{t('Coming soon')}</p>
              <h3 className="mt-3 font-display text-[1.75rem] font-extrabold leading-tight text-ink">{opened}</h3>
              <p className="mx-auto mt-2 max-w-[30ch] text-[0.9375rem] leading-relaxed text-ink-2">
                {t("This shop is joining Qrave. Its menu isn't here yet, so you can't order from it for now.")}
              </p>
            </div>
            {vendors.filter(isOpen).slice(0, 1).map((v) => (
              <div key={v.id} className="mt-5">
                <h4 className="mb-2.5 text-[1.0625rem] font-extrabold text-ink">{t('Hungry now?')}</h4>
                <div className="flex items-center gap-3 rounded-[18px] border-[1.5px] border-ready bg-surface p-3">
                  {v.logoUrl ? <img src={v.logoUrl} alt="" className="h-14 w-14 rounded-full object-cover" /> : <span className="grid h-14 w-14 place-items-center rounded-full bg-surface-2 font-display text-xl text-ink-3">{v.name.slice(0, 1)}</span>}
                  <div className="min-w-0 flex-1">
                    <p className="text-[1rem] font-extrabold text-ink">{v.name}</p>
                    <p className="text-[0.8125rem] text-ink-3">{t('Ready in about {n} min', { n: v.defaultPrepMin })}</p>
                  </div>
                  <button type="button" onClick={() => { setOpened(null); onPick(v.id); }} className="pressable h-12 rounded-[12px] bg-accent px-5 text-[0.9375rem] font-extrabold text-ink">
                    {t('Order')}
                  </button>
                </div>
              </div>
            ))}
            {soon.length > 1 && (
              <>
                <h4 className="mb-2.5 mt-5 text-[1.0625rem] font-extrabold text-ink">{t('Also coming soon')}</h4>
                <div className="flex flex-wrap gap-2">
                  {soon.filter((x) => x.name !== opened).map((x) => (
                    <button key={x.name} type="button" onClick={() => setOpened(x.name)} className="pressable flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface py-1.5 pl-1.5 pr-4 text-[0.875rem] font-bold text-ink">
                      <span aria-hidden className="grid h-8 w-8 place-items-center rounded-full bg-surface-2 text-[0.75rem] font-extrabold text-ink-2">{x.mono}</span>
                      {x.name}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </Sheet>
    </section>
  );
}
