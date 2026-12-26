---
name: mahi-man-brand-check
description: Run before showing Grant ANY Mahi Man screen, mock or screenshot (app, console, admin, website). Checks it against BRAND.md by measurement and in writing. Nothing is shown until every line passes.
---

# Mahi Man brand check

BRAND.md is the standard. Grant should never have to repeat it. Before any screenshot or mock goes to him:

1. **Measure it.** At phone width (390x844), paste `scripts/brand-check.js` into the browser's JavaScript tool. Fix every
   problem it returns and run it again until it returns `[]`.
2. **Look at it and write this list into the reply, each line ✅ or ❌.** Any ❌: fix it, re-screenshot, re-check.
   - Only things you can tap have a filled shape. Labels, tags, status (Recommended, Booked, Plus) are coloured words with at most a bare icon.
   - No plain boxes. App screens: at most one hero card, no grid of tiles, no stacked cards.
   - No box, circle or chip behind an icon.
   - No lines used as decoration: no underlines, rails, dividers between sections. Thin lines only between items in a list.
   - No text on a plain background: every list item has a photo, face or bare icon.
   - One question or purpose per screen, one message per section, few words, no paragraphs.
   - Labels small grey capitals, values dark and heavier; a label never looks like its value.
   - One primary button per area; secondary is grey or a quiet word.
   - Plus is gold and says so in words wherever something needs Plus; never "no booking fees".
   - Plain words, correct grammar, a full sentence a person would say out loud.
   - No "·", no undefined/NaN/null/$0, no empty names.
   - Montserrat only; the Mahi Man lockup untouched.
   - Every modal, picker and confirm is full screen.
   - Clears the status bar and home indicator; text never touches an edge (14px+).
   - Built on the real app screen, not a separate mock file; checked against at least two real reference apps.
3. Only then send the screenshot.
