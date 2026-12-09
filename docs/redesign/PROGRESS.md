# Redesign progress

Source of truth: the design canvas (`design/canvas/`, not committed). Build one screen at a time: study, gap list, build, prove it matches (screenshot + pixel diff in `docs/redesign/diffs/`), check nothing broke, commit.

Status key: `[x]` built and checked, `[~]` partly built (see note), `[ ]` not started.


### Customer app — apps/customer

- [~] 001 `Main.dc.html` — 01 Home (390×2900). Built and checked on the phone width; diff: `diffs/001-Main.png`. Left: Today's special card (needs backend, see notes), shop cuisine caption (needs a field), real dish photos (Taamara has none yet), PC layout.
- [~] 002 `Search.dc.html` — 02 Search: suggestions, results, no results (390×1500) Built (no check yet): best match card, result list, Sort / Veg / Open now chips; `apps/customer/src/features/search/SearchOverlay.tsx`.
- [~] 003 `Category.dc.html` — 03 Category: Boba & Drinks (390×1780) Built (no check yet): tinted header, section chips, filters, 2-column grid; Home tiles open it. Left: Notify me, tea-time pairing strip.
- [~] 004 `Storefront.dc.html` — 04 Full menu: Taamara (390×2900) Built (no check yet): dark shop header, sticky section chips with scroll spy, sections in order, canvas dish rows. Left: tagline (needs a field), "Showing 4 of 10 sections" footer not needed (all sections show).
- [~] 005 `Dish.dc.html` — 05 Dish sheet with add-ons (390×1120) Built (no check yet): big photo, note chips, Goes well with add-ons, sticky add bar. Left: ingredient chips line (no field). Dish and cart sheets now load on first open to keep the first load small.
- [~] 006 `Cart.dc.html` — 06 Cart and checkout (390×1640) Built (no check yet): plum shop card, photo lines, Forgot something, dashed coupon, totals card, Place order button. Left: Pay with UPI/Card/Netbanking choice (Razorpay picks the method), per-item Qrave fee line (fee is per order).
- [~] 007 `Tracking.dc.html` — 07 Order placed and tracking (390×1040) Built (no check yet): dark panel, big token, paid pill, progress nodes with ETA, items card with Receipt / Report. Shared Sheet got an optional `dark` style.
- [~] 008 `Account.dc.html` — 08 Account and order history (390×1080) Built (no check yet): plum profile card with points, Favourites / Coupons / Help tiles, recent order cards (photos, status, Receipt, Reorder), settings rows. Phone number not shown (not stored).
- [~] 009 `ComingSoon.dc.html` — 09 Coming soon: shops joining later (390×900) Built (no check yet) as a sheet: dashed card with initials, Hungry now (Order), Also coming soon. Left: "Tell me when it opens" (needs a backend list).
- [~] 010 `Reload.dc.html` — 14 Reload animation (Qrave tawa) (390×844) Built (no check yet): "Heating the tawa…" screen (`features/ui/Reload.tsx`), shown only while the shop list takes over 0.3 s and never past 8 s.
- [~] 011 `SignIn.dc.html` — Sign in, create account, forgot password (390×1100) Built (no check yet): Welcome screen (Google, Create free account, I already have an account, perks card). Log in / create / forgot forms keep their existing layout.
- [~] 012 `PayFlow.dc.html` — Checkout: details, coupons, payment states (390×1000) Built (no check yet): details sheet and sign-in fields restyled (white 52px fields, orange primary). Left: coupons / confirming / failed / counter-mode / paused states keep their current layout.
- [~] 013 `ReadyAlerts.dc.html` — Token ready, several shops, alerts, report a problem (390×1000) Built (no check yet): full-screen green READY TO COLLECT token with Done. Left: part-refunded card, phone alerts and order-bar variants keep their current look.
- [~] 014 `OrdersReceipt.dc.html` — Orders list and receipt (390×1150) Built (no check yet): order cards (photos, status, Receipt, Reorder), Orders and Spent tiles, filters. Left: Visits tile and "Your usual" strip, receipt layout unchanged.
- [~] 015 `AccountSettings.dc.html` — Profile, notifications, privacy, help (390×1050) Built (no check yet): big in-page page titles on every account page, white 52px fields. Profile fields otherwise as before.
- [~] 016 `InboxFavs.dc.html` — Inbox, favourites, coupons and points (390×900) Built (no check yet): same page titles and cards; inbox / favourites / coupons layouts unchanged inside.
- [~] 017 `MoreStates.dc.html` — Offline, closed, paused, empty results, legal (390×780) Partly: offline pill already matches; maintenance / paused banners keep their current look.
- [~] 018 `Desktop.dc.html` — 11 Desktop home (1440×1900) Built (no check yet): desktop frame (`features/layout/DesktopFrame.tsx`): top bar with search, status chip and account, menu list on the left, Your order panel on the right (steppers, totals, Pay), page in the middle.
- [~] 019 `DeskSearch.dc.html` — Search (1440×1250) Partly: the desktop frame (menu list, top bar, Your order panel) wraps this page at 1024 px and up; the page itself is the phone layout widened, not re-laid-out like the canvas.
- [~] 020 `DeskCategory.dc.html` — Category: Boba & Drinks (1440×1300) Partly: the desktop frame (menu list, top bar, Your order panel) wraps this page at 1024 px and up; the page itself is the phone layout widened, not re-laid-out like the canvas.
- [~] 021 `DeskStorefront.dc.html` — Full menu: Taamara (1440×3500) Partly: the desktop frame (menu list, top bar, Your order panel) wraps this page at 1024 px and up; the page itself is the phone layout widened, not re-laid-out like the canvas.
- [~] 022 `DeskDish.dc.html` — Dish details (1440×1000) Partly: the desktop frame (menu list, top bar, Your order panel) wraps this page at 1024 px and up; the page itself is the phone layout widened, not re-laid-out like the canvas.
- [~] 023 `DeskCart.dc.html` — Cart and checkout (1440×1150) Partly: the desktop frame (menu list, top bar, Your order panel) wraps this page at 1024 px and up; the page itself is the phone layout widened, not re-laid-out like the canvas.
- [~] 024 `DeskTracking.dc.html` — Order tracking (1440×900) Partly: the desktop frame (menu list, top bar, Your order panel) wraps this page at 1024 px and up; the page itself is the phone layout widened, not re-laid-out like the canvas.
- [~] 025 `DeskAccount.dc.html` — Account and orders (1440×950) Partly: the desktop frame (menu list, top bar, Your order panel) wraps this page at 1024 px and up; the page itself is the phone layout widened, not re-laid-out like the canvas.
- [~] 026 `DeskComingSoon.dc.html` — Coming soon shops (1440×820) Partly: the desktop frame (menu list, top bar, Your order panel) wraps this page at 1024 px and up; the page itself is the phone layout widened, not re-laid-out like the canvas.
- [~] 027 `DeskSignIn.dc.html` — Sign in and accounts (1440×1000) Partly: the desktop frame (menu list, top bar, Your order panel) wraps this page at 1024 px and up; the page itself is the phone layout widened, not re-laid-out like the canvas.
- [~] 028 `DeskPayFlow.dc.html` — Checkout steps (1440×950) Partly: the desktop frame (menu list, top bar, Your order panel) wraps this page at 1024 px and up; the page itself is the phone layout widened, not re-laid-out like the canvas.
- [~] 029 `DeskReadyAlerts.dc.html` — Ready, alerts, report a problem (1440×950) Partly: the desktop frame (menu list, top bar, Your order panel) wraps this page at 1024 px and up; the page itself is the phone layout widened, not re-laid-out like the canvas.
- [~] 030 `DeskOrdersReceipt.dc.html` — Orders and receipt (1440×1100) Partly: the desktop frame (menu list, top bar, Your order panel) wraps this page at 1024 px and up; the page itself is the phone layout widened, not re-laid-out like the canvas.
- [~] 031 `DeskAccountSettings.dc.html` — Account settings and help (1440×1000) Partly: the desktop frame (menu list, top bar, Your order panel) wraps this page at 1024 px and up; the page itself is the phone layout widened, not re-laid-out like the canvas.
- [~] 032 `DeskInboxFavs.dc.html` — Inbox, favourites, coupons (1440×900) Partly: the desktop frame (menu list, top bar, Your order panel) wraps this page at 1024 px and up; the page itself is the phone layout widened, not re-laid-out like the canvas.
- [~] 033 `DeskMoreStates.dc.html` — More states and edge cases (1440×780) Partly: the desktop frame (menu list, top bar, Your order panel) wraps this page at 1024 px and up; the page itself is the phone layout widened, not re-laid-out like the canvas.
- [~] 034 `States.dc.html` — 10 Loading, empty, closed, error and sold-out states (1340×1060) Not a separate page: loading, empty, closed, paused and sold-out states exist across the app; not matched one by one.
- [~] 035 `System.dc.html` — 12 Design system (1210×1200) Reference only: the colours and type are in `packages/design/qrave.css`; nothing to build.

