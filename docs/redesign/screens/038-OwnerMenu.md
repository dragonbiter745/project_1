# 038 OwnerMenu (desktop) and 045 PhoneOwnerMenu (phone)

Canvas: `OwnerMenu.dc.html` (1280×900), `PhoneOwnerMenu.dc.html` (390×1420). One component, `apps/admin/src/menu/Menu.tsx`. Diffs: `diffs/038-OwnerMenu.png`, `diffs/045-PhoneOwnerMenu.png`. The canvas has 11 dishes in "Dosa" with sample photos, ours shows the shop's real sections, so rows and photos differ by design.

## Built

| Canvas element | How |
|---|---|
| Title, "N dishes in M sections · changes go live within a minute" | counts from the menu in the live store |
| Search dishes (across every section) | client-side filter, shows the section name under each match, "No dish matches" when empty |
| + Section, + Add dish (phone: + Dish) | opens the existing section / dish sheets (same `shopAdmin` callable) |
| Section chips with counts, one section shown at a time | selected chip is dark; chips scroll sideways on a phone and wrap on a desktop |
| Table: photo (or "Add photo"), name, Fav badge, price, stock, Edit | rows open the existing dish sheet; the phone row has the compact layout with a chevron |
| Order dishes / Order sections | the existing up/down buttons (REORDER action), kept so ordering works on a phone |
| Footer count, Qrave footer on the phone | done |

Checked in a browser at 1280 and 390: chips switch sections, search finds dishes across sections, nothing-found message, edit sheet opens, order mode shows the arrows, no console errors, no horizontal overflow.

## Not built, and why

1. **Stock toggle** (In stock / Sold out switch). The row shows the stock status but cannot change it: the database rules only let the kitchen logins write availability, and this site signs in as the shop-admin login. Additive fix: allow `vendorFinance` to write its own shop's `availability` document with the same shape check, plus a rules test.
2. **"app ₹71" under the price** and the "On the app" field. The canvas adds ₹1 per dish on app orders. The code charges a platform fee **once per order** (`config.platformFeePaise` in `computeOrderTotals`), and the dish price is the same on the app and at the counter. I left the line out instead of showing a price the app does not charge. Which one is right?
3. **Today's special** badge and toggle: needs the `special` field (see 037 notes).
4. **Drag a row to reorder.** Up/down buttons stay; dragging is not built (a touch-friendly drag needs a library or a lot of custom code, and the bundle for this site is not capped, so it is possible if you want it).
5. **Edit dish as a side panel** (desktop) and the new sheet layout: that is screen 039 / 046, next. For now rows open the existing sheet.

## Other

- The primary button is the canvas orange (`#FF6B1A`, dark text), not the app's older rust button.
- On a phone this tab now draws its own header (shop avatar, title, "tap a dish to edit"), like Home; the Qrave mark sits in the footer ("Shop admin by Qrave").
