# Google Play listing: Mahi Man

Copy each part into Play Console. Graphics are in this folder.

## Main store listing

**App name** (30 max)
Mahi Man: Need a hand?

**Short description** (80 max)
Post a job, pick who comes, watch them arrive. Or earn doing jobs.

**Full description** (4000 max)

Get help on demand and make your life easier, anywhere in Australia. Post, Select, Done! Or earn by doing jobs.

GET HELP
Post a job in a few taps. Snap a photo or video, say what you need or type it, and Mahi Man writes the job for you: what's included, what's not and a suggested price. Check it, then post. Workers nearby who are free get an alert straight away.

Select who comes. Workers who are free say they're available. See photos of their past work in that kind of job, how many jobs they've done, how many people would hire them again, their reviews and their ID check, then select.

Watch them on the way. When your worker taps I'm on my way, you see them on a map until they arrive.

Pay when it's done. You pay your worker directly by bank transfer or cash once the job is finished, never before. Mahi Man's booking fee is 10% of the job price, from $2 to $10, and it's shown before you post. Use it a lot? Plus is $99 a year with no booking fees.

NEED A TRADIE?
Plumbing, electrical, air conditioning and more. Pick the trade and the kind of job, then choose Lowest price, Good value or Best quality, each with its real price range. Licensed tradies quote and you choose. There's no booking fee on tradie jobs.

DO WORK
Select the kinds of work you do, build your portfolio with every job, switch on when you're free and take only the jobs you want. When a customer selects you, Mahi Man takes 10% of the job price, never more than $100 a job. Or go Premium and keep all of it. Jobs that need a licence, like electrical work or an RSA, only go to workers whose licence we've checked.

MAHI MAN FOR BUSINESS
Book jobs often for your business? One yearly plan covers you and up to 5 staff: no booking fees, a monthly statement with every worker's ABN for your bookkeeper, and the choice to use only workers with an ABN.

JOBS PEOPLE POST
Cleaning, moving and lifting, rubbish and tip runs, garden and lawns, furniture assembly, handyman, pets, errands, events, babysitting and tutoring, tech help, and anything else you need a hand with.

SAFE AND FAIR
• Every worker's ID is checked before their first job
• Only the worker you select sees your street address
• Reviews both ways, shown once you've both left one
• Clear cancellation rules, with strikes for no-shows
• Report or block anyone, right in the app
• Delete your account any time in the app

One account does both. Switch between Get help and Do work whenever you like.

**Graphics**
- App icon: `icon-512.png` (512 × 512)
- Feature graphic: `feature-graphic.png` (1024 × 500): "Mahi Man" with the old splash slogan "Get the help you need within minutes." Needs remaking with "Get Help On Demand. Make your life easier."
- Phone screenshots: `screenshots/01-home.png` to `08-paid.png` (1320 × 2640)

**Category**: Lifestyle (or House & Home). **Tags**: Home services, Local services, Jobs.
**Contact email**: hello@mahiman.app. **Website**: https://mahiman.app.
**Privacy policy**: https://mahiman.app/privacy.

## App content (Policy → App content)

**Privacy policy**: as above.

**App access**: "All or some functionality is restricted." Instructions for the reviewer:
> Sign in details ("Store review account"): username review@mahiman.app, password = the code in `~/Mahi Man Android Keys/store-review-sign-in.txt`. Instructions: No email is needed for this account. Open the app, tap Get help > Post a job (or Do work > Start earning), enter review@mahiman.app and tap Email me a code. On the next screen type the 6-digit code given as the password above. Browsing jobs works without signing in. There are no in-app card payments in this version. Customers pay workers directly, and Mahi Man's booking fee for the service is invoiced and paid by bank transfer (Settings > Payments). Digital purchases: none.

**Ads**: No, the app has no ads.

**Content rating** (IARC questionnaire): category "All other app types".
- Violence, sexuality, language, drugs, gambling: No to all.
- Users can interact or exchange content: **Yes** (in-app messages, job photos and reviews).
- Shares the user's current location with other users: **Yes** (a worker's trip to a job, shown to that customer).
- Digital purchases: No.
- Expect a rating around 12+ / Teen because of user interaction.

