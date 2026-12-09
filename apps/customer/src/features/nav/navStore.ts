import { create } from 'zustand';

/** Where on a shop's page to land: a section, a meal tab, or only dishes under a price. */
export interface ShopTarget {
  vendorId?: string;
  section?: string;
  underPaise?: number;
}
export type Page = { name: 'home' } | ({ name: 'shop' } & ShopTarget) | { name: 'category'; vendorId: string; section: string };

/** The page lives in the URL hash, so Back and Forward work and a reload keeps you where you were. */
export function parseHash(hash: string): Page {
  const c = /^#\/category\/([^?]+)\?(.*)$/.exec(hash);
  if (c) {
    const section = new URLSearchParams(c[2]).get('section');
    if (section) return { name: 'category', vendorId: decodeURIComponent(c[1]!), section };
  }
  const m = /^#\/shop(?:\/([^?]*))?(?:\?(.*))?$/.exec(hash);
  if (!m) return { name: 'home' };
  const q = new URLSearchParams(m[2] ?? '');
  const under = Number(q.get('under'));
  return {
    name: 'shop',
    vendorId: m[1] ? decodeURIComponent(m[1]) : undefined,
    section: q.get('section') ?? undefined,
    underPaise: Number.isFinite(under) && under > 0 ? under : undefined,
  };
}

export function hashOf(page: Page): string {
  if (page.name === 'home') return '#/';
  if (page.name === 'category') return `#/category/${encodeURIComponent(page.vendorId)}?section=${encodeURIComponent(page.section)}`;
  const q = new URLSearchParams();
  if (page.section) q.set('section', page.section);
  if (page.underPaise) q.set('under', String(page.underPaise));
  const qs = q.toString();
  return `#/shop${page.vendorId ? `/${encodeURIComponent(page.vendorId)}` : ''}${qs ? `?${qs}` : ''}`;
}

interface NavState {
  page: Page;
  go: (page: Page) => void;
}

// Where each page was scrolled to, so Back (or the browser's Back) returns to the same spot, not the top.
const scrolled = new Map<string, number>();
let navigating = false;

export const useNav = create<NavState>()((set) => ({
  page: parseHash(window.location.hash),
  go: (page) => {
    scrolled.set(window.location.hash || '#/', window.scrollY);
    if (window.location.hash !== hashOf(page)) {
      navigating = true;
      window.location.hash = hashOf(page);
    }
    set({ page });
    window.scrollTo(0, 0);
  },
}));

let leaving = window.location.hash || '#/';
window.addEventListener('hashchange', () => {
  const here = window.location.hash || '#/';
  if (navigating) {
    // Our own go(): already positioned.
    navigating = false;
    leaving = here;
    return;
  }
  scrolled.set(leaving, window.scrollY);
  leaving = here;
  useNav.setState({ page: parseHash(here) });
  const y = scrolled.get(here) ?? 0;
  requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y)));
});
