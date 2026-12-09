# 037 OwnerHome (desktop) and 044 PhoneOwnerHome (phone)

Canvas: `OwnerHome.dc.html` (1280×900), `PhoneOwnerHome.dc.html` (390×1360). One component, `apps/admin/src/home/Home.tsx`, serves both widths. The side rail and the "Shop admin by Qrave" footer are in `apps/admin/src/shell/Shell.tsx`.

Diffs: `diffs/037-OwnerHome.png`, `diffs/044-PhoneOwnerHome.png` (canvas left, ours right, differing pixels highlighted). The canvas shows sample numbers and sample photos, ours shows whatever the shop sold, so the number and photo areas always differ; the structure, spacing, colours and type are what was matched.

## What the screen needs, and where it comes from

| Canvas element | Source | Status |
|---|---|---|
| Greeting, date | device clock in IST | done |
| Taking orders · hours pill / card | `vendor.acceptingOrders`, `vendor.hours` (live store) | done |
| Sold today (+ change) | `shopReport` callable (already used), online + counter sales; change is against **yesterday** (the report's previous period for a one-day range), not "last Tuesday" | done, wording differs |
| Orders (app · counter) | `shopReport` orders, counterOrders | done |
| Average order | sales ÷ orders, rounded to whole rupees | done |
| Dishes per order | live tickets of today | done |
| Ready time (median accept → ready) | `ts.accepted`, `ts.ready` of today's tickets already in the live store | done |
| Orders by hour | `shopReport.series` (hourly for a one-day range) | done |
| Best sellers today | today's tickets in the live store, dish photos from the menu | done, no new reads |
| In the kitchen now (New / Cooking / Ready) | live tickets | done |
| Needs attention: dishes sold out | availability + menu names | done |
| Needs attention: ₹ to receive | `shopReport.balanceDuePaise` | done |
| Money is integer paise | formatted only at the edge by `formatPaise` | done |

## Not built, and why (needs a backend change)

1. **Pause orders** button on Home. The write goes straight to the `vendors` document, and the rules only let the kitchen logins do that. Letting the shop-admin login do it means a rules change (additive: allow `vendorFinance` to update only `acceptingOrders` and `pausedUntil` on its own shop) plus a rules test.
2. **Today's special** card (and the "Today's special" nav item and its screens 041 / 048). Needs a new field on the vendor, `special: { itemId, note, setAt }`, a way for the shop admin to set it, and a read in the diner catalogue.
3. **Customer reported a problem** row. The shop-admin login has no read access to problem reports. Needs a rules change or a small callable.

Waiting for a yes/no on these before touching rules or functions.

## Other differences

- Nav label "More" is now "Settings" (canvas). Route `#/more` is unchanged so links keep working.
- The Qrave wordmark moved from the top of the rail to the bottom ("Shop admin by Qrave"), as in the canvas. Other tabs keep the Qrave mark in the phone header.
- Orders-by-hour chart only shows on the desktop layout (canvas does not show it on the phone).