**Target audience**: 18 and over only. Not designed for children.

**News app**: No. **COVID-19 app**: No. **Government app**: No. **Financial features**: None. The booking fee is a fee for a real-world service, invoiced and paid by bank transfer; the app holds no money and offers no financial products. When Stripe card top-ups go on, update this to "Payments: service fees processed by a third party".

**Health apps**: No.

**Foreground service permissions**: declare **Location** (foregroundServiceType="location").
- What it does: "When a worker taps I'm on my way, their location is shared with that job's customer so the customer can see them coming. It keeps going while the worker navigates in a maps app, and stops when the worker enters the job's start code or cancels. A notification shows the whole time."
- Impact if deferred: "The customer's live map would freeze while the worker drives."
- Video: record a short screen recording on an Android phone: open a job, tap I'm on my way, switch to Google Maps (the notification is visible), come back and enter the start code. Upload it to YouTube as Unlisted and paste the link.

**Location permissions**: the app only asks for "while using the app" location. No background-location permission, so no background location declaration is needed.

**Data deletion**: account deletion URL: https://mahiman.app/support#delete.

## Data safety

Updated 14 Nov 2026 for versionCode 15 / build 38 (Your profile at sign-up, app opens). Entered in Play Console (in review with versionCode 15) and published in App Store Connect App Privacy on 14 Nov 2026. Apple's matching types: Other Data Types and Device ID, both linked to the user, not used for tracking, used for App Functionality and Analytics.

Data is encrypted in transit: **Yes**. Users can request deletion: **Yes**. No data is sold or used for ads or tracking.
"Shared" means sent to another company. Service providers like Supabase and Stripe don't count as sharing, so answer **Collected, not shared** for everything below.

| Data type | Collected | Required? | Purpose |
|---|---|---|---|
| Personal info: Name | Yes | Required | App functionality, Account management |
| Personal info: Email address | Yes | Required | App functionality, Account management, Developer communications |
| Personal info: Phone number | Only if given | Optional | App functionality, Account management |
| Personal info: Address | Yes (job address) | Required for posting a job | App functionality |
| Personal info: Other info (date of birth, gender, nationality, how they heard about us; plus ID type, ABN, licences for workers) | Yes | Required | App functionality, Analytics, Fraud prevention, security and compliance |
| Financial info: Payment info (card brand, last 4, via Stripe) | Yes | Optional | App functionality |
| Financial info: Other financial info (worker PayID or bank account) | Yes | Required for workers | App functionality |
| Financial info: Purchase history (booking fee and worker fee invoices, balance) | Yes | Required for customers who book | App functionality |
| Location: Approximate location | Yes | Optional | App functionality |
| Location: Precise location | Yes | Optional | App functionality |
| Messages: Other in-app messages | Yes | Optional | App functionality |
| Photos and videos: Photos | Yes (job photos, ID check, profile) | Required for workers | App functionality, Fraud prevention, security and compliance |
| Photos and videos: Videos | Yes (job videos) | Optional | App functionality |
| App activity: Other user-generated content (job details, reviews) | Yes | Required | App functionality |
| App activity: App interactions (app opens, which partner offers are opened, broadcast taps) | Yes | Required (recorded automatically) | Analytics |
| App info and performance | No | | |
| Device or other IDs (a random install ID and the push token) | Yes | Required | App functionality, Analytics |

Launch location: the location used to pick the nearest area stays on the phone. Only the "I'm here" check-in and the "I'm on my way" trip send location to us, and that's what the Location rows above cover.

## Release

- Upload `android/app/build/outputs/bundle/release/app-release.aab`. Each release needs a higher versionCode in `android/app/build.gradle`: 3 was the first production release (12 Nov 2026), 4 adds payments, 5 adds gift cards.
- Accept **Play App Signing** when asked. Google keeps the app signing key; ours (in `~/Mahi Man Android Keys`) is only the upload key.
- Countries: Australia.