### Shop admin — apps/admin

- [~] 036 `OwnerLogin.dc.html` — Sign-in, wrong login, first-time invite (1280×900) Built (no check yet): split brand panel + plain form, no 3D rupees; code `apps/admin/src/login/OwnerLogin.tsx`.
- [~] 037 `OwnerHome.dc.html` — O1 Owner home (1280×900). Built and checked; diff `diffs/037-OwnerHome.png`, notes `screens/037-OwnerHome.md`. Pause orders, Today's special card and the problem-reported row are now built (rules and action added).
- [~] 038 `OwnerMenu.dc.html` — O2 Menu manager (1280×900). Built and checked; diff `diffs/038-OwnerMenu.png`, notes `screens/038-OwnerMenu.md`. Stock toggle and app price line now built. Left: drag to reorder, side edit panel (039).
- [~] 039 `OwnerMenuEdit.dc.html` — Sections, meal tabs, dish editor (1280×1000). Built and checked in a browser (order sections, edit section, edit dish, remove confirm); notes `screens/039-OwnerMenuEdit.md`. Also fixed add dish / add section / reorder sections (were failing); journey P covers it. Left: inline side panel on desktop.
- [~] 040 `OwnerMoney.dc.html` — O3 Money: day, week, month, compare (1280×2500). Built and checked in a browser (all controls); notes `screens/040-OwnerMoney.md`. Left: counter order count per day, average-order tab, busiest-time row.
- [~] 041 `OwnerSpecial.dc.html` — Today's special (1280×900) Built (no check yet): dish picker, note, show-until chips, Save / Switch off, live preview card; backend SET_SPECIAL + customer Home card.
- [~] 042 `OwnerSettings.dc.html` — O5 Settings: shop details and kitchen app login (1280×920). Built and checked in a browser; notes `screens/042-OwnerSettings.md`. Left: prefilled kitchen email.
- [~] 043 `PhoneOwnerLogin.dc.html` — Sign-in (phone) (390×844) Same component as 036 (form only on a phone).
- [~] 044 `PhoneOwnerHome.dc.html` — P1 Home on a phone (390×1360). Same component as 037; diff `diffs/044-PhoneOwnerHome.png`. Same three items left.
- [~] 045 `PhoneOwnerMenu.dc.html` — P2 Menu on a phone (390×1420). Same component; diff `diffs/045-PhoneOwnerMenu.png`. Same items left.
- [~] 046 `PhoneOwnerMenuEdit.dc.html` — Sections and dish editor (phone) (390×1100). Same code as 039, checked at 390 wide.
- [~] 047 `PhoneOwnerMoney.dc.html` — P3 Money on a phone (day, week, month, compare) (390×2060). Same component, checked at 390 wide.
- [~] 048 `AdminSpecial.dc.html` — O4 Today's special on a phone (390×1100) Same page as 041 on a phone (reached from the Home card).
- [~] 049 `PhoneOwnerSettings.dc.html` — P4 Settings on a phone (390×1260). Same component as 042, checked at 390 wide.

