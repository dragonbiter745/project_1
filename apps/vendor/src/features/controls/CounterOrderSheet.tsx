import { useEffect, useMemo, useRef, useState } from 'react';
import { Banknote, Check, Minus, Phone, Plus, Printer, QrCode, Search, ShoppingBag, User } from 'lucide-react';
import { formatPaise, type MenuItem, type SubOrder, type Vendor } from '@foodcourt/shared';
import { Button, Sheet, VegDot, cx, run } from '@foodcourt/ui';
import { createCounterOrder } from '@foodcourt/firebase-client/ops';
import { jsonEqual, useLocal } from '../../lib/store';

interface CartLine {
  item: MenuItem;
  qty: number;
  note?: string;
}

const NONE: Record<string, boolean> = {};
/** Pressing Mark paid again within this long, with nothing changed, is a retry of the same sale. */
const RETRY_MS = 5 * 60_000;

export function CounterOrderSheet({
  vendor,
  open,
  onClose,
  onPrint,
}: {
  vendor: Vendor;
  open: boolean;
  onClose: () => void;
  onPrint?: (sub: SubOrder) => void;
}) {
  const menu = useLocal((s) => s.menus[vendor.id]);
  const unavailable = useLocal((s) => s.availability[vendor.id]?.unavailable ?? NONE, jsonEqual);
  const [pendingPrintOrderId, setPendingPrintOrderId] = useState<string | null>(null);
  const pendingSub = useLocal((s) =>
    pendingPrintOrderId
      ? Object.values(s.subOrders).find((sub) => sub.orderId === pendingPrintOrderId) ?? null
      : null
  );

  const [cart, setCart] = useState<Record<string, CartLine>>({});
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi_direct'>('cash');
  const [query, setQuery] = useState('');
  const [selectedCat, setSelectedCat] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The sale whose answer never came back (bad Wi-Fi). Cleared once the server confirms it.
  const attempt = useRef<{ sale: string; key: string; at: number } | null>(null);

  const cartLines = Object.values(cart).filter((l) => l.qty > 0);
  const totalPaise = cartLines.reduce((sum, l) => sum + l.item.pricePaise * l.qty, 0);
  const totalItems = cartLines.reduce((sum, l) => sum + l.qty, 0);

  const setItemQty = (item: MenuItem, delta: number) => {
    setCart((prev) => {
      const existing = prev[item.id];
      const newQty = Math.max(0, (existing?.qty ?? 0) + delta);
      if (newQty === 0) {
        const next = { ...prev };
        delete next[item.id];
        return next;
      }
      return {
        ...prev,
        [item.id]: {
          item,
          qty: newQty,
          note: existing?.note,
        },
      };
    });
  };

  const setLineNote = (itemId: string, note: string) => {
    setCart((prev) => {
      if (!prev[itemId]) return prev;
      return {
        ...prev,
        [itemId]: { ...prev[itemId], note },
      };
    });
  };

  // Opened again with dishes from before: say so, or the next customer pays for the last one's food.
  const [carriedOn, setCarriedOn] = useState(false);
  useEffect(() => {
    if (open) setCarriedOn(Object.keys(cart).length > 0);
    // Only the moment it opens matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const startAgain = () => {
    setCart({});
    setCustomerName('');
    setCustomerPhone('');
    setPaymentMethod('cash');
    setCarriedOn(false);
  };

  const categories = menu?.categories ?? [];
  const currentCategory = selectedCat ?? categories[0]?.id ?? null;

  const filteredCategories = useMemo(() => {
    const q = query.trim().toLowerCase();
    return categories
      .map((cat) => ({
        ...cat,
        items: cat.items.filter((item) => !q || item.name.toLowerCase().includes(q)),
      }))
      .filter((cat) => cat.items.length > 0);
  }, [categories, query]);

  const handleClose = () => {
    if (submitting) return;
    setError(null);
    setPendingPrintOrderId(null);
    onClose();
  };

  useEffect(() => {
    if (!pendingPrintOrderId) return;
    if (pendingSub) {
      setPendingPrintOrderId(null);
      setSubmitting(false);
      setCart({});
      setCustomerName('');
      setCustomerPhone('');
      setPaymentMethod('cash');
      setQuery('');
      onClose();
      onPrint?.(pendingSub);
      return;
    }
    const timer = window.setTimeout(() => {
      setPendingPrintOrderId(null);
      setSubmitting(false);
      setCart({});
      setCustomerName('');
      setCustomerPhone('');
      setPaymentMethod('cash');
      setQuery('');
      onClose();
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [pendingPrintOrderId, pendingSub, onClose, onPrint]);

  const handleMarkPaid = async (andPrint = false) => {
    if (cartLines.length === 0 || submitting) return;
    setSubmitting(true);
    setError(null);
    const sale = JSON.stringify([vendor.id, paymentMethod, customerName.trim(), customerPhone.trim(), cartLines.map((l) => [l.item.id, l.item.pricePaise, l.qty, l.note?.trim() ?? ''])]);
    const last = attempt.current;
    const key = last && last.sale === sale && Date.now() - last.at < RETRY_MS ? last.key : `counter_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    attempt.current = { sale, key, at: Date.now() };
    try {
      let createdOrderId: string | null = null;
      const ok = await run(
        createCounterOrder({
          vendorId: vendor.id,
          items: cartLines.map((l) => ({
            itemId: l.item.id,
            vendorId: vendor.id,
            name: l.item.name,
            pricePaise: l.item.pricePaise,
            veg: l.item.veg,
            qty: l.qty,
            ...(l.note?.trim() ? { note: l.note.trim() } : {}),
          })),
          paymentMethod,
          checkoutKey: key,
          customerName: customerName.trim() || undefined,
          customerPhone: customerPhone.trim() || undefined,
        }).then((r) => {
          createdOrderId = r.orderId;
          return r;
        })
      );
      if (!ok) {
        setSubmitting(false);
        return;
      }
      attempt.current = null;
      if (andPrint && onPrint && createdOrderId) {
        setPendingPrintOrderId(createdOrderId);
        return;
      }
      // Reset state and close
      setCart({});
      setCustomerName('');
      setCustomerPhone('');
      setPaymentMethod('cash');
      setQuery('');
      setSubmitting(false);
      onClose();
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to create counter order.');
      setSubmitting(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={handleClose}
      title="Counter order"
      description={`Taken and paid at ${vendor.name}. Works even while online orders are paused.`}
    >
      <div className="space-y-5 pb-6">
        {carriedOn && cartLines.length > 0 && (
          <div role="status" className="flex items-center justify-between gap-3 rounded-card bg-prep-tint px-4 py-2.5 text-sm font-semibold text-prep">
            <span>
              An unfinished order is still here ({totalItems} {totalItems === 1 ? 'item' : 'items'}).
            </span>
            <Button variant="outline" onClick={startAgain}>
              Start again
            </Button>
          </div>
        )}
        {/* Search Bar */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a dish"
            className="h-11 w-full rounded-full bg-surface-2 pl-10 pr-4 text-sm text-ink outline-none placeholder:text-ink-3 focus:ring-2 focus:ring-accent/40"
          />
        </div>

        {/* Categories Bar */}
        {!query && categories.length > 1 && (
          <div className="no-scrollbar -mx-5 flex gap-1.5 overflow-x-auto px-5">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCat(cat.id)}
                className={cx(
                  'pressable shrink-0 h-11 rounded-full px-4 text-sm font-semibold transition-colors',
                  currentCategory === cat.id
                    ? 'bg-ink text-surface'
                    : 'bg-surface-2 text-ink-2 hover:bg-line/60'
                )}
              >
                {cat.name}
              </button>
            ))}
          </div>
        )}

        {/* Menu Items List */}
        <div className="max-h-[36vh] space-y-4 overflow-y-auto pr-1">
          {filteredCategories.map((cat) => {
            if (!query && selectedCat && cat.id !== selectedCat) return null;
            return (
              <div key={cat.id} className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-3">{cat.name}</h4>
                <div className="divide-y divide-line rounded-card ring-1 ring-inset ring-line">
                  {cat.items.map((item) => {
                    const isSoldOut = Boolean(unavailable[item.id]);
                    const currentQty = cart[item.id]?.qty ?? 0;
                    return (
                      <div
                        key={item.id}
                        className={cx(
                          'flex items-center justify-between gap-3 p-3 transition-colors',
                          isSoldOut ? 'opacity-40' : 'hover:bg-surface-2/50'
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <VegDot veg={item.veg} size="sm" />
                            <p className="text-sm font-semibold text-ink [overflow-wrap:anywhere]">{item.name}</p>
                          </div>
                          <p className="mt-0.5 text-xs font-medium tabular-nums text-ink-2">
                            {formatPaise(item.pricePaise)}
                            {isSoldOut && (
                              <span className="ml-2 font-semibold text-danger">Sold out</span>
                            )}
                          </p>
                        </div>

                        {!isSoldOut && (
                          <div className="flex items-center gap-1.5">
                            {currentQty > 0 ? (
                              <div className="flex items-center gap-1 rounded-full bg-surface-2 p-1 ring-1 ring-inset ring-line">
                                <button
                                  type="button"
                                  onClick={() => setItemQty(item, -1)}
                                  className="grid h-11 w-11 place-items-center rounded-full text-ink hover:bg-surface"
                                  aria-label="Decrease"
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="w-6 text-center font-mono text-sm font-semibold text-ink">
                                  {currentQty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setItemQty(item, 1)}
                                  className="grid h-11 w-11 place-items-center rounded-full text-ink hover:bg-surface"
                                  aria-label="Increase"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setItemQty(item, 1)}
                                className="h-11 rounded-full px-4 text-sm"
                              >
                                Add
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Selected Items / Cart */}
        {cartLines.length > 0 && (
          <div className="rounded-card bg-surface-2 p-3.5 ring-1 ring-inset ring-line">
            <div className="flex items-center justify-between border-b border-line pb-2.5">
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-3">
                <ShoppingBag className="h-3.5 w-3.5" /> Order items ({totalItems})
              </span>
              <span className="font-mono text-sm font-semibold text-ink">{formatPaise(totalPaise)}</span>
            </div>
            <ul className="mt-2 divide-y divide-line/70">
              {cartLines.map((line) => (
                <li key={line.item.id} className="py-2 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-ink">
                      {line.qty} × {line.item.name}
                    </span>
                    <span className="font-mono tabular-nums text-ink-2">
                      {formatPaise(line.item.pricePaise * line.qty)}
                    </span>
                  </div>
                  <input
                    type="text"
                    value={line.note ?? ''}
                    onChange={(e) => setLineNote(line.item.id, e.target.value)}
                    placeholder="Cooking note (optional)"
                    className="mt-1.5 h-11 w-full rounded-[10px] bg-surface px-3 text-[0.875rem] text-ink outline-none placeholder:text-ink-3 ring-1 ring-inset ring-line/60 focus:ring-accent/40"
                  />
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Customer Details (Optional) */}
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-3">Customer info (optional)</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" />
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Customer name"
                className="h-12 w-full rounded-card bg-surface-2 pl-9 pr-3 text-sm text-ink outline-none placeholder:text-ink-3 ring-1 ring-inset ring-line focus:ring-2 focus:ring-accent/40"
              />
            </div>
            <div className="relative">
              <Phone className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" />
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="Phone number"
                className="h-12 w-full rounded-card bg-surface-2 pl-9 pr-3 text-sm text-ink outline-none placeholder:text-ink-3 ring-1 ring-inset ring-line focus:ring-2 focus:ring-accent/40"
              />
            </div>
          </div>
        </div>

        {/* Payment Method */}
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-3">How did they pay you?</p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPaymentMethod('cash')}
              className={cx(
                'pressable flex items-center justify-center gap-2 rounded-card p-3 text-sm font-semibold transition-colors ring-1 ring-inset',
                paymentMethod === 'cash'
                  ? 'bg-ready-tint text-ready ring-ready/40'
                  : 'bg-surface-2 text-ink-2 ring-line hover:bg-surface'
              )}
            >
              <Banknote className="h-4 w-4" />
              Cash
            </button>
            <button
              type="button"
              onClick={() => setPaymentMethod('upi_direct')}
              className={cx(
                'pressable flex items-center justify-center gap-2 rounded-card p-3 text-sm font-semibold transition-colors ring-1 ring-inset',
                paymentMethod === 'upi_direct'
                  ? 'bg-accent-tint text-accent-ink ring-accent/40'
                  : 'bg-surface-2 text-ink-2 ring-line hover:bg-surface'
              )}
            >
              <QrCode className="h-4 w-4" />
              UPI to your QR
            </button>
          </div>
        </div>

        {error && (
          <p className="rounded-card bg-danger-tint p-3 text-xs font-medium text-danger ring-1 ring-inset ring-danger/20">
            {error}
          </p>
        )}

        {/* Mark Paid Submit Buttons */}
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <Button
            variant="positive"
            size="lg"
            disabled={cartLines.length === 0 || submitting}
            onClick={() => void handleMarkPaid(false)}
            className="w-full text-base font-semibold shadow-card"
            icon={<Check className="h-5 w-5" strokeWidth={2.5} />}
          >
            {submitting ? 'Sending to the board…' : `Mark paid · ${formatPaise(totalPaise)}`}
          </Button>
          {onPrint && (
            <Button
              variant="outline"
              size="lg"
              disabled={cartLines.length === 0 || submitting}
              onClick={() => void handleMarkPaid(true)}
              className="px-4 text-sm font-semibold"
              icon={<Printer className="h-4 w-4" strokeWidth={2.25} />}
              title="Mark paid and print coupon bill"
            >
              Print
            </Button>
          )}
        </div>
      </div>
    </Sheet>
  );
}
