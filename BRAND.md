# Mahi Man brand guidelines

The standard every screen of the app, console, admin and website is checked against before it ships. A premium, global
brand in app form: simple, sleek, easy to understand in one look. If a screen breaks a line below, it does not ship.

## 1. Locked lines (never change, never reword)
- Home headline: **Get Help On Demand**, with **Make your life easier** under it. Always together.
- Plus: **Get the best. Go Plus.** Plus is never pitched as "no booking fees". "No booking fees" may only appear as one item
  in the Plus page's list of benefits.
- Never "odd job(s)". Never promise minutes ("in 2 minutes", "takes a minute").

## 2. Voice
- Plain Australian English, short sentences, full stops. One idea per sentence. No jargon ("leads", "widened", "tier").
- Say what happens next, in the order the person does it.
- Titles say what the screen is for: "Your live jobs", "No quotes yet.", "Money". Sentence case for page titles,
  BOLD CAPITALS for section headings.
- Lowercase mid-sentence: "Priced by quote, Manunda, as soon as possible".
- Times read "9 am", "Thursday, 1 pm". Money reads "$95", "$1,250". Plurals are always right ("1 job", "2 jobs").
- People by first name and initial ("Priya A."). Businesses always by their full name ("Test Cafe").
- Never contradict another screen. Payment wording must match the payment rule: workers can be paid in cash; PayID or bank is
  only needed for bank-transfer jobs.
- No middle dot "·". Use a comma.
- Nothing ever shows undefined, NaN, null, "$0" for a quote job, or an empty name.

## 3. One purpose per screen
- Each screen does one job. Jobs near you finds jobs. Get help home shows how to get help and what is live now. The Plus page
  is the card and its benefits; paying happens on the next screen.
- Past jobs never sit on a main screen. Workers: Profile > Work. Customers: "Your past jobs".
- No payment notes, BETA labels, upsells or explainers on a screen whose purpose is something else.
- Each section carries one message.

## 4. Layout: full-width sections, never boxed
- Pages are **white**. Never grey under white, never a white top and grey bottom.
- Every section runs the **full width** of the page with its bold capital heading, 24px of space around it, and **one thin
  line** (#e6e9ed, 1px) between it and the next section. That line is the only line allowed.
- **No boxes**: no rounded tinted blocks around sections, no box inside a box, no cards, no tiles around rows, no lifted
  shadows, no outlines.
- Rows inside a section have no dividers; spacing separates them.
- **A label never looks like its value**: labels small, grey, capitals ("POSTED"); values dark and heavier ("10:43 pm, Thu 10 Dec").
- Generous spacing. No crammed text. If a section needs a caption to be understood, redesign it.
- Heroes: the green gradient (`--hero`), white title, at most one key action.
- Everything clears the status bar and the home indicator (safe areas, top and bottom).

## 5. Colour
| Use | Token |
|---|---|
| Brand, primary buttons, ticks | Emerald `#0b6b4f` (`--emerald`), hero gradient `--hero` |
| Main call to action on the hero | Lime `#d2e34a` (`--lime`) |
| Plus only | Gold `#f5c518` (`--gold`), the gold card |
| Text | Ink `#2a2d32`, muted `#6b6960` |
| Line between sections | #e6e9ed, 1px |
| Filled fields and secondary buttons on white | `--ground` #eef2f6 |
| Danger | `#c0392b`: only for cancel, delete, overdue and real problems. Never for an optional step. |

Business console: **Get help** mode is green, **Get work** mode is lime green `#d2e34a` (not gold, 11 Dec). The menu, the strip across the top and every page title
("Get help: Overview") take the mode's colour.

## 6. Type
- Montserrat throughout.
- Page title: 30 to 38px, weight 800.
- Section heading: 19px, weight 800, UPPERCASE, slight letter spacing (`h2.sh`).
- Body: 16px; secondary lines 14 to 15px muted. Nothing under 12px.
- Big numbers (prices, times) never clip: they shrink to fit.

## 7. Components
- **Buttons** are solid filled shapes with rounded corners. Primary: emerald with white text. Secondary: `--ground` grey, or
  white inside a tinted block. One primary per screen area.
- **Fields** are solid filled, no outline. A country code sits inside the phone field.
- **Tabs** are words with a bar under the open one. Never pills.
- **Avatars** are always round. Photos carry their own rounded corners.
- **Lists**: photo, bold title, one muted line, value on the right. No row tiles.
- **Status** is shown with a coloured dot and words ("Getting quotes"), not loud pills.
- **Menus, pickers and confirms** open full screen.
- Every button that saves or sends shows a busy state ("Posting…") and can't be pressed twice.
- Every load can fail: show "We couldn't load this" with Try again, never an empty "nothing here".
- Anything that deletes, cancels or charges asks first.

## 8. Platform rules
- iPhone: Mahi Man for Business has no price or buy screen in the app (Apple 3.1.3(c)).
- Test accounts never meet real customers or workers.
- Privacy: before someone is chosen, workers see only the suburb, the distance and the customer's first name and initial.
  The street address, "Getting in" notes, phone and email go only to the person chosen for the job. Customers are told this
  where they type their address.

## 9. Before any build
1. Every screen of every account type is used for real on the device: every button, every path, the wrong ones too.
2. Each screen is checked against sections 1 to 7 above.
3. Fix everything found, re-test, then build. Never build first and check after.