### Kitchen app — apps/vendor

- [~] 050 `KitchenPick.dc.html` — Pick or switch kitchen (1366×900) Built (no check yet): bigger heading, orange-ringed kitchen cards.
- [~] 051 `KitchenStart.dc.html` — K1 Sign in and start service (1366×900) Built (no check yet): split sign-in with the three steps (`apps/vendor/src/login/KitchenLogin.tsx`), orange Start service.
- [~] 052 `KitchenBoard.dc.html` — K2 Live order board (new-order alarm) (1366×900) Built (no check yet): canvas ticket cards (peach new, timers, "Accept · start cooking", "Ready · call A-39"), green Ready column with big tokens, "To make now" side panel, "+ New order" and "N out" buttons. Phone swipe tickets not restyled yet.
- [~] 053 `KitchenCounter.dc.html` — K4 New order from the kitchen, and stock (1366×900) Partly: kitchen top bar button is "+ New order"; the order sheet itself keeps its current layout.
- [~] 054 `KitchenReject.dc.html` — K3 Reject and refund (1366×900) Built (no check yet): "Reject order 47?" with two-column reasons, Keep order / Reject and refund. No money shown (kitchen rule).
- [~] 055 `KitchenToday.dc.html` — K5 Today: orders, wait time, pause (no money) (1366×900) Built (no check yet): white stat cards, cooking now, app-vs-counter bar, typical wait, finished list. No money.
- [~] 056 `KitchenExtras.dc.html` — Court message, undo, swipe, offline (1366×900) Partly: undo bar and announcement bar exist; layout not changed.
- [~] 057 `KitchenPickPhone.dc.html` — Pick kitchen (phone) (390×900) Same picker, phone width.
- [~] 058 `KitchenStartPhone.dc.html` — Sign in and start (phone) (390×844) Same sign-in and start, phone width.
- [~] 059 `KitchenPhone.dc.html` — K6 Order board on a phone (390×844) Partly: phone board keeps swipe tickets (restyle of SwipeTicket not done).
- [~] 060 `KitchenCounterPhone.dc.html` — New order (phone) (390×1100) Partly: same sheet as tablet.
- [~] 061 `KitchenRejectPhone.dc.html` — Reject and refund (phone) (390×844) Same sheet at phone width.
- [~] 062 `KitchenTodayPhone.dc.html` — Today (phone) (390×1000) Same sheet at phone width.
- [~] 063 `KitchenControls.dc.html` — K7 Kitchen controls and no-internet (390×844) Built (no check yet): New order / Today / Stock / Pause / sound rows as white cards; red "No internet · reconnecting" banner.
- [~] 064 `KitchenExtrasPhone.dc.html` — Court message, undo, swipe (phone) (390×844) Partly: same as tablet.
- [~] 065 `KitchenBill.dc.html` — K8 Printed bill with pickup coupon (420×1000) Already the 80 mm bill with GST lines and tear-off pickup coupon; left as is (shows board prices, no Qrave fee).

