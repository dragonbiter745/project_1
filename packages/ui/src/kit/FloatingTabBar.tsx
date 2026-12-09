import { useEffect, useRef, useState, type ComponentType } from 'react';
import { cx } from './utils';
import { haptic, useHideOnScroll, useNavHidden } from './navChrome';

export interface FloatingTab {
  key: string;
  label: string;
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
  /** A number, or true for a dot. Gone when 0 or false. */
  badge?: number | boolean;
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

/**
 * The phone's tab bar as a floating, frosted pill: it tucks away while you scroll down and comes back when you scroll
 * up, a pill slides to the tab you pick, the icon pops, the phone gives a light tap, and holding a tab opens its
 * shortcuts. Tapping the tab you are already on is left to the caller (scroll to top, then back to the root).
 */
export function FloatingTabBar({ tabs, active, onSelect, label, hideOnScroll = true, suppressed = false, className }: Props) {
  useHideOnScroll(hideOnScroll);
  const scrollHidden = useNavHidden();
  const hidden = scrollHidden || suppressed;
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

  const pop = (el: Element | null) => {
    if (!el || reduced()) return;
    el.animate([{ transform: 'scale(1)' }, { transform: 'scale(0.78)', offset: 0.25 }, { transform: 'scale(1.18)', offset: 0.6 }, { transform: 'scale(1)' }], { duration: 360, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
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
      data-hidden={hidden}
      className={cx(
        'pointer-events-none fixed inset-x-0 bottom-0 z-float flex justify-center px-4 pb-[max(12px,env(safe-area-inset-bottom))] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] data-[hidden=true]:translate-y-[calc(100%+16px)] data-[hidden=true]:opacity-0 motion-reduce:transition-none',
        className
      )}
    >
      <div className="pointer-events-auto relative w-full max-w-[380px]">
        {menu && (
          <ul role="menu" aria-label={`${tabs.find((t) => t.key === menu)?.label} shortcuts`} className="absolute bottom-[calc(100%+10px)] right-0 min-w-[200px] overflow-hidden rounded-2xl bg-ink p-1.5 text-white shadow-float">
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
                  className="pressable block h-11 w-full rounded-xl px-3.5 text-left text-[14.5px] font-bold hover:bg-white/10"
                >
                  {s.label}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="relative flex h-[62px] items-center rounded-full bg-white/80 p-1.5 shadow-[0_10px_30px_-8px_rgb(28_20_16/0.35)] ring-1 ring-inset ring-black/5 backdrop-blur-xl backdrop-saturate-150">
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
                  pop(e.currentTarget.querySelector('[data-icon]'));
                  onSelect(tab.key);
                }}
                className={cx('pressable relative z-10 flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[10.5px] font-extrabold tracking-wide transition-colors duration-200', on ? 'text-white' : 'text-ink-2')}
              >
                <span data-icon className="relative">
                  <Icon className="h-[22px] w-[22px]" strokeWidth={on ? 2.4 : 2} />
                  {tab.badge ? (
                    <span
                      key={typeof tab.badge === 'number' ? tab.badge : 'dot'}
                      className={cx(
                        'tick absolute -right-2.5 -top-1.5 grid place-items-center rounded-full bg-accent text-[10px] font-extrabold text-ink ring-2',
                        on ? 'ring-ink' : 'ring-white',
                        typeof tab.badge === 'number' ? 'h-[17px] min-w-[17px] px-1' : 'h-2.5 w-2.5'
                      )}
                    >
                      {typeof tab.badge === 'number' ? tab.badge : null}
                    </span>
                  ) : null}
                </span>
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
