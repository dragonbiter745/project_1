# 042 OwnerSettings (desktop) and 049 PhoneOwnerSettings (phone)

Canvas: `OwnerSettings.dc.html` (1280×920), `PhoneOwnerSettings.dc.html` (390×1260). Code: `apps/admin/src/more/More.tsx`, `ShopDetailsForm.tsx`, `KitchenLoginForm.tsx` (the two popups became cards on the page).

## Built
Shop details card (logo, opens at, closes at, usual preparation time, Save shop details with a "Saved" confirmation); Kitchen app login card (what the kitchen login can and cannot do, kitchen app address with Copy, kitchen login email, new password with Show, Set kitchen password, the "change it when staff leave" note); signed-in-as card with Sign out. Same `shopAdmin` calls as before (UPDATE_SETTINGS, SET_KITCHEN_PASSWORD), so no backend change.

Checked in a browser at 1280 and 390: save and restore prep time, copy address, sign out, no console errors, no overflow.

## Differences
- The kitchen login email is not prefilled: the browser has no way to read it (it is only remembered after you set a password once from this browser).
- No "see the kitchen app design" link (it points at a design demo, not part of the product).
- Kitchen app address defaults to `https://vendor.getqrave.in`; override with `VITE_VENDOR_URL`.
- The tab is "Settings" (the route is still `#/more`).