### Company console — apps/master

- [~] 066 `MOverview.dc.html` — 1 Overview: needs-you inbox, company today (1440×1340) Built (no check yet): Needs you list (stuck tickets, paused shops, maintenance, payments off), today KPIs incl. Qrave fee, shops grid; `features/overview/Overview.tsx`. Left: revenue-by-month chart and Locations card (need a finance series), Books/Inventory alerts, search box.
- [~] 067 `MFinance.dc.html` — 2 Finance: the whole year, ₹1 fee + commission (1440×1660) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 068 `MBooks.dc.html` — 3 Books: spends and earnings ledger (1440×1280) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 069 `MInventory.dc.html` — 4 Inventory: devices and supplies (1440×1300) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 070 `MLocations.dc.html` — 5 Locations: campuses, add a new one (1440×1000) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 071 `MLive.dc.html` — 6 Live orders across every kitchen (1440×900) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 072 `MShops.dc.html` — 7 Shops: live, coming soon, go-live checklist (1440×1050) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 073 `MShopSetup.dc.html` — Shop setup: add shop, logins, invites, remove (1440×1350) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 074 `MPayments.dc.html` — 8 Payments: health, refunds, payouts (1440×1260) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 075 `MMoneyHealth.dc.html` — Money health: sweeper, Razorpay checks, alerts (1440×1300) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 076 `MSettings.dc.html` — 9 Settings: switches, fee, team (1440×1180) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 077 `MGrowth.dc.html` — 10 Growth: customers, coupons, messages (1440×1100) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 078 `MCustomers.dc.html` — Customers: groups and detail (1440×1100) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 079 `MMessages.dc.html` — Messages: audiences, channels, schedule, history (1440×1500) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 080 `MCoupons.dc.html` — Coupons: all codes and statuses (1440×1100) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 081 `MInsights.dc.html` — 11 Insights: day, week, month, compare (1440×1220) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 082 `MLogin.dc.html` — 12 Sign-in (Qrave team only) (1440×900) Built (no check yet): split sign-in for the Qrave team (`login/MasterLogin.tsx`).
- [~] 083 `MOverviewPhone.dc.html` — P1 Overview: needs-you inbox, company today (390×2950) Same page on a phone (single column).
- [~] 084 `MFinancePhone.dc.html` — P2 Finance: the whole year, ₹1 fee + commission (390×2600) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 085 `MBooksPhone.dc.html` — P3 Books: spends and earnings ledger (390×2480) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 086 `MInventoryPhone.dc.html` — P4 Inventory: devices and supplies (390×2380) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 087 `MLocationsPhone.dc.html` — P5 Locations: campuses, add a new one (390×1900) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 088 `MLivePhone.dc.html` — P6 Live orders across every kitchen (390×1800) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 089 `MShopsPhone.dc.html` — P7 Shops: live, coming soon, go-live checklist (390×2200) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 090 `MShopSetupPhone.dc.html` — Shop setup (phone) (390×2900) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 091 `MPaymentsPhone.dc.html` — P8 Payments: health, refunds, payouts (390×2570) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 092 `MMoneyHealthPhone.dc.html` — Money health (phone) (390×2700) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 093 `MSettingsPhone.dc.html` — P9 Settings: switches, fee, team (390×1700) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 094 `MGrowthPhone.dc.html` — P10 Growth: customers, coupons, messages (390×2400) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 095 `MCustomersPhone.dc.html` — Customers (phone) (390×2600) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 096 `MMessagesPhone.dc.html` — Messages (phone) (390×3100) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 097 `MCouponsPhone.dc.html` — Coupons (phone) (390×2600) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 098 `MInsightsPhone.dc.html` — P11 Insights: day, week, month, compare (390×2300) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
- [~] 099 `MLoginPhone.dc.html` — P12 Sign-in (Qrave team only) (390×1200) Same form on a phone.
- [~] 100 `MMorePhone.dc.html` — P13 More: every section (390×1400) Partly: new console shell (canvas rail, headings, KPI tiles, sign-in); this page body keeps its existing layout, not yet matched to the canvas.
