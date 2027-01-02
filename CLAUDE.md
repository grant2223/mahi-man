# Mahi Man: standing rules for every chat (Code on the Mac and the cloud chat)

Read this first, every time. Then read BRAND.md: the brand guidelines every screen is checked against before any build.

## Who the app is for (Grant, 15 Dec: never make him explain this again)
- The phone app is for ONE PERSON at a time. Every screen, Profile included, is about that individual.
- **Workers (helpers)** are the main purpose: people who go on and take jobs from their phone straight away.
- **Sole traders** are individuals too: a tradie quoting trade jobs from their phone. Their trade side ("Quoting as
  Toms Test Plumbing") is part of their own work, never a separate business identity on the page.
- **Customers** are people getting help (Get help).
- Businesses hiring or quoting at scale (cafes, gyms, companies) use the website console, not the phone app.

## Fix it, don't report it
- When you find a problem, fix it. Don't list problems for Grant, don't ask him what to do about them, and don't offer warnings or alerts in place of a fix.
- Find every problem, not just the first one. Then tell Grant only what was fixed, in a few short bullets.
- Only stop and ask when a fix needs a decision that is genuinely his (a new design, money, or something that can't be undone).

## Test it like a real person
- Testing means using it for real, end to end, on the live build: every button, every path, including the wrong ones.
- Re-test after every fix, before anything goes live.
- Use the test accounts (admin+biz, admin+tradie, admin+worker, admin+cust, admin+new, admin+plus @findfitpeople.com). They are marked as test, so they never meet real customers or workers.

## Don't break what's being tested
- Work on a `claude/*` branch. Merge to `main` only when Grant says merge, and never while the apps are being tested.

## Designs
- New looks are mocked and shown first. Once Grant approves, they are locked: build exactly what was approved.
- NO PLAIN BOXES (15 Dec, replaces "NO BOXES"). Boxes are fine when they are designed: brand tint or gradient, lit top edge,
  soft brand shadow, 16 to 24px corners, a heading row. Never a flat white rectangle with a grey outline, a grey tile
  around a row, or a box inside a box. Console and admin use designed cards on a soft tinted canvas (see BRAND.md 4).
  APP SCREENS HAVE NO BOXES: at most one hero card per screen, never a grid of tiles or a stack of cards;
  ways into pages are icon rows like Airbnb's profile tab (BRAND.md 4). Get references before designing. Labels are sentence case, never tiny grey
  capitals (Grant, 2 Jan 2027); values are dark and heavier. Detail screens are forms you type into on the page, not icon rows. Photos carry their own rounded shape. Avatars are round.
- One system everywhere: if a pattern works in one place (like the admin side menu), use the same one in the others
  (the business console uses the admin menu's exact classes). Never invent a second style for the same thing.

## Business console (locked 10 Dec, approved by Grant)
- Two modes, like Airbnb hosting and Stripe test mode: **Get help** (businesses hiring workers: cafes, gyms, offices) in green,
  **Get work** (businesses quoting on jobs: tradies) in lime green `#d2e34a` (changed from gold 11 Dec: gold was too loud). The menu, a full-width strip across the top with the
  one switch button, and every page title ("Get help: Overview") take the mode's colour.
- Each mode has only its own menu. Overview = key figures on a light strip, then the two lists that matter, then one chart.
- Tabs are words with a bar under the open one. Never pills as tabs or menus.
