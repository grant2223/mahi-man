# Mahi Man release: sign-up and posting rebuild, Mahi Man for Business, the console

Paste this whole message into the Mahi Man Mac chat. It covers the app (iOS and Android), the website and admin (Vercel), and what to test.

## What's already done

- **Database: done, don't run again.** Both updates are already live on Supabase project `srcbzszaiorjztprleux`, applied and checked on 8 Dec:
  - `business_accounts` (Business plan tables, no booking fee for Business accounts, ABN-only workers, statement, admin money list).
  - `console_speed` (price that wins, saved quotes, customers and reminders, regulars, budget and staff limit).
  The files are in the code as `supabase/migrations/20261208_business_accounts.sql` and `20261208b_console_speed.sql`, for the record only.
- **Code:** it's in a git bundle at `_release/onboarding-business.bundle` in this repo (`~/Documents/GitHub/mahi-man`). It's 36 commits on top of `86dfb46`, the commit your `main` is on now. It was built and tested in the cloud, and could not be pushed to GitHub from there.

## Steps

1. **Read and check.** Read `CLAUDE.md` first. Run `git status`: the deleted files under `ios/App/App/public/assets` are old build output. Restore them with `git checkout -- ios/App/App/public` so main is clean.
2. **Bring the code in:**
   ```
   git fetch _release/onboarding-business.bundle mock-onboarding:release/onboarding-business
   git checkout main
   git merge --ff-only release/onboarding-business
   ```
   It must fast-forward. If it doesn't, stop and tell Grant what's different. Don't force anything.
3. **Check it builds:** `npm ci` if needed, then `npm run build` and `npx oxlint` (or `npm run lint`). The build must pass with no type errors.
4. **Check what's live before shipping.** Don't rebuild anything that already exists:
   - The live database has the functions `business_mine`, `business_jobs`, `business_regulars`, `price_insight`, `quote_template_for`, `my_customers` and `remind_customer`.
   - It has the triggers `business_job_guard` and `business_budget_watch` on `jobs`.
   - `settings.business_seats` = 5.
5. **Bump the build numbers** to the next unused ones: iOS `CURRENT_PROJECT_VERSION` 60 (was 59), Android `versionCode` 37 (was 36). Keep `versionName`/`MARKETING_VERSION` at 1.0.1 unless the store needs a new one; 1.0.1 (59) was pulled from review.
6. **Push `main` to GitHub.** Vercel deploys the website, `/console`, `/business` and admin from `main`.
7. **Build the apps:** `npm run ios` and `npm run android`, then the iOS archive and Android `.aab` the usual way. Submit to TestFlight and Play internal testing first, not straight to review.
8. **Run the real-world test below** on the TestFlight build and on the live website, before submitting for review. If anything fails, fix it, rebuild and test again from the top.
9. **Store review.** Only after every test passes: submit 1.0.1 (60) to App Review and Android 37 to production review. Update the store notes in `store/` with this build.

## What's in this release

- **Sign-up first.** Email, then a 6-digit code, then first name, last name and mobile (country code plus number), then straight into posting. No forced full profile.
- **Posting.**
  - Helping hand: Who, When and where (Now or Pick a date with scroll wheels, map, Use my current location), What needs doing (photos or video required), Price (for the job or by the hour, cash or bank transfer, booking fee shown), then Post.
  - Tradie: Who, When and where, Which trade, What kind of job, "Do you prefer a lower price or better quality?" (real price range per level, Best quality is Premium tradies only), then "Tell the tradies about it" with photos and Post my job. That's 5 steps.
  - A "While you wait" section after posting asks for a photo and the ID check, due in 24 hours.
- **Workers.**
  - The Do work page shows jobs to everyone, with Sign in and Join now.
  - Join collects name, mobile and location.
  - "Before your first job" is one run: selfie, ID (passport, driver licence or national ID), and how to get paid. It returns to the job afterwards.
