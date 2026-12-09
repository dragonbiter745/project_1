# 040 OwnerMoney (desktop) and 047 PhoneOwnerMoney (phone)

Canvas: `OwnerMoney.dc.html` (1280×2500), `PhoneOwnerMoney.dc.html` (390×2060). Code: `apps/admin/src/finance/Money.tsx` (replaces `Finance.tsx` and `CashHero.tsx`). The shared `ShopFinance` stays for the master console.

## Built
Day / Week / Month with earlier-later arrows (calendar periods, cut off at today); Compare with the period before (on by default, one extra report call); five KPI tiles with change; chart (Food sold / Earnings / Orders) with the previous period as pale bars; best and slowest; where the money came from; day-by-day (hour-by-hour for one day) table with totals and Vs before; due from the court; payments received with bank reference; orders list with search, Show more and CSV; Download report (CSV of the table).

All figures come from the existing `shopReport`, payouts and tickets calls; money is integer paise, formatted at the edge.

## Differences, and why
- **Top dishes** is on demand ("Show top dishes"): it reads every order of the period once (cost rule: no big reads by default).
- **Orders column** counts app orders per day: the per-day series has no counter order count (only counter sales). The totals row and KPI use app + counter.
- **Average order tab** on the chart is left out for the same reason; **Busiest time / Rejected or timed out** rows in "Where the money came from" are replaced by Refunded and Commission, which the report does have.
- The ₹1-per-dish line in the canvas is not shown (the code charges the fee once per order; question open since 038).
- The 3D rupees background of the old Money page is gone (the canvas has none); the sign-in still has it.
- Phone keeps the shell header instead of the canvas's avatar header.
