/**
 * One scroll loop for the whole page. Positions are measured only when the layout changes, so a
 * scroll frame reads `scrollY` once and then only writes: no forced layout while a finger is moving.
 */
export type ScrollMode = 'pin' | 'through';

interface Track {
  el: HTMLElement;
  mode: ScrollMode;
  start: number;
  span: number;
  last: number;
  apply: (p: number) => void;
}

const tracks = new Set<Track>();
const pageListeners = new Set<(p: number) => void>();
const activityListeners = new Set<(scrolling: boolean) => void>();
const SETTLE_MS = 140;

let pageSpan = 0;
let stale = true;
let raf = 0;
let scrolling = false;
let settle = 0;
let stop: (() => void) | null = null;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Progress of a section for a scroll offset; exported for tests. */
export const progressAt = (y: number, start: number, span: number) => clamp01((y - start) / Math.max(1, span));

function measure() {
  stale = false;
  const y = window.scrollY;
  // clientHeight, unlike innerHeight, does not change while a phone's address bar slides away.
  const vh = document.documentElement.clientHeight;
  pageSpan = document.documentElement.scrollHeight - vh;
  for (const t of tracks) {
    const r = t.el.getBoundingClientRect();
    const top = r.top + y;
    if (t.mode === 'pin') {
      const pane = t.el.firstElementChild as HTMLElement | null;
      t.start = top;
      t.span = r.height - (pane?.offsetHeight ?? vh);
    } else {
      t.start = top - vh;
      t.span = vh + r.height;
    }
  }
}

function tick() {
  raf = 0;
  if (stale) measure();
  const y = window.scrollY;
  for (const fn of pageListeners) fn(pageSpan > 0 ? clamp01(y / pageSpan) : 0);
  for (const t of tracks) {
    const p = progressAt(y, t.start, t.span);
    // Sections off screen sit at 0 or 1 and cost nothing.
    if (p === t.last) continue;
    t.last = p;
    t.apply(p);
  }
}

function schedule() {
  if (!raf) raf = requestAnimationFrame(tick);
}

function setScrolling(v: boolean) {
  if (scrolling === v) return;
  scrolling = v;
  activityListeners.forEach((fn) => fn(v));
}

function start() {
  const onScroll = () => {
    schedule();
    setScrolling(true);
    window.clearTimeout(settle);
    settle = window.setTimeout(() => setScrolling(false), SETTLE_MS);
  };
  const remeasure = () => {
    stale = true;
    schedule();
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', remeasure);
  // Fonts arriving or text re-wrapping moves every section below it.
  const ro = 'ResizeObserver' in window ? new ResizeObserver(remeasure) : null;
  ro?.observe(document.body);
  return () => {
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', remeasure);
    ro?.disconnect();
    cancelAnimationFrame(raf);
    raf = 0;
    window.clearTimeout(settle);
    scrolling = false;
  };
}

function retain() {
  stop ??= start();
  stale = true;
  schedule();
}

function release() {
  if (tracks.size || pageListeners.size || activityListeners.size) return;
  stop?.();
  stop = null;
}

export function trackSection(el: HTMLElement, mode: ScrollMode, apply: (p: number) => void): () => void {
  const t: Track = { el, mode, start: 0, span: 1, last: -1, apply };
  tracks.add(t);
  retain();
  return () => {
    tracks.delete(t);
    release();
  };
}

/** Progress down the whole page, 0..1. */
export function onPageProgress(fn: (p: number) => void): () => void {
  pageListeners.add(fn);
  retain();
  return () => {
    pageListeners.delete(fn);
    release();
  };
}

/** Told when the page starts moving and when it has come to rest. */
export function onScrollActivity(fn: (scrolling: boolean) => void): () => void {
  activityListeners.add(fn);
  retain();
  return () => {
    activityListeners.delete(fn);
    release();
  };
}

export const isScrolling = () => scrolling;
