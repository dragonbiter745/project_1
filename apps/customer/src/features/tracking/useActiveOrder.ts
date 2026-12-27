import { useEffect } from 'react';
import type { SubOrder, SubOrderStatus } from '@foodcourt/shared';
import { prefersReducedMotion } from '../../lib/format';
import { t } from '../../lib/i18n';
import { announce, titleNews } from '../../lib/announce';
import { jsonEqual, useLocal } from '../../lib/store';
import { useCart } from '../cart/cartStore';
import { useUi } from '../ui/uiStore';

const NO_SUB_ORDERS: SubOrder[] = [];

export function useActiveOrder() {
  const orderId = useCart((s) => s.activeOrderId);
  const order = useLocal((s) => (orderId ? s.orders[orderId] ?? null : null), jsonEqual);
  const subOrders = useLocal(
    (s) =>
      orderId
        ? Object.values(s.subOrders)
            .filter((sub) => sub.orderId === orderId)
            .sort((a, b) => a.token.localeCompare(b.token))
        : NO_SUB_ORDERS,
    jsonEqual
  );
  return { orderId, order, subOrders };
}

/** "BA-014" → "14": the number people call out. */
export const tokenNumber = (token: string): string => String(Number.parseInt(token.split('-').pop() ?? '', 10) || token);

export const isClosedWithRefund = (status: SubOrderStatus): boolean =>
  status === 'REJECTED' || status === 'TIMED_OUT' || status === 'CANCELLED';

/* @translated */
const SHORT_STATUS: Partial<Record<SubOrderStatus, string>> = {
  NEW: 'Waiting',
  ACCEPTED: 'Cooking',
  PREPARING: 'Cooking',
  READY: 'Ready',
  COLLECTED: 'Collected',
  REJECTED: 'Not coming',
  TIMED_OUT: 'Not coming',
  CANCELLED: 'Not coming',
};
export const shortStatus = (status: SubOrderStatus): string => t(SHORT_STATUS[status] ?? status);

const ALERTED_KEY = 'fc_ready_alerted';

function readAlerted(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(ALERTED_KEY) || '[]') as string[];
  } catch {
    return [];
  }
}

function playChime() {
  try {
    const Ctx =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.15);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
    osc.start();
    osc.stop(ctx.currentTime + 0.5);
  } catch {
    // autoplay restrictions
  }
}

/** Tickets this phone still waits for, across every open order (not just the one on the tracking screen). */
function useOpenTickets(): SubOrder[] {
  const ids = useCart((s) => s.openOrderIds);
  return useLocal((s) => (ids.length ? Object.values(s.subOrders).filter((t) => ids.includes(t.orderId)) : NO_SUB_ORDERS), jsonEqual);
}

/** One sentence with the shop and the token in it, so nobody has to guess which counter it is about. */
function newsLine(s: SubOrder): string {
  const vars = { shop: s.vendorName ?? t('The shop'), token: s.token };
  if (s.status === 'READY') return `${t('{shop}: token {token} is ready. Go to the counter.', vars)}${s.pickupCode ? ` ${t('Pickup code')} ${s.pickupCode.split('').join(' ')}.` : ''}`;
  if (s.status === 'NEW') return t('{shop} has not answered token {token} yet.', vars);
  return t('{shop} is not making token {token}. Your money goes back to you.', vars);
}

const isOver = (s: SubOrder) => s.status === 'COLLECTED' || isClosedWithRefund(s.status);

/**
 * Lives at the top of the app, so food that turns ready (or an order a shop turns down) is announced on any page,
 * after a reload, and for every open order. Each ticket is announced once: vibration, chime, tracking opened on it.
 */
export function useOrderAlerts() {
  const tickets = useOpenTickets();
  const orders = useLocal((s) => useCart.getState().openOrderIds.map((id) => ({ id, status: s.orders[id]?.status })), jsonEqual);
  useEffect(() => {
    const news = tickets.filter((s) => s.status === 'READY' || isClosedWithRefund(s.status) || (s.status === 'NEW' && s.slowNoticeAt));
    const alerted = readAlerted();
    // Taken back and made ready again (or a second wait) is news again.
    const key = (s: SubOrder) => `${s.id}:${s.status}:${s.status === 'READY' ? (s.ts.ready ?? 0) : (s.reopenedAt ?? 0)}`;
    const fresh = news.filter((s) => !alerted.includes(key(s)));
    if (fresh.length > 0) {
      try {
        sessionStorage.setItem(ALERTED_KEY, JSON.stringify([...alerted, ...fresh.map(key)]));
      } catch {
        // ignore
      }
      const ready = fresh.find((s) => s.status === 'READY');
      useCart.getState().setActiveOrder((ready ?? fresh[0]!).orderId);
      useUi.getState().show('tracking');
      announce(fresh.map(newsLine).join(' '));
      titleNews(ready ? `${ready.token} ${t('Ready')}` : fresh[0]!.status === 'NEW' ? null : `${fresh[0]!.token} ${t('Not coming')}`);
      navigator.vibrate?.([180, 80, 180]);
      playChime();
      if (ready && !prefersReducedMotion()) {
        void import('canvas-confetti').then(({ default: confetti }) =>
          confetti({
            particleCount: 70,
            spread: 70,
            startVelocity: 38,
            origin: { y: 0.7 },
            colors: ['#B95C3C', '#69745B', '#343A36'],
            disableForReducedMotion: true,
          })
        );
      }
    }
    // Stop listening to orders with nothing left to wait for.
    for (const o of orders) {
      const mine = tickets.filter((s) => s.orderId === o.id);
      if ((mine.length > 0 && mine.every(isOver)) || o.status === 'FAILED' || o.status === 'EXPIRED' || o.status === 'CANCELLED') useCart.getState().closeOrder(o.id);
    }
  }, [tickets, orders]);
}
