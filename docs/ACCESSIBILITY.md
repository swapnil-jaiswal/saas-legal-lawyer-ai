# Accessibility

Arzi is checked on a phone (375 px wide) and a laptop (1280 px wide). The automatic checks run with Playwright only
(decision D9: no axe-core or other extra package) in `e2e/a11y.spec.ts`:

    npm run e2e -- a11y.spec.ts

## What the automatic checks cover

Screens: sign-in, the drafts list, the workspace tabs (Entry, Preview, Sections, Questions, Authorities) and the
export screen.

- Every visible button, input, select, text area and tab has an accessible name (Playwright computes the name the
  way a screen reader does).
- Keyboard focus is visible: the focused control has an outline or a box shadow.
- Errors are announced: a failed sign-in check and a refused new draft show their message in `role="alert"`.
- State is never shown by colour alone: a draft's status is a word, the selected workspace tab carries
  `aria-selected`, and each export check says Pass, Warning or Blocked.
- No horizontal scroll at 200 per cent text on a 375 px screen (every element's text size is doubled, the page
  is not zoomed).
- Export screen: the gate summary ("Export checks") comes before Download in reading order and Tab reaches
  Download after "Back up first"; every button and select is at least 44 by 44 px.

## Manual checklist

Run this before a release, on a phone and on a laptop. Tick each line or write down what failed.

1. Keyboard only, no mouse: sign in, open the drafts list, create a draft, move through every workspace tab and
   reach Download. Focus never disappears and never lands on something hidden.
2. Screen reader (NVDA on Windows or TalkBack on Android): the sign-in heading, the tab names, the "Saving…"
   status and every error are read out; each export check is read with its word (Pass, Warning or Blocked).
3. Browser text size at 200 per cent on the phone: no text is cut off and nothing needs sideways scrolling,
   including the judgment text and the export file name.
4. Page zoom at 400 per cent on the laptop (WCAG reflow at 320 px): the workspace still works in one column.
5. Colour: view the export screen and the citation checks in greyscale; every state is still clear from its text.
6. Touch: on the phone every button on the export screen is easy to hit with a thumb and none sits on top of
   another.
7. Motion and time: nothing moves on its own and no message disappears before it can be read.
8. Download: with a blocked check, Download is disabled and says why above it; once allowed, the downloaded
   file opens in Word and the headings and paragraph numbers are read in order.

## Known gaps

Faults the automatic checks find are reported in the build progress notes, not hidden by loosening a check.
