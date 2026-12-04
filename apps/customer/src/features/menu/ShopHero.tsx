import { useEffect, useRef, type ReactNode } from 'react';
import { isOpenAt, type Vendor, type VendorMenu } from '@foodcourt/shared';
import { cleanLabel, prefersReducedMotion } from '../../lib/format';
import { Glyph, type Tone } from './tones';

interface ShopHeroProps {
  vendor: Vendor | undefined;
  menu: VendorMenu | undefined;
  tones: Tone[];
  /** The brand and account row sits on the band too. */
  top: ReactNode;
}

const clock = (hhmm: string): string => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, '0')} ${suffix}` : `${h12} ${suffix}`;
};

/** "Breakfast, dosa and rice & biryani" from the first three sections. */
function servesLine(menu: VendorMenu | undefined): string {
  const names = (menu?.categories ?? []).slice(0, 3).map((c) => cleanLabel(c.name).toLowerCase());
  if (names.length === 0) return 'Order here and collect at the counter.';
  const list = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  const more = (menu?.categories.length ?? 0) > 3 ? ' and more' : '';
  return `${list.charAt(0).toUpperCase()}${list.slice(1)}${more}. Order here, collect at the counter.`;
}

/**
 * The shop's band: its name large on turmeric, a few facts as pills, and a picture. Taamara (lotus in
 * Sanskrit) gets a lotus that blooms once; other shops get their first sections' glyphs stacked.
 */
export function ShopHero({ vendor, menu, tones, top }: ShopHeroProps) {
  const open = vendor ? vendor.acceptingOrders && isOpenAt(vendor.hours) : false;
  const allVeg = Boolean(menu?.categories.length) && (menu?.categories ?? []).every((c) => c.items.every((i) => i.veg));
  const lotus = /taamara|lotus|kamal/i.test(vendor?.name ?? '');

  return (
    <div className="shop-hero">
      {top}
      <div className="mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)_auto] items-end gap-2 px-4 pb-6 pt-3">
        <div className="min-w-0">
          <h1 className="font-display text-[clamp(48px,13vw,84px)] font-extrabold leading-[0.95] text-[#2a1b00] [overflow-wrap:anywhere]">
            {vendor?.name ?? ' '}
          </h1>
          <p className="mt-2 max-w-[32ch] text-base text-[#3d2c06]">{servesLine(menu)}</p>
          {vendor && (
            <div className="mt-3.5 flex flex-wrap gap-2">
              <span className="hero-pill">
                <i className={open ? 'live-dot' : 'live-dot is-off'} aria-hidden />
                {open ? `Open till ${clock(vendor.hours.close)}` : vendor.acceptingOrders ? `Opens ${clock(vendor.hours.open)}` : 'Not taking orders'}
              </span>
              <span className="hero-pill">About {vendor.defaultPrepMin} min</span>
              {allVeg && <span className="hero-pill">100% veg</span>}
            </div>
          )}
        </div>
        {lotus ? <Lotus /> : <GlyphStack tones={tones} />}
      </div>
    </div>
  );
}

function GlyphStack({ tones }: { tones: Tone[] }) {
  const picks = tones.slice(0, 3);
  if (picks.length === 0) return null;
  return (
    <div aria-hidden className="relative mb-1 h-28 w-28 shrink-0 sm:h-36 sm:w-36">
      {picks.map((tone, i) => (
        <span
          key={i}
          className="absolute grid h-16 w-16 place-items-center rounded-[20px] bg-white shadow-thumb sm:h-20 sm:w-20"
          style={{ color: tone.c, left: `${[0, 38, 14][i]}%`, top: `${[4, 22, 52][i]}%`, transform: `rotate(${[-10, 8, -4][i]}deg)` }}
        >
          <Glyph name={tone.glyph} className="h-11 w-11 sm:h-14 sm:w-14" />
        </span>
      ))}
    </div>
  );
}

const PETAL = 'M0 0C-19-24-15-62 0-84C15-62 19-24 0 0Z';
const BACK = [-66, -33, 0, 33, 66];
const FRONT = [-42, -14, 14, 42];

function Lotus() {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (prefersReducedMotion()) return;
    ref.current?.querySelectorAll<SVGPathElement>('[data-a]').forEach((p, i) => {
      const end = `rotate(${p.dataset.a}deg) scale(${p.dataset.s})`;
      p.animate([{ transform: 'rotate(0deg) scale(0.3)', opacity: 0 }, { transform: end, opacity: 1 }], {
        duration: 900,
        delay: 120 + i * 55,
        easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
        fill: 'backwards',
      });
    });
  }, []);
  const petal = (a: number, s: number, fill: string, key: string, extra?: { stroke: string; strokeWidth: number }) => (
    <path key={key} data-a={a} data-s={s} d={PETAL} fill={fill} style={{ transform: `rotate(${a}deg) scale(${s})`, transformOrigin: '0 0' }} {...extra} />
  );
  return (
    <svg ref={ref} viewBox="0 0 220 170" aria-hidden className="-mb-7 -mr-2 h-auto w-[clamp(140px,34vw,280px)] shrink-0">
      <defs>
        <linearGradient id="lotus-pk" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#ff7a3d" />
          <stop offset="1" stopColor="#ff3d7f" />
        </linearGradient>
        <linearGradient id="lotus-or" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#ffb000" />
          <stop offset="1" stopColor="#ff5a36" />
        </linearGradient>
      </defs>
      <path d="M10 150c40-26 70-20 100-8 30-12 60-18 100 8-40 14-160 14-200 0z" fill="#2f9e44" />
      <path d="M110 142c-30-10-56-12-86 2" stroke="#7bd389" strokeWidth="3" fill="none" strokeLinecap="round" />
      <g transform="translate(110 138)">
        {BACK.map((a) => petal(a, 1, 'url(#lotus-pk)', `b${a}`))}
        {FRONT.map((a) => petal(a, 0.82, 'url(#lotus-or)', `f${a}`))}
        {petal(0, 0.7, '#ffd84d', 'c', { stroke: '#ff9f1a', strokeWidth: 2 })}
      </g>
    </svg>
  );
}
