import { formatPaise } from '@foodcourt/shared';

/** An amount no page translator may touch: a translated price stops updating when the cart changes. */
export const Money = ({ p }: { p: number }) => (
  <span translate="no" className="notranslate tabular-nums">
    {formatPaise(p)}
  </span>
);
