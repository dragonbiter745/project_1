import { useEffect, useRef, useState, type ComponentType } from 'react';
import { cx } from './utils';
import { haptic, useHideOnScroll, useNavHidden } from './navChrome';

export interface FloatingTab {
  key: string;
  label: string;
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
  /** A number, or true for a dot. Gone when 0 or false. */
  badge?: number | boolean;
  /** How the icon moves when the tab is picked. */
  motion?: 'bounce' | 'swing' | 'wiggle' | 'print';
  /** Hold the tab for a menu of shortcuts. */
  shortcuts?: Array<{ label: string; run: () => void }>;
}

interface Props {
  tabs: FloatingTab[];
  /** The key of the current tab; none when the page is not one of the tabs (the pill then shows no highlight). */
  active: string | null;
  onSelect: (key: string) => void;
  label: string;
  /** Hide on scroll down, show on scroll up. Off where the bar must always be there. */
  hideOnScroll?: boolean;
  /** Tucked away whatever the scroll (a full-screen flow such as search or checkout is open). */
  suppressed?: boolean;
  className?: string;
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)';

// Each icon moves in its own way, then a soft ring spreads from it.
const MOTIONS: Record<NonNullable<FloatingTab['motion']>, Keyframe[]> = {
  bounce: [
    { transform: 'translateY(0) scale(1)' },
    { transform: 'translateY(3px) scale(0.86, 1.1)', offset: 0.2 },
    { transform: 'translateY(-7px) scale(1.12, 0.94)', offset: 0.5 },
    { transform: 'translateY(0) scale(1)' },
  ],
  swing: [
    { transform: 'rotate(0) scale(1)' },
    { transform: 'rotate(-16deg) scale(1.12)', offset: 0.3 },
    { transform: 'rotate(11deg) scale(1.08)', offset: 0.6 },
    { transform: 'rotate(0) scale(1)' },
  ],
  wiggle: [
    { transform: 'scale(1) rotate(0)' },
    { transform: 'scale(1.28) rotate(-24deg)', offset: 0.35 },
    { transform: 'scale(1.08) rotate(8deg)', offset: 0.7 },
    { transform: 'scale(1) rotate(0)' },
  ],
  print: [
    { transform: 'translateY(0) scaleY(1)', transformOrigin: 'top' },
    { transform: 'translateY(-3px) scaleY(0.82)', transformOrigin: 'top', offset: 0.25 },
    { transform: 'translateY(2px) scaleY(1.16)', transformOrigin: 'top', offset: 0.6 },
    { transform: 'translateY(0) scaleY(1)', transformOrigin: 'top' },
  ],
};

/**
 * The phone's tab bar as a floating, frosted pill. While you scroll down it shrinks into a small pill (icons only) and
 * grows back when you scroll up. A dark pill slides to the tab you pick, the icon plays its own little animation with
 * a ring spreading out, the phone gives a light tap, and holding a tab opens its shortcuts. Tapping the tab you are
 * already on is left to the caller (scroll to top, then back to the root).
 */
