import { useSyncExternalStore } from 'react';

// Two things a person who cannot see the page relies on: one always-present spoken line, and the page title.

let line = { text: '', n: 0 };
const listeners = new Set<() => void>();

/** Says something out loud in a screen reader. The region is on the page from the start: a new one is often not read. */
export function announce(text: string): void {
  line = { text, n: line.n + 1 };
  for (const l of listeners) l();
}
export const useAnnouncement = (): { text: string; n: number } =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => line
  );

let page = '';
let news: string | null = null;
const show = () => {
  document.title = [news, page || 'Order', 'Qrave'].filter(Boolean).join(' · ');
};
/** The page's own name in the tab: "Taamara · Qrave". */
export function titlePage(name: string): void {
  page = name;
  show();
}
/** What just happened to an order goes first, so a background tab says "BA-014 Ready". Cleared when the diner looks. */
export function titleNews(text: string | null): void {
  news = text;
  show();
}
