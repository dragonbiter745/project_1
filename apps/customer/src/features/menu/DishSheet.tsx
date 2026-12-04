import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { Minus, Plus } from 'lucide-react';
import { formatPaise, type MenuItem } from '@foodcourt/shared';
import { Sheet, VegDot } from '@foodcourt/ui';
import { cleanLabel, prefersReducedMotion } from '../../lib/format';
import { useCart } from '../cart/cartStore';
import { FavouriteButton } from './ItemRow';
import { buzz, flyToCart } from './flyToCart';
import { Glyph, toneStyle, type Tone } from './tones';

interface DishTarget {
  item: MenuItem;
  vendorId: string;
  section: string;
  tone: Tone;
  blocked: boolean;
}

const useDish = create<{ target: DishTarget | null; open: boolean }>(() => ({ target: null, open: false }));
export const openDish = (target: DishTarget) => useDish.setState({ target, open: true });
const closeDish = () => useDish.setState({ open: false });

const MAX_QTY = 20;

/** A dish up close: its colour and glyph large, a note for the kitchen, and how many to add. */
export function DishSheet() {
  const { target, open } = useDish();
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const qtyRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open || !target) return;
    setQty(1);
    setNote(useCart.getState().items[target.item.id]?.note ?? '');
  }, [open, target]);

  const step = (d: number) => {
    const n = Math.max(1, Math.min(MAX_QTY, qty + d));
    if (n === qty) return;
    setQty(n);
    if (!prefersReducedMotion()) {
      qtyRef.current?.animate([{ transform: `translateY(${d * 70}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], {
        duration: 220,
        easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
      });
    }
  };

  const add = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!target) return;
    const { add: addOne, setNote: saveNote, items } = useCart.getState();
    const first = Object.keys(items).length === 0;
    for (let i = 0; i < qty; i++) addOne(target.item, target.vendorId);
    saveNote(target.item.id, note.trim());
    buzz();
    flyToCart(e.currentTarget.getBoundingClientRect(), target.tone.c, first);
    closeDish();
  };

  const item = target?.item;
  return (
    <Sheet open={open} onClose={closeDish} title={item ? item.name : ''} description={target ? cleanLabel(target.section) : undefined}>
      {target && item && (
        <div style={toneStyle(target.tone)}>
          <div className="dish-hero grid h-40 place-items-center overflow-hidden rounded-[22px]">
            {item.imageUrl ? (
              <img src={item.imageUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <Glyph name={target.tone.glyph} className="h-28 w-28 -rotate-6" />
            )}
          </div>
          <div className="mt-4 flex items-center gap-2">
            <VegDot veg={item.veg} size="sm" />
            <span className="text-lg font-bold tabular-nums text-ink">{formatPaise(item.pricePaise)}</span>
            <span className="ml-auto">
              <FavouriteButton vendorId={target.vendorId} itemId={item.id} name={item.name} />
            </span>
          </div>
          <p className="mt-2 text-base text-ink-2">{item.desc || 'Made fresh at the counter when you order.'}</p>

          <label htmlFor="dish-note" className="mt-5 block text-sm font-semibold text-ink">
            Note for the kitchen
          </label>
          <input
            id="dish-note"
            maxLength={120}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Less spicy, no onion…"
            className="dish-note mt-1.5 h-12 w-full rounded-[14px] px-3.5 text-base text-ink placeholder:text-ink-3"
          />

          <div className="mt-5 flex items-center gap-3">
            <div className="dish-qty grid h-14 grid-cols-[48px_36px_48px] items-center rounded-[18px] text-center text-lg font-extrabold">
              <button type="button" onClick={() => step(-1)} aria-label="One less" className="pressable grid h-14 place-items-center disabled:opacity-40" disabled={qty <= 1}>
                <Minus className="h-5 w-5" strokeWidth={2.5} />
              </button>
              <span className="overflow-hidden">
                <span ref={qtyRef} className="block tabular-nums" aria-live="polite">
                  {qty}
                </span>
              </span>
              <button type="button" onClick={() => step(1)} aria-label="One more" className="pressable grid h-14 place-items-center disabled:opacity-40" disabled={qty >= MAX_QTY}>
                <Plus className="h-5 w-5" strokeWidth={2.5} />
              </button>
            </div>
            <button type="button" onClick={add} disabled={target.blocked} className="dish-add pressable h-14 flex-1 rounded-[18px] text-base font-bold disabled:opacity-50">
              {target.blocked ? 'Not taking orders' : `Add ${qty > 1 ? `${qty} ` : ''}for ${formatPaise(item.pricePaise * qty)}`}
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
