# Getting Mahi Man live on the App Store and Google Play

What's ready, and what's left. Ticked items are done.

## 1. Do now (no domain or Stripe needed)

### Google Play
- [x] Play Console: Find Fit People Ltd organisation account. App "Mahi Man: Need a hand?" (com.mahiman.app).
- [x] Store listing, graphics (mascot images labelled as AI-made), App content and Data safety all filled in.
- [x] Reviewer sign-in: review@mahiman.app. Its code is in `~/Mahi Man Android Keys/store-review-sign-in.txt` (no email is sent for this address).
- [x] Android notifications: Firebase project "mahi-man" (no Analytics), `android/app/google-services.json`, key in the Supabase secret `FCM_SERVICE_ACCOUNT`.
- [x] Location foreground-service declaration with the demo video (`google-play/location-sharing-demo.mp4`, shared from Google Drive).
- [x] **Live on Google Play** in Australia and New Zealand since 12 Nov 2026. **versionCode 15** (Your profile at sign-up, with its Data safety update) live 14 Nov 2026. **versionCode 18** (Snap it, licence scan, Profile tab) live 16 Nov 2026. **versionCode 19** (Plus paid by bank transfer) sent for review 16 Nov 2026. Earlier releases: 3, 4, 5, 6, 7, 8 (replaced by 10 in review), 10, 12, 14, 15, 16, 17. 9, 11 and 13 were never uploaded.
- [x] **Store icon and feature graphic** updated 14 Nov 2026: house logo off the shirt, and the feature graphic. The feature graphic was remade 16 Dec 2026 with the locked line "Get Help On Demand. Make your life easier."; upload it with the next release.
- [ ] Play needs the **trader status declaration** by February 2027 (Play Console banner). It's a legal declaration, so you do it.
- [ ] Optional: App content, Target audience, tick "Restrict users that Google has determined to be minors".
- [ ] Internal testing release (draft): add tester emails if you want a private Android build before launch.

**Back up `~/Mahi Man Android Keys`** (upload key, keystore.properties, reviewer sign-in) somewhere safe, like a password manager or an encrypted drive. Every Play update must be signed with the upload key. If it's lost, Google can reset it, but that takes days.

