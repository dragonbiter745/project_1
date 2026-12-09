# 039 OwnerMenuEdit (desktop) and 046 PhoneOwnerMenuEdit (phone)

Canvas: `OwnerMenuEdit.dc.html` (1280×1000), `PhoneOwnerMenuEdit.dc.html` (390×1100). The canvas file is one page with four demo states: Sections and order, Edit section, Edit dish, Empty menu. Code: `apps/admin/src/menu/Menu.tsx` (Order sections view), `ItemSheet.tsx`, `SectionSheet.tsx`, `PhotoField.tsx`, `formStyles.ts`.

## Built

| Canvas state | How |
|---|---|
| Order sections: up/down per section, "Shows under … · N dishes", Edit, Done ordering, + Add section | its own view, opened from "Order sections" on the menu |
| Edit section: name, "Shows under" meal chips (dark when picked), Save, Remove this section | existing sheet restyled; a section with dishes still cannot be removed (explained in place) |
| Edit dish: photo with Change photo / Remove, name, price and section side by side, Veg / Non-veg, description, Everyone's favourite switch, Save changes, Remove this dish, "Remove it from the menu?" confirm | existing sheet restyled |
| Empty menu: "Your menu is empty" + Add a section | already there |

## A bug found and fixed on the way

Adding a dish, adding a section and reordering sections all failed in the shop admin with "Expected string, received null". The browser's callable encoder sends an unset field as null and the server schema only accepts a missing field. Fixed in the client wrapper (`packages/firebase-client/src/shopAdmin.ts`: unset fields are left out), so no function or rules change. New browser journey `e2e/journeys/P-admin-menu.spec.ts` adds a section and a dish, reorders sections, then removes them; it fails without the fix and passes with it. Not yet live: needs the admin site deployed.

## Not built

- The hint under Price says "Diners see ₹101 with the Qrave fee". The code charges the fee once per order, not per dish, so the hint reads "₹1 to ₹5,000. Changes apply to new orders only." (same open question as 038).
- The edit dish form is still a sheet on desktop, not an inline side panel as in the 038 canvas image.
