import { Component, Suspense, lazy, useEffect, useRef, type ReactNode } from 'react';
import { useUi } from '../../store/ui';
import { HeroOverlay } from './HeroOverlay';
import { Hud } from './Hud';
import { Loader } from './Loader';

/** The headline, fonts and buttons go first; the 3D starts once the browser has a quiet moment. */
const quietMoment = () =>
  new Promise<void>((resolve) => {
    if ('requestIdleCallback' in window) window.requestIdleCallback(() => resolve(), { timeout: 1200 });
    else setTimeout(resolve, 250);
  });

const World = lazy(() => quietMoment().then(() => import('../../scene/World')));

function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Any crash inside the 3D scene leaves the rest of the page working. */
class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    console.error('3D scene failed', error);
    useUi.setState({ sceneFailed: true, explore: false });
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

function Backdrop() {
  return (
    <div className="field-saffron absolute inset-0">
      <div className="dot-grid absolute inset-0 opacity-60" />
      <div className="absolute -right-24 top-1/4 h-[520px] w-[520px] rounded-full bg-[radial-gradient(circle,rgb(185_92_60/0.16),transparent_65%)]" />
    </div>
  );
}

export function Hero() {
  const explore = useUi((s) => s.explore);
  const ready = useUi((s) => s.sceneReady);
  const failed = useUi((s) => s.sceneFailed);
  const onTap = useUi((s) => s.sceneOnTap);
  const section = useRef<HTMLElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  const load = !failed && (!onTap || explore);

  useEffect(() => {
    if (!webglAvailable()) useUi.setState({ sceneFailed: true });
  }, []);

  // Pause the 3D while the hero is scrolled out of view.
  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => useUi.setState({ heroVisible: Boolean(e?.isIntersecting) }), { threshold: 0.02 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Once asked for, it stays: leaving the 3D view does not throw the download away.
  useEffect(() => {
    if (explore) useUi.setState({ sceneOnTap: false });
  }, [explore]);

  // The 3D view covers the page, so keyboard and screen reader move into it and come back out after.
  useEffect(() => {
    if (!explore) return;
    // The button that opened it is gone by now and comes back with the headline, so remember which one it was.
    const opener = useUi.getState().orderOpen ? 'order' : 'explore';
    pane.current?.focus({ preventScroll: true });
    return () => {
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-opens3d="${opener}"]`)?.focus({ preventScroll: true }));
    };
  }, [explore]);

  useEffect(() => {
    if (!explore) return;
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const s = useUi.getState();
      if (s.selection) s.select(null);
      else s.set({ explore: false, cameraMode: 'orbit', orderOpen: false, dataOpen: false });
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.documentElement.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [explore]);

  return (
    <section ref={section} id="live" aria-label="Welcome" className="relative h-[100svh] min-h-[600px] w-full">
      <div
        ref={pane}
        tabIndex={-1}
        {...(explore ? { role: 'dialog', 'aria-modal': true, 'aria-label': '3D preview of the food court. Drag to look around, or use the Order and Live data panels.' } : {})}
        className={explore ? 'fixed inset-0 z-50 bg-[#d6dee4]' : 'absolute inset-0 overflow-hidden bg-[#d6dee4]'}
        style={{ outline: 'none' }}
      >
        {!load ? (
          <Backdrop />
        ) : (
          <div role="img" aria-label="Moving 3D picture of the food court: shop counters, tables and people. It is a demo, not live orders." className="absolute inset-0">
            <SceneBoundary>
              <Suspense fallback={null}>
                <World />
              </Suspense>
            </SceneBoundary>
          </div>
        )}
        {load && !ready && (
          <>
            <Backdrop />
            <Loader />
          </>
        )}
        {explore && !failed ? <Hud /> : <HeroOverlay />}
      </div>
    </section>
  );
}
