import type { SubOrder } from '@foodcourt/shared';
import { t } from '../../lib/i18n';
import { notify } from '../../lib/toast';

/** What a friend needs at the counter. It travels in the part of the link after #, which browsers never send anywhere. */
export interface SharedToken {
  shop: string;
  token: string;
  code?: string;
  where?: string;
  items: string;
  at: number;
}

const encode = (s: SharedToken): string => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(s)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function readSharedToken(hash: string): SharedToken | null {
  const m = /^#\/token\/([\w-]{8,4000})$/.exec(hash);
  if (!m) return null;
  try {
    const bytes = Uint8Array.from(atob(m[1]!.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const v = JSON.parse(new TextDecoder().decode(bytes)) as Partial<SharedToken>;
    const text = (x: unknown, max: number): string | undefined => (typeof x === 'string' && x.trim() ? x.slice(0, max) : undefined);
    const shop = text(v.shop, 80);
    const token = text(v.token, 20);
    if (!shop || !token || typeof v.at !== 'number') return null;
    return { shop, token, code: text(v.code, 8), where: text(v.where, 120), items: text(v.items, 300) ?? '', at: v.at };
  } catch {
    return null;
  }
}

export async function shareToken(sub: SubOrder, where?: string): Promise<void> {
  const shared: SharedToken = {
    shop: sub.vendorName ?? '',
    token: sub.token,
    ...(sub.pickupCode ? { code: sub.pickupCode } : {}),
    ...(where ? { where } : {}),
    items: sub.items.map((i) => `${i.qty} × ${i.name}`).join(', ').slice(0, 300),
    at: sub.ts.placed,
  };
  const url = `${window.location.origin}/#/token/${encode(shared)}`;
  const text = `${t('Please collect my food')}: ${shared.shop}, ${t('Token {token}', { token: sub.token })}${sub.pickupCode ? `, ${t('Pickup code')} ${sub.pickupCode}` : ''}.`;
  if ('share' in navigator) {
    try {
      await navigator.share({ title: 'Qrave', text, url });
    } catch {
      // the diner closed the share sheet
    }
    return;
  }
  try {
    await (navigator as Navigator).clipboard.writeText(`${text} ${url}`);
    notify(t('Copied. Paste it to your friend.'), { description: t('Anyone with this link can collect the food, so send it only to them.') });
  } catch {
    notify(text, { duration: 20_000 });
  }
}