- **One look.** White pages, one button shape, and lifted white choice cards. Payment, Plus and thank-you screens are now white too.
- **Mahi Man for Business, $599 a year.** No booking fees for the owner and staff, up to 5 people, a monthly statement with every worker's ABN (download for the bookkeeper), and ABN-only workers. Paid by bank transfer with a BIZ- reference. Admin money list has Mark paid and Not received.
- **Business page:** a new hero, the console section, and Get Business buttons.
- **The console, `mahiman.app/console`.**
  - Tradies: Overview, Jobs (one-click quote with their usual price filled in, plus the price that wins), Customers (Remind them), and Billing (10% of a job won, up to $100, paid by bank transfer).
  - Business plan customers: Overview (Needs you, Today, Spend, Regulars with Book again), Jobs (Repeat weekly), Statement, Staff, and Your business (monthly budget and staff limit).
- **Copy corrections:**
  - No "free" posting claims.
  - No booking fee on tradie jobs for customers.
  - Level names are Lowest price / Good value / Best quality everywhere.
  - No "within minutes" promises.

## Real-world test (every path, including the wrong ones)

Run each one on the TestFlight build and on the website, with real accounts. Write down what you saw for each.

**Customer**
- **Sign up and post:**
  - Sign up with a new email.
  - Enter a wrong code first (it must say so), then the right one.
  - Enter name and mobile, then land on "Who do you need?".
- **Helping hand job:**
  - Choose Now, then Pick a date with the wheels.
  - Use my current location, then type an address. Then deny location and check it still works.
  - Try to go on with no photo (it must ask for one), then add one.
  - Set a price for the job and by the hour, cash and bank transfer. Check the booking fee matches the live settings (10%, min $2, max $10).
  - Post it. Check the "While you wait" photo and ID check, due in 24 hours.
- **Tradie job, Plumbing, Blocked drain:**
  - The job must say Plumbing, not Handyman.
  - Each level shows its price. Best quality without Plus goes to Plus.
  - Post it with a photo.
  - There must be no booking fee on the tradie job.
- **Cancel:** cancel a posted job and check what it says.

**Worker**
- **Join and first job:**
  - On Do work while signed out, tap a job: it asks to sign up first.
  - Join with name, mobile and location.
  - Tap I'm available. It runs the selfie, the ID (try each ID type) and pay details, then returns to the same job.

**Business plan**
- **Get it:** Settings, then Mahi Man for Business, then name and ABN.
  - Try a wrong ABN: it must refuse.
  - Save and pay, add a transfer receipt, then confirm. Business must be on.
- **Admin:** in the money list, the BIZ- order shows. Mark paid: the receipt email arrives and the plan is on for 12 months.
- **Staff:**
  - Add a staff email that already has an account; they get the alert.
  - Add one that doesn't; they link when they sign up.
  - Remove one (it asks first).
  - Try a 6th person: it must refuse.
- **Staff limit and budget:**
  - Set a $200 staff limit. As staff, post a $300 job: it must be stopped with the owner's name. Post a $150 job: it goes through.
  - Set a budget below this month's spend, then post a job. The owner gets one "Over your monthly budget" alert.
- **No fee:** the booking fee shows Free on the price screen for the owner and staff.
- **ABN-only:** with ABN-only on, a worker without a valid ABN must not see the business's jobs.
- **Statement:** pick last month and this month. Download the file and open it in Numbers or Excel.

**Console on a computer, `mahiman.app/console`**
- **Tradie account:**
  - New jobs arrive with a chime.
  - Quote one: the price and included text are filled in the second time for the same kind of job. Pressing Enter sends it.
  - Waiting and Won tabs.
  - Customers: Remind them works once, then says when.
  - Billing: Pay the fee, which shows in admin.
- **Business account:**
  - Overview numbers match the jobs.
  - Today shows booked jobs.
  - Book again opens the job filled in with that worker asked first.
  - Repeat weekly shows Repeats.
  - Search finds a job, a person and a suburb.
- **Signed out:** `/console` asks to sign in.

**Everyone**
- **Plus:** pay screen, receipt and Confirm payment. The screen must be white, not dark green.
- **Invoice:** pay one by bank transfer.
- **Layout:** every screen at iPhone SE and iPhone Pro Max sizes. No button hidden under the home bar, no half screens, nothing overlapping.

Repeat this test after every fix, and after every future build, before it goes live.
