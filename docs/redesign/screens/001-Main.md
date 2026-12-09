# 001 Home (`Main.dc.html`, phone 390 px)

Code: `apps/customer/src/features/home/HomeScreen.tsx` (new), `nav/BottomNav.tsx`, `nav/navStore.ts`, `cart/CartBar.tsx`,
`search/SearchHost.tsx`. The old single-page menu is now the lazy "shop page" (`menu/MenuScreen.tsx`, screen 004).

## Elements, top to bottom (canvas)

| Element | Measurements / tokens | Built |
|---|---|---|
| Top bar: Qrave wordmark 26 px, "Your orders" pill (36 px, ring-line), account circle 40 px plum | `px-4 pt-3.5 pb-2` | yes. A guest gets a plum "Sign in" pill in place of the circle |
| Search field | 52 px, radius 16, 1.5 px ink border, 3 px ink drop edge | yes, opens the shared search overlay |
| Hero | plum `--plum`, radius 24, "Now serving · Breakfast" with green dot, 40 px Bricolage 800 title, two round photos right, chips "Ready in ~N min" / "Pickup at counter" | yes. Title built from the meal's top sections; shrinks to 32 px when long |
| Today's special | white card, 2 px ink border, 4 px ink edge, orange header, 118 px photo, note, price, ADD | **not built**, see gap table |
| Meal tabs | 44 px pills; active = ink fill; NOW badge; "Everyone's fav" last | yes. NOW follows India time (before 11:00 breakfast, 15:00 lunch, 19:00 snacks) |
| Order again, {name} | two 48 px thumbs, dashed "Repeat … order · N items · ₹" button | yes, signed-in diners with a paid order only; the button re-adds today's menu items (existing `planReorder`) |
| What are you craving? | 3-column grid, 104 px rows, 8 px gap, six pastel tiles (`--tile-1…6`), a big tile, a dark wide tile, an orange "Under ₹50" tile | yes, built from the shop's real sections (biggest first) |
| Shops at the court | existing `CourtShops` (156 px cards, green ring when open, dashed "Coming soon") | yes (already matched) |
| `{Meal} picks` | 2-col cards, 124 px photo, rank badge "#1 today", prep-time chip, 44 px ADD / rust stepper | yes. Same cart store as the shop page; tap the photo for the dish sheet |
| Snack break under ₹50 | orange 24 px card, four mini tiles | yes (cheapest dishes at or under ₹50) |
| Cart bar | 60 px espresso, "2 items · ₹87", "Taamara · ready in ~10 min", orange "View cart →" | yes. Money still from `computeOrderTotals` |
| Bottom nav | 56 px white pill: Home, Shops, Search, Orders | yes. Shops opens the shop page, Search the overlay, Orders the account |

## Feature gap list

| Feature | In canvas | In app before | Backend support | Action |
|---|---|---|---|---|
| Hero with meal and photos | yes | no (small status line) | menu, `popular` | Build (front end) |
| Today's special (shop's note, one dish, "today only") | yes | no | **none**: no field, no callable | **Build (backend needed)**: see below |
| Meal tabs with NOW | yes | yes (menu rail) | menu section→meal mapping exists | Restyle, moved onto Home |
| Order again + repeat | yes | repeat lived inside the account | `planReorder`, diner's own orders listener | Build (front end). Orders are only loaded when the account is open, so Home shows them once they are in memory (see open question) |
| Category grid | yes | section strip | menu sections | Build (front end) |
| Veg filter on picks | yes | yes | n/a | Restyle |
| Under ₹50 | yes | no | prices in menu | Build (front end) |
| Bottom nav | yes | none | n/a | Build (front end) |
| Legal links footer | not shown on the canvas | yes | n/a | **Keep (not in canvas)**: kept at the bottom, because the legal pages must stay reachable |
| Shop cuisine caption ("South Indian · 100% veg") | yes | no | none: no cuisine/tagline field on a shop | Build (backend needed): an optional `tagline` on the shop, editable in Shop admin settings |

## Backend work needed (section 5, waiting for your answer)

1. **Today's special.** Add an optional field on the shop document, for example
   `special: { itemId, note, setAt }`, set by the shop owner in Shop admin (screens 041 and 048), cleared at midnight India time.
   Diners read it from the existing catalogue. No change to orders or money.
2. **Shop caption.** Add an optional `tagline` string on the shop (set in Shop admin settings).
3. Firestore rules: owners may write only their own shop's two fields; tests in `functions/test/rules.test.ts`.

## Open question

"Order again" needs the diner's last orders. Today that listener starts only when the account page opens. Starting it on Home
for signed-in diners reads up to 20 of their own orders per visit. Cost rules say bills must follow orders, so I did not
switch it on; Home shows "Order again" only once orders are already in memory. Tell me if you want it on at load.

## Proof

`diffs/001-Main.png` is design | ours | pixel diff at 390 px. The emulator has Taamara's real menu (90 dishes), none with
photos yet, so photo areas show the section-coloured tile instead. About a third of pixels differ for these reasons: the
missing Today's special card (about 300 px, shifts everything below it up), no photos, and different dish names and prices.
