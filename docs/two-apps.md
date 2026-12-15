# Two apps, one backend (15 Dec 2026)

**Mahi Man** (App 1, `com.mahiman.app`): customers and casual workers. Get help / Do work stays as it is.
**Mahi Man for Business** (App 2, `com.mahiman.business`): tradies, sole traders and companies. Leads, Quotes,
Messages, Profile, Billing. On a computer it is the console (`/console`), the same screens laid out wide.
The plan names do not change: the $599 a year "Mahi Man for Business" customer plan stays in App 1 with its name.

Same Supabase project (`srcbzszaiorjztprleux`), same accounts, same Admin. No new tables for people or jobs.

## How it is built

- One codebase. `VITE_APP=business` builds App 2; `src/lib/app.ts` exports `isBizApp`. In development,
  `?app=business` (kept in localStorage `mm-app`) shows App 2 in the browser.
- App 2 native projects live in `apps/business/ios` and `apps/business/android`, with their own
  `capacitor.business.config.ts` (appId `com.mahiman.business`, appName "Mahi Man for Business", webDir `dist-business`).
- App 2 routes: `/leads`, `/quotes`, `/messages`, `/profile`, `/billing`. Tab bar `BizTabBar`.

## What App 2 reuses (nothing rebuilt)

| Tab | Existing pieces |
|---|---|
| Sign in | `ui/Auth.tsx` (same accounts; an App 1 account signs straight in) |
| Setup | `worker/TradeSetup.tsx` (sole trader or company, details, services, areas, licences, done) |
| Leads | `TradeFeed`, `TradeJob` (`worker/Trade.tsx`), `available_jobs_v2`, `locked_best_jobs`, `get_lead` when `leads_on` |
| Quotes | `TradeQuotes`, `TradeWaiting`, `QuoteClosed`, `offer_job`, `quote_change`, `quote_template_for` / `_save` |
| Messages | `ui/Messages.tsx`, `ui/Chat.tsx`, `my_threads` |
| Profile | `BusinessPage` (video, logo, about), work photos, `AreasStep`, `Credentials`, `TopApply` |
| Billing | `TradePlan`, `PayFees`, `TradeJoin` (Premium and launch offers), `my_leads` |

How a business pays follows Admin: `leads_on` on = price per lead shown before they take it; off = a fee when they win.

## What leaves App 1

- "Are you a business?" after sign-up (`TradieAsk`), the "Are you a tradie?" panel and "Your trade work" rows on
  Profile, trade jobs in the Do work feed, `/work/trade`, `/work/page`, `/work/top`, `?trade=` screens.
- In their place: one row, "Run a business? Get Mahi Man for Business", opening the store page for the device.
- Customers still post trade jobs and get quotes, business pages, videos and portfolios exactly as now.

## Backend changes (need Grant's OK before running)

1. `push_tokens.app` (`'mahiman'` default, or `'business'`). Lead alerts go to `business` tokens, job alerts to `mahiman`.
2. `send-push` uses the right Apple topic for each token (`com.mahiman.app` or `com.mahiman.business`).
3. Admin shows which app(s) each person uses (from `push_tokens.app` and last sign-in per app).
4. `lead_prices` gets an Admin field (it exists as a setting but has no editor).

## Stores

- New App Store app and Play app under the same accounts. Listing shows leads, quotes and billing (Apple 4.3).
- App 1 update and App 2 go out together, so no business tools go missing in between.

## Mocks (15 Dec 2026, waiting for Grant's approval)

Screenshots of the real app on this branch are in `mocks/business-app/` (numbered in order).
On the dev server: `?app=business` shows Mahi Man for Business, `?app=mahiman` goes back; `?demo=1` adds sample leads and quotes
(dev only, never in a store build); `/leads?welcome` shows the not-set-up page.

Built so far for the mocks:
- `src/lib/app.ts`: which app this is (`VITE_APP=business` for store builds) and `openBizApp()` (store page from Admin settings
  `biz_app_store_url` / `biz_play_store_url`, else the business website).
- `src/bizapp/BizApp.tsx`: front page, sign in, not-set-up page, and the five tabs, all reusing the existing tradie screens.
- Mahi Man: "Are you a tradie?" and "Your trade work" on Profile are replaced by one "Run a business? Get Mahi Man for Business" row.
  Do work shows no trade jobs, quotes or trade fees; the after-sign-up "Are you a tradie?" question only runs in the business app.
- Fixed on the way: the back arrow on a job's photo was white on white; it now has a dark round backing.

Open for Grant: both apps' Profile now shows two things called "Mahi Man for Business" (the app row under Do work, and the
$599 plan under Get help), because the plan keeps its name.
