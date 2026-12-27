import { createPortal } from 'react-dom';
import type { SubOrder, Vendor } from '@foodcourt/shared';
import { useLocal } from '../../lib/store';
import { customerOf } from '../board/PickupCode';

const dateFormat = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Asia/Kolkata',
});

const timeFormat = new Intl.DateTimeFormat('en-IN', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'Asia/Kolkata',
});

/** Format integer paise as classic thermal bill rupees with 2 decimals (e.g. 330.00). */
function fmtRs(paise: number): string {
  return (paise / 100).toFixed(2);
}

function formatPaymentLabel(sub: SubOrder): string {
  if (sub.source === 'counter') {
    return sub.paymentMethod === 'upi_direct' ? 'UPI DIRECT / BILL' : 'CASH / BILL';
  }
  return 'ONLINE / PAID';
}

export function PrintBill({ sub, vendor }: { sub: SubOrder | null; vendor: Vendor }) {
  const config = useLocal((s) => s.config);
  if (!sub || typeof document === 'undefined') return null;

  const totalQty = sub.items.reduce((sum, item) => sum + item.qty, 0);
  const placedDate = new Date(sub.ts.placed);
  const dateStr = dateFormat.format(placedDate);
  const timeStr = timeFormat.format(placedDate);
  const shortBillNo = sub.orderId.slice(-6).toUpperCase();

  const gstPct = config?.gstPct ?? 5;
  const taxInclusive = config?.taxInclusive ?? true;
  const halfGstLabel = (gstPct / 2).toFixed(gstPct % 2 === 0 ? 1 : 2);

  let grossPaise = sub.subtotalPaise;
  let taxPaise = 0;
  let netPaise = sub.subtotalPaise;

  if (gstPct > 0) {
    if (taxInclusive) {
      taxPaise = Math.round(sub.subtotalPaise - sub.subtotalPaise / (1 + gstPct / 100));
      grossPaise = sub.subtotalPaise - taxPaise;
      netPaise = sub.subtotalPaise;
    } else {
      taxPaise = Math.round((sub.subtotalPaise * gstPct) / 100);
      grossPaise = sub.subtotalPaise;
      netPaise = sub.subtotalPaise + taxPaise;
    }
  }

  const cgstPaise = Math.floor(taxPaise / 2);
  const sgstPaise = taxPaise - cgstPaise;

  return createPortal(
    <div
      id="print-bill-root"
      className="hidden bg-white text-black print:block"
      style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace' }}
    >
      <div className="mx-auto w-full max-w-[78mm] px-2 py-2 text-[0.75rem] leading-snug text-black">
        {/* Header */}
        <div className="text-center">
          <p className="text-[0.875rem] font-bold uppercase tracking-wide">{vendor.name}</p>
          <p className="text-[0.75rem] uppercase">REVA Food Court · Qrave</p>
          {vendor.fssai && <p className="text-[0.75rem]">FSSAI {vendor.fssai}</p>}
          {vendor.gstin && <p className="text-[0.75rem]">GSTIN {vendor.gstin}</p>}
          <p className="mt-0.5 text-[0.75rem] font-bold uppercase tracking-wider">{formatPaymentLabel(sub)}</p>
        </div>

        <Divider />

        {/* Metadata Header Row (matching Bill No / Token / Type / Date / Time) */}
        <div className="grid grid-cols-[1fr_auto_auto_auto] gap-x-2 text-[0.75rem]">
          <span className="font-bold">Bill No</span>
          <span className="font-bold">Type</span>
          <span className="font-bold">Date</span>
          <span className="font-bold text-right">Time</span>

          <span className="tabular-nums">{shortBillNo}</span>
          <span>{sub.source === 'counter' ? 'CNTR' : 'ONLINE'}</span>
          <span className="tabular-nums">{dateStr}</span>
          <span className="tabular-nums text-right">{timeStr}</span>
        </div>

        {/* What the kitchen matches the food to: token, pickup code, name. */}
        <div className="mt-1.5 flex items-end justify-between border-2 border-black px-2 py-1">
          <span className="text-[0.75rem] font-bold uppercase">Token<span className="block text-[1.125rem] font-extrabold leading-tight">{sub.token}</span></span>
          {sub.pickupCode && <span className="text-right text-[0.75rem] font-bold uppercase">Pickup code<span className="block text-[1.375rem] font-extrabold leading-tight tracking-[0.1em]">{sub.pickupCode}</span></span>}
        </div>
        {customerOf(sub) && <p className="mt-1 text-[0.8125rem] font-bold [overflow-wrap:anywhere]">Name: {customerOf(sub)}</p>}

        <Divider />

        {/* Items Table Header */}
        <div className="grid grid-cols-[1fr_14mm_9mm_16mm] gap-1 text-[0.75rem] font-bold">
          <span>Item</span>
          <span className="text-right">Price</span>
          <span className="text-right">Qty</span>
          <span className="text-right">Tot. Rs</span>
        </div>

        <div className="my-1 border-b border-dashed border-black" />

        {/* Items */}
        <div className="space-y-1 text-[0.75rem]">
          {sub.items.map((item, idx) => (
            <div key={`${item.id}-${idx}`}>
              <div className="grid grid-cols-[1fr_14mm_9mm_16mm] items-start gap-1">
                <span className="uppercase [overflow-wrap:anywhere]">{item.name}</span>
                <span className="text-right tabular-nums">{fmtRs(item.pricePaise)}</span>
                <span className="text-right tabular-nums">{item.qty}</span>
                <span className="text-right tabular-nums">{fmtRs(item.pricePaise * item.qty)}</span>
              </div>
              {item.note && (
                <p className="pl-1 text-[0.75rem] font-bold">Customer note: {item.note}</p>
              )}
            </div>
          ))}
        </div>

        <Divider />

        {/* Summary & GST Breakdown */}
        <div className="space-y-0.5 text-[0.75rem]">
          <div className="flex justify-between">
            <span>Total Quantity</span>
            <span className="tabular-nums font-semibold">{totalQty}</span>
          </div>
          <div className="flex justify-between">
            <span>Gross Total</span>
            <span className="tabular-nums">{fmtRs(grossPaise)}</span>
          </div>
          {gstPct > 0 && (
            <>
              <div className="flex justify-between">
                <span>CGST {halfGstLabel}%</span>
                <span className="tabular-nums">{fmtRs(cgstPaise)}</span>
              </div>
              <div className="flex justify-between">
                <span>SGST {halfGstLabel}%</span>
                <span className="tabular-nums">{fmtRs(sgstPaise)}</span>
              </div>
            </>
          )}
          <div className="my-1 border-b border-dashed border-black" />
          <div className="flex justify-between text-[0.8125rem] font-extrabold">
            <span>Net Amount</span>
            <span className="tabular-nums">Rs {fmtRs(netPaise)}</span>
          </div>
          {gstPct > 0 && taxInclusive && (
            <p className="text-right text-[0.75rem]">(Inclusive of {gstPct}% GST)</p>
          )}
        </div>

        <p className="mt-2 text-center text-[0.75rem] font-semibold">
          Thank you! Visit again!
        </p>

        {/* Tear-off Pickup Coupon Stub */}
        <div className="my-3 flex items-center gap-1 text-center text-[0.75rem] font-semibold uppercase tracking-widest">
          <span className="flex-1 border-b border-dashed border-black" />
          <span>✂ Tear Coupon</span>
          <span className="flex-1 border-b border-dashed border-black" />
        </div>

        <div className="border border-dashed border-black p-2 text-center">
          <p className="text-[0.75rem] font-bold uppercase tracking-[0.14em]">Pickup Coupon</p>
          <p className="mt-0.5 text-[0.75rem] font-bold uppercase">{vendor.name}</p>
          <p className="my-1 text-[1.5rem] font-extrabold leading-none">{sub.token}</p>
          {sub.pickupCode && <p className="my-1 text-[1.25rem] font-extrabold leading-none tracking-[0.1em]">Code {sub.pickupCode}</p>}
          {customerOf(sub) && <p className="text-[0.75rem] font-bold [overflow-wrap:anywhere]">{customerOf(sub)}</p>}
          <p className="text-[0.75rem] font-semibold tabular-nums">
            {totalQty} {totalQty === 1 ? 'item' : 'items'} · Rs {fmtRs(netPaise)}
          </p>
          <p className="mt-1 text-[0.75rem]">Show this coupon at the counter</p>
        </div>
      </div>
    </div>,
    document.body
  );
}

function Divider() {
  return <div className="my-1.5 border-b border-dashed border-black" />;
}