### App Store
- [x] **Version 1.0 with build 40** waiting for App Store review since 15 Nov 2026. It replaced build 28, which waited from 12 to 15 Nov; that submission was cancelled to ship the latest code. Review notes say gift cards, top-ups, Mahi Man Plus and the tradie plans are fees for real-world jobs, paid outside in-app purchase. Leave it in review; newer builds go with the next version.
- [x] **TestFlight, Cairns pilot group** (public link https://testflight.apple.com/join/XSdk2dnn): builds 27, 28, 29, 30, 31, 33, 35, 37, 38, 40, 41 and 42 are approved for beta testing (40, 41 and 42 approved on submission, 14 to 16 Nov 2026). **Build 39** (tradie plans) added 14 Nov 2026, beta review sent. 32, 34 and 36 were never uploaded.
- [ ] When Apple approves 1.0: set `app_store_url` in Admin → Settings so the website and /get send iPhones to the App Store instead of TestFlight.
- [x] App Review Information: tick sign-in required and enter review@mahiman.app with the code from `store-review-sign-in.txt` as the password. Note: "Enter the email, tap Email me a code, then type the code. No email is sent for this address."
- [x] In App Store Connect → **App Privacy**: answer the questionnaire (same data as the Play Data safety table in `google-play/listing.md`; none used for tracking).
- [x] **App Information → Content Rights**: tick that you have the rights to the content.
- [x] **Pricing and Availability**: Free, Australia and New Zealand.

## 2. When mahiman.app is live

- [x] `mahiman.app` and `www.mahiman.app` are live on Vercel (checked 14 Nov 2026).
- [ ] `mahiman.com.au` doesn't load yet: add it in Vercel and set its DNS.
- [ ] Set up email for hello@mahiman.app (no MX record on mahiman.app as of 14 Nov 2026) (e.g. Google Workspace or forwarding with ImprovMX). It's the contact email on both stores, and Apple and Google email it.
- [x] App Store and TestFlight links switched to mahiman.app (support, marketing, privacy policy) on 14 Nov 2026 with `node store/apple-go-live.mjs`.
- [x] In Play Console, website, privacy policy and account-deletion URLs moved to mahiman.app (13 Nov 2026; privacy and data safety sent for review).

## 3. When Stripe is ready

- [ ] Stripe account activated (business details, bank account). Turn on **Connect** (Express accounts) for worker payouts.
- [ ] Add the secret key to Supabase: Project settings → Edge Functions → Secrets → `STRIPE_SECRET_KEY` = `sk_live_…`.
- [ ] Admin → Settings: paste the publishable key (`pk_live_…`), then turn off Pilot mode and/or turn on the booking fee.
- [ ] Redeploy the `api` edge function (also puts "MAHI MAN" on card statements).
- [ ] Update the App Store review notes and the Play "App access" note: they currently say there are no in-app payments.
- [ ] Play → App content → Financial features: add "service payments processed by a third party".
- [x] Worker payout setup works from the apps (Stripe returns to mahiman.app/payouts-done, and the app re-checks).

Card payments for real-world services (jobs done in person) are allowed outside Apple's and Google's in-app purchase systems, so Stripe is fine on both stores.
Mahi Man gift cards are the same: they only pay for real-world jobs (the worker and the booking fee), so they're sold outside in-app purchase too. If a reviewer asks, say that.

## Pricing (all set in Admin → Settings)

- **From 16 Dec 2026 (Plus rule on, `plus_rule_on`):** customers and helping-hand workers pay nothing on jobs under $100, and there are no booking fees. Posting or taking a job of $100 or more needs Plus, $99 a year (60 and over free). Business accounts count as Plus. Tradie jobs are free for customers; tradies pay as below. The launch lines that follow apply only if the rule is switched off.
- **From 16 Dec 2026 (leads on, `leads_on`):** tradies see every job in their trades free and pay per lead to get the customer's details and quote: $20 for jobs under $500, $50 for jobs from $500 to $1,999 (Admin `lead_prices`). Leads come off credit topped up by bank transfer in Mahi Man for Business or the website console. Jobs of $2,000 or more are Premium only; Premium is $999 a year with every lead free. No share of the job price is taken.

Launch pricing (8 Dec 2026):


- Customers: booking fee 10% of the job price, $2 minimum, never more than $10, when they select someone (invoiced while pilot mode is on). Plus $99 a year (yearly only), no booking fees. 60 and over pay none.
- Every worker, tradie and business: Mahi Man takes 10% of the job price or selected quote, never more than $100 a job, invoiced when selected, 7 days to pay. Owing $50 or more stops new jobs and quotes. Premium $97 a month or $970 a year, 0%.
- Every job alerts everyone available nearby at once.
- The App Store link (app_store_url) is set, so the website, /get and emails send iPhones to the App Store instead of TestFlight.

## 4. Submit

- [x] **App Store:** version 1.0 submitted (now with build 53, resubmitted 24 Nov 2026, waiting for review; App Review notes and sign-in unchanged since 22 Nov).
- [x] **Google Play:** live in Australia and New Zealand.
- [x] `play_store_url` and `testflight_url` are set in Admin → Settings, so the website shows Google Play and the iPhone beta. `app_store_url` stays empty until Apple approves 1.0.

## New Zealand

NZ areas (Auckland, Wellington, Christchurch and 11 more) are in the `areas` table with `coming_soon = true`. The apps list them and show a "coming soon" panel there instead of jobs. To open one: add its suburbs, then in Admin → Areas turn it on (`active = true`). NZ prices would need NZD handling and NZ legal pages first.

## Later (not needed to launch)

- **Sign in with Google** on Android (email codes work now).

## Building new versions

- **iOS:** `npm run ios`, bump `CURRENT_PROJECT_VERSION` (last uploaded: 74 on 28 Dec 2026), then archive and upload (Claude does this with the API key) and add the build to the Cairns pilot group.
- **Android:** `npm run android`, bump `versionCode` in `android/app/build.gradle` (last uploaded: 50 on 28 Dec 2026), then `cd android && ./gradlew bundleRelease`. The .aab is in `android/app/build/outputs/bundle/release/`.
- **Latest (29 Dec 2026, Mahi Man 1.0.8 iOS 76 / Android 52):** lime job card on every stage. iOS 76 in App Store review and the Cairns TestFlight group; App Store and Play screenshots 06-done and 08-paid retaken (Play listing saved as a draft). Play: release 52 and the new screenshots sent for review; Business Android 16 sent for review.
- **Earlier (16 Dec 2026, version 1.0.4 build 67 / Android 44, from 37e0d31):** both branches merged (two apps, leads on, Plus rule copy, Business app). iOS 1.0.4 submitted for review with new 6.9 and 6.3 screenshots and a corrected description (no 10% fees); 67 in TestFlight Cairns pilot. Play: release 44 (1.0.4) plus new feature graphic, screenshots and description sent for review 16 Dec.
- **Before (15 Dec 2026, version 1.0.3 build 66 / Android 43):** new Profile (Edit profile, Plus card first, Your account, Do work and Get help sections, Business as its own strip), labels above every form field, errors under their field, lime status bar on Do work. App Store version 1.0.3 (5a51aec6) submitted as e33bc73b, WAITING_FOR_REVIEW; 66 in the Cairns TestFlight group with beta review sent. Android 43 sent to Production review.
- **Before (11 Dec 2026, night, version 1.0.2 build 65 / Android 42):** same as 64/41 but with no offer card in the Do work or Get help feeds (offers only on the Offers page; the feed card was never approved). 64 withdrawn from App Store review and expired in TestFlight; 65 submitted as 1492cf45, WAITING_FOR_REVIEW, in the Cairns TestFlight group and beta review. Android 42 sent to Production review in place of 41.
- **Before (11 Dec 2026, evening, version 1.0.2 build 64 / Android 41):** offers are one Plus benefit (customers and workers, every area, nearest first; Go Plus screen for workers; feed card within 60 km). 63 withdrawn from App Store review; 64 attached to 1.0.2 and submitted as aa2677a7, WAITING_FOR_REVIEW. 64 is in the Cairns TestFlight group and in beta review; 63 expired. Android 41 sent to Production review (40 had already gone live).
- **Before (11 Dec 2026, version 1.0.2 build 63 / Android 40):** Job cancelled and Are you sure screens, lines between list items, offers for Plus, Plus strap, empty screens, console and admin fixes. App Store version 1.0.2 (a870fc97) submitted as 746d6cd9, WAITING_FOR_REVIEW; 63 in the Cairns TestFlight group with beta review sent. Android 40 (1.0.2) sent to Production review the same day.
- **Before (10 Dec 2026, from main, version 1.0.1 build 62 / Android 39):** plain English across the app, payment questions and answers, home buttons. Build 61 withdrawn from App Store review and replaced by 62 (submission 7a51f58c, WAITING_FOR_REVIEW); 62 added to the Cairns TestFlight group with beta review sent. Android 39 uploaded and sent to Production review the same day.
- **Before that (10 Dec 2026, from main 01fb0b8, version 1.0.1 build 61 / Android 38):** live-test fixes, app-wide type, solid rounded icons, business console. Build 61 added to the Cairns TestFlight group and sent to beta review; 1.0.1 submitted to App Store review (submission 996c3f41, WAITING_FOR_REVIEW). Android 38 uploaded by the user and sent to Production review the same day (18 MB: the new category photos in public/hero and public/work).
- **Earlier (8 Dec 2026, from 13e8175, version 1.0.1 build 59 / Android 36):** 1.0 (58) went live on the App Store. Launch pricing: 10% for everyone, customers never more than $10 a booking, workers never more than $100 a job (settings booking_fee_max_cents 1000, provider_fee_max_cents 10000). app_store_url set, so the website, /get and emails send iPhones to the App Store. The worker job screen shows the Mahi Man fee instead of "You keep all of it". 1.0.1 description and review notes now state these fees (the notes had stale 15%, $9.95, 12.5% and $250 figures). 1.0.1 submission 41815b6b was pulled from review the same day (the user has another change for the next build); 1.0.1 waits as DEVELOPER_REJECTED with the new description and notes. Next build is 60 / Android 37. Build 59 could not be added to the Cairns TestFlight group (404). Android 36 (versionName 1.0.1) built, waiting for the Play Console sign-in.
- **Earlier (5 Dec 2026, from 9c8d42e, build 58 after 57 was rejected):** Apple rejected 57 on 4 Dec under guideline 4 (hand-drawn Apple logo on Continue with Apple) and 2.1 (questions about face data, meaning the ID check selfie); the 5.1.1(v) and 3.1.1 points were not raised again. Fix: the button now uses Apple's own logo art (public/apple-logo.png, from appleid.cdn-apple.com), and the privacy policy ID check point now says the selfie is checked by a person, no face recognition or biometric data, private Supabase storage, not shared, deleted when decided or with the account. Reply posted in the App Review thread (store/apple-reply-1.0-dec5.md). iOS 58 attached to 1.0, item resolved, submission 2991bc1e resubmitted (WAITING_FOR_REVIEW), and in TestFlight Cairns. Android versionCode 35 sent for Play review; 34 went live 4 Dec. Release notes: "Continue with Apple now uses Apple's own logo. The privacy policy now explains how the ID check selfie is handled." Camera, microphone and photo permissions unchanged.
- **Earlier (4 Dec 2026, from d44edb0, build 57 replaced 56 in review):** New Profile tab built to the approved mock: your numbers, QR card with Share, four doors (Money, Work, Account, Help), Get your first job, and Register as a tradie on its own. Money, Work and Account open full screen; Settings merged into Account, with Delete account under Safety and Sign out a green button at the bottom. Camera, microphone and photo permissions unchanged. iOS build 57 is on App Store 1.0 (56 removed from review, new submission 2991bc1e waiting for review) and in TestFlight (Cairns pilot, beta review sent). The deletion path in store/apple-reply-1.0.md and the review notes now reads Profile > Account > Delete account under Safety, and the reply sits at the top of the review notes (the old thread closed with its submission). Android versionCode 34 sent for Play review in Production; 33 went live on 4 Dec. Release notes: "A new Profile tab: your numbers, your QR card to share, and four doors for Money, Work, Account and Help. Register as a tradie has its own page. Settings now live in Account, with Delete account under Safety and Sign out at the bottom." leads_on and levels_auto stay off.
- **Earlier (3 Dec 2026, from 40e25a4, build 56 replaced 55 in review):** Sign in button top right of the signed-out home; Privacy, Terms and Help moved to the sign-in screen; a job posted signed out is kept through sign-in; every ask for details has an information dot saying why; home address takes the postcode from the suburb; saves only succeed when the database confirms (red strap on failure); no endless spinners (Try again after 12 s); customers see how many quotes are in, never the limit. iOS build 56 is on App Store 1.0 (55 removed from review, resubmitted, reply in store/apple-reply-1.0.md unchanged) and in TestFlight (Cairns pilot, beta review sent). Android versionCode 33 sent for Play review in Production; 32 went live on 3 Dec. Release notes: "Sign in from the top of the home screen, and post a job before you sign in: it's kept and posts once you're in. Every question about your details has an information dot that says why we ask. Your home address takes the postcode from the suburb, and saves only when it's really saved. No more endless loading: if a screen can't load, you can try again." leads_on and levels_auto stay off until the store build is live.
- **Earlier (3 Dec 2026, from 6d2b231, Apple resubmit):** Apple rejected 1.0 (build 53) on 3 Dec under 5.1.1(v) (account deletion) and 3.1.1 (Plus). Fixes: Delete account is its own row in Settings > Account, directly below Blocked people; saving favourite workers is free for every customer, so Plus is only no booking fees and Top quality tradies. iOS build 55 is on App Store 1.0, resubmitted with a reply to App Review (store/apple-reply-1.0.md), and in TestFlight (Cairns pilot, beta review sent). Build 54 went to TestFlight only. Android versionCode 32 sent for Play review in Production; 31 went live on 3 Dec. Release notes: "Save your favourite workers, free for every customer. Pick the kind of job when you post a trade job, with price guides where we have them. Delete account is now its own row in Account settings." Review notes updated to match (Plus wording, deletion path). leads_on and levels_auto stay off until the store build is live.
- **Before that (24 Nov 2026, from 1203452, new pricing):** iOS build 53 is the build on App Store 1.0, waiting for review (52 removed from review), and is in TestFlight (Cairns pilot). Android versionCode 30 is sent for Play review in Production; 29 went live on 24 Nov. Release notes: "Updated pricing." Edge functions send-email, documents, api and stripe-webhook redeployed the same day.
- **Before that (23 Nov 2026, from 16923b8):** iOS build 52 is the build on App Store 1.0, waiting for review (51 removed from review), and is in TestFlight (Cairns pilot). Android versionCode 29 went live in Production on 24 Nov. Release notes: "Fixes to posting a job."
- **Before that (23 Nov 2026, from 98af849):** iOS build 51 is the build on App Store 1.0, waiting for review (50 removed from review), and is in TestFlight (Cairns pilot, approved for external testing, on the public link). Android versionCode 28 went live in Production on 23 Nov. Release notes: "Post a job in five quick steps. Pay fixed, hourly, daily or per visit, with the usual price shown. Use your current location or pick from address suggestions. Tradie quotes are quicker, and you can follow every quote in My quotes."
- **Before that (22 Nov 2026, from a13225f):** iOS build 50 is the build on App Store 1.0, waiting for review (49 removed from review), and is in TestFlight (Cairns pilot, waiting for beta review). Android versionCode 27 replaced 26 in Production and went live on 22 Nov. They carried the pricing of that time, since replaced (see Pricing below). Release notes: "Updated pricing and payment options".
- **Before that (17 Nov):** build 46 / versionCode 23 (51543aa): Plus, bonus top-ups, bank transfer screen, payment history, branded PDFs. 46 is the build in App Store review.
- **Before that:** build 45 / versionCode 22 (17 Nov, eb5704a); 45 was swapped for 46 in App Store review, and 22 was never sent (replaced by 23). Build 44 / 21 (c834400) and 43 / 20 (07076c9).