export function FloatingTabBar({ tabs, active, onSelect, label, hideOnScroll = true, suppressed = false, className }: Props) {
  useHideOnScroll(hideOnScroll);
  const compact = useNavHidden();
  const [menu, setMenu] = useState<string | null>(null);
  const press = useRef<{ key: string; timer: ReturnType<typeof setTimeout>; long: boolean } | null>(null);
  const index = tabs.findIndex((t) => t.key === active);

  // The shortcut menu closes on any outside tap.
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener('pointerdown', close, { once: true, capture: true });
    return () => window.removeEventListener('pointerdown', close, { capture: true });
  }, [menu]);

  const play = (button: HTMLElement, motion: FloatingTab['motion'] = 'bounce') => {
    if (reduced()) return;
    button.querySelector('[data-glyph]')?.animate(MOTIONS[motion], { duration: 520, easing: EASE });
    button.querySelector('[data-ring]')?.animate([{ transform: 'scale(0.3)', opacity: 0.55 }, { transform: 'scale(2.1)', opacity: 0 }], { duration: 620, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
  };

  const start = (tab: FloatingTab) => {
    if (!tab.shortcuts?.length) return;
    const timer = setTimeout(() => {
      if (press.current) press.current.long = true;
      haptic(16);
      setMenu(tab.key);
    }, 450);
    press.current = { key: tab.key, timer, long: false };
  };
  const end = () => {
    if (press.current) clearTimeout(press.current.timer);
  };

  return (
    <nav
      aria-label={label}
      aria-hidden={suppressed || undefined}
      inert={suppressed || undefined}
      data-hidden={suppressed}
      data-compact={compact}
      className={cx(
        'pointer-events-none fixed inset-x-0 bottom-0 z-float flex justify-center px-4 pb-[max(12px,env(safe-area-inset-bottom))] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] data-[hidden=true]:translate-y-[calc(100%+16px)] data-[hidden=true]:opacity-0 motion-reduce:transition-none',
        className
      )}
    >
      <div className="pointer-events-auto relative w-full transition-[max-width] duration-[380ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none" style={{ maxWidth: compact ? 232 : 380 }}>
        {menu && (
          <ul role="menu" aria-label={tabs.find((t) => t.key === menu)?.label} className="nav-pop absolute bottom-[calc(100%+12px)] right-0 min-w-[220px] origin-bottom-right overflow-hidden rounded-[22px] bg-ink/95 p-1.5 text-white shadow-float backdrop-blur-xl">
            {tabs.find((t) => t.key === menu)?.shortcuts?.map((s) => (
              <li key={s.label} role="none">
                <button
                  role="menuitem"
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    setMenu(null);
                    haptic(8);
                    s.run();
                  }}
                  className="pressable block min-h-11 w-full rounded-xl px-3.5 text-left text-[0.9062rem] font-bold hover:bg-white/10"
                >
                  {s.label}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div
          className="relative flex items-center rounded-full bg-white/80 p-1.5 shadow-[0_10px_30px_-8px_rgb(28_20_16/0.35)] ring-1 ring-inset ring-black/5 backdrop-blur-xl backdrop-saturate-150 transition-[height] duration-[380ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
          style={{ height: compact ? 48 : 'max(62px, 3.7rem)' }}
        >
          {index >= 0 && (
            <span
              aria-hidden
              className="absolute inset-y-1.5 left-1.5 rounded-full bg-ink transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
              style={{ width: `calc((100% - 12px) / ${tabs.length})`, transform: `translateX(${index * 100}%)` }}
            />
          )}
          {tabs.map((tab) => {
            const on = tab.key === active;
            const Icon = tab.icon;
            return (
              <button
                key={tab.key}
                type="button"
                aria-current={on ? 'page' : undefined}
                aria-haspopup={tab.shortcuts?.length ? 'menu' : undefined}
                onPointerDown={() => start(tab)}
                onPointerUp={end}
                onPointerLeave={end}
                onPointerCancel={end}
                onContextMenu={(e) => tab.shortcuts?.length && e.preventDefault()}
                onClick={(e) => {
                  if (press.current?.long) {
                    press.current.long = false;
                    return;
                  }
                  haptic();
                  play(e.currentTarget, tab.motion);
                  onSelect(tab.key);
                }}
                className={cx('pressable relative z-10 flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-full text-[min(0.75rem,3.5vw)] font-extrabold transition-colors duration-200', on ? 'text-white' : 'text-ink-2')}
              >
                <span data-icon className="relative">
                  <span data-ring aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 -ml-[17px] -mt-[17px] h-[34px] w-[34px] rounded-full bg-accent opacity-0" />
                  <span data-glyph className="block">
                    <Icon className="h-[22px] w-[22px]" strokeWidth={on ? 2.4 : 2} />
                  </span>
                  {tab.badge ? (
                    <span
                      key={typeof tab.badge === 'number' ? tab.badge : 'dot'}
                      className={cx(
                        'tick absolute -right-2.5 -top-1.5 grid place-items-center rounded-full bg-accent text-[0.75rem] font-extrabold text-ink ring-2',
                        on ? 'ring-ink' : 'ring-white',
                        typeof tab.badge === 'number' ? 'h-[17px] min-w-[17px] px-1' : 'h-2.5 w-2.5'
                      )}
                    >
                      {typeof tab.badge === 'number' ? tab.badge : null}
                    </span>
                  ) : null}
                </span>
                <span
                  className="block overflow-hidden transition-[max-height,opacity] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
                  style={{ maxHeight: compact ? 0 : '1.1rem', opacity: compact ? 0 : 1 }}
                >
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
