# Mahi Man for Business: App Store and Google Play text

Bundle and package id: `com.mahiman.business` (iPhone and Android). Same accounts and backend as Mahi Man.
Screenshots: `apple/screenshots-6.9` (1320 × 2868), `apple/screenshots-6.3` (1206 × 2622),
`google-play/screenshots` (1320 × 2640). Made from the real Business app with a test tradie and the dev
sample leads: `SHOT_EMAIL=… SHOT_PASSWORD=… node store/business/make-shots.mjs` (dev server on :5183).

Prices checked against the live settings on 16 Dec 2026: lead $20 for jobs under $500, $50 for $500 to $1,999,
jobs of $2,000 or more for Premium only, Premium $999 a year. Leads are still switched off (`leads_on` = off).

Apple guideline 3.1.3(c): the App Store text has no prices and no way to buy. The Play text may name them.

---

## App Store

**Name** (30 max)
Mahi Man for Business

**Subtitle** (30 max)
Leads and quotes for tradies

**Promotional text** (170 max)
Jobs in your trade and area come straight to your phone. See the whole job, send your quote, and track every customer in one place.

**Description** (4000 max)

Win more jobs from your phone. Mahi Man for Business is for tradies and sole traders across Australia: plumbers, electricians, air conditioning, handymen and every other trade.

JOBS NEAR YOU
When a customer near you posts a job in your trade, it comes straight to your phone. Each job shows its photos, the suburb and distance, when they need it, and the customer's price range: Lowest price, Good value or Best quality.

QUOTE FROM THE JOB
Open the job, set your price and when you can come, add a note if you like, and send it. The customer sees your quote with your business page, your licences and your reviews.

TRACK EVERY QUOTE
See who's still deciding and how long they have, which jobs you've won, and the customers you've worked with. Message a customer once you're booked.

YOUR BUSINESS PAGE
Your logo, a short video, photos of your work and your reviews: what customers see when you quote. Add your ABN, licences and insurance once, and they show on every quote.

WHERE YOU WORK
Choose your home suburb and how far you'll travel, and add any other suburbs you cover. You only get jobs in your area.

SIGN IN YOUR WAY
Sign in with your email and a password, or ask for a code by email instead.

SAFE AND FAIR
• See whether a customer's ID is checked before you quote
• You see the street address only once you're booked
• Reviews both ways
• Report or block anyone, right in the app
• Delete your account any time in the app

Same account as Mahi Man: if you already use Mahi Man, sign in with the same email and everything carries over.

**Keywords** (100 max, commas, no spaces)
tradie,leads,quotes,plumber,electrician,jobs,sole trader,builder,handyman,quote,trade,business,ABN

**Category**: Business (secondary: Productivity)
**Support URL**: https://mahiman.app/support **Marketing URL**: https://mahiman.app/business
**Privacy policy URL**: https://mahiman.app/privacy
**Copyright**: Find Fit People Ltd
**Age rating**: same answers as Mahi Man (no objectionable content; user messaging with report and block).
**Pricing and availability**: Free. Australia (and New Zealand when Mahi Man opens there).

**App Privacy**: same data as Mahi Man (name, email, phone, photos, approximate location from the suburb chosen,
user content, identifiers for push notifications). None used for tracking.

### App Review notes (paste into App Review Information → Notes)

Mahi Man for Business is the tradie side of Mahi Man (same company, same accounts). Tradies get job leads from
customers nearby, send quotes and message customers. All work is done in person at the customer's home, and any
fees are for those real-world jobs, so nothing is sold as an in-app purchase and the app has no price or buy screen.

Sign in: tick "Sign-in required" and use the same review account as Mahi Man (review@mahiman.app). Enter the
email, tap "Email me a code instead", then type the code from App Review Information (no email is sent for this
address). The code itself is kept in App Store Connect only, never in this repo.

Account deletion: Profile → Delete account.

---

## Google Play

**App name** (30 max)
Mahi Man for Business

**Short description** (80 max)
Job leads for tradies. See the whole job, send your quote, win the work.

**Full description** (4000 max)

Win more jobs from your phone. Mahi Man for Business is for tradies and sole traders across Australia: plumbers, electricians, air conditioning, handymen and every other trade.

JOBS NEAR YOU
When a customer near you posts a job in your trade, it comes straight to your phone. Each job shows its photos, the suburb and distance, when they need it, and the customer's price range: Lowest price, Good value or Best quality.

QUOTE FROM THE JOB
Open the job, set your price and when you can come, add a note if you like, and send it. The customer sees your quote with your business page, your licences and your reviews.

TRACK EVERY QUOTE
See who's still deciding and how long they have, which jobs you've won, and the customers you've worked with. Message a customer once you're booked.

PAY PER LEAD, OR GO PREMIUM
Pay only for the leads you want: $20 for jobs under $500, $50 for jobs from $500 to $1,999. Top up your credit by bank transfer and each lead comes off it. Or go Premium for $999 a year: no lead fees, and jobs of $2,000 or more go to Premium members only. Customers pay you directly; Mahi Man never holds your money.

YOUR BUSINESS PAGE
Your logo, a short video, photos of your work and your reviews: what customers see when you quote. Add your ABN, licences and insurance once, and they show on every quote.

WHERE YOU WORK
Choose your home suburb and how far you'll travel, and add any other suburbs you cover. You only get jobs in your area.

SIGN IN YOUR WAY
Sign in with your email and a password, or ask for a code by email instead.

SAFE AND FAIR
• See whether a customer's ID is checked before you quote
• You see the street address only once you're booked
• Reviews both ways
• Report or block anyone, right in the app
• Delete your account any time in the app

Same account as Mahi Man: if you already use Mahi Man, sign in with the same email and everything carries over.

**Graphics**
- App icon (512 × 512) and feature graphic (1024 × 500): not made yet (they need the Business app icon).
- Phone screenshots: `google-play/screenshots/01-leads.png` to `04-profile.png` (1320 × 2640).

**Category**: Business. **Tags**: Home services, Local services.
**Contact email**: hello@mahiman.app. **Website**: https://mahiman.app/business.
**Privacy policy**: https://mahiman.app/privacy. **Account deletion URL**: https://mahiman.app/support#delete (same as Mahi Man).
**App access**: same review account and note as above (email, "Email me a code instead", the code from the Play
"App access" field).
**Data safety**: same answers as Mahi Man.
**Ads**: none. **Target audience**: 18 and over.

---

## What Grant does (only he can)

1. **App Store Connect**: register the bundle id `com.mahiman.business` (Certificates, Identifiers & Profiles,
   with Push Notifications and Sign in with Apple), then create the app "Mahi Man for Business" (primary language
   English (Australia), SKU e.g. `mahiman-business`).
2. **Play Console**: create the app "Mahi Man for Business" (package `com.mahiman.business`, free, app).
3. **Firebase**: add an Android app `com.mahiman.business` to the "mahi-man" project and drop its
   `google-services.json` into `apps/business/android/app/`, so Android job alerts work.
4. **Review account**: make sure review@mahiman.app has a trade (for example Plumbing), an ABN and insurance on its
   worker profile, so a reviewer sees the Leads, Quotes and Profile screens working.
5. Say **build** and **merge** when ready: nothing is built, uploaded or merged to main until then.
