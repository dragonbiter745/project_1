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

## Done after approval (2026-12-09)

- **Stock toggle**: the rules let the shop-admin login write its own shop's `availability` (same shape check as the kitchen); a switch on every row flips In stock / Sold out.
- **App price**: Qrave's fee is ₹1 **per dish** on app orders (decision recorded in the PRD): rows show the counter price and `app ₹71` under it, and the editor shows "Diners see ₹X with the Qrave fee". Counter orders carry no fee.

## Not built

- Drag a row to reorder (up/down buttons stay).
- Edit dish as a side panel on desktop (still a sheet).

## Other

- The primary button is the canvas orange (`#FF6B1A`, dark text), not the app's older rust button.
- On a phone this tab now draws its own header (shop avatar, title, "tap a dish to edit"), like Home; the Qrave mark sits in the footer ("Shop admin by Qrave").
