# Mahi Man: standing rules for every chat (Code on the Mac and the cloud chat)

Read this first, every time.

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
