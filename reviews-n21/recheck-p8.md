# Recheck of n21/p8-shusha (DeepSeek)

Verdict: APPROVE. All earlier HIGH and MEDIUM findings are fixed; no new HIGH bug found in the fix commits.

Scope: reviewed `origin/n21/p8-shusha` at `505c703`, including the fix commits `7df533c` through `505c703`, and compared the reordered Shusha conversions with the cited converter source `sanskrit-coders/tech_hindi_font_converters/.../Shusha-to-Unicode-to-Shusha%20Converter13.html` (`Replace_Symbols`, its short-i regexes and reph regexes).

## Earlier findings

1. [HIGH] Duplicate exact "Off" / "On" in Settings — FIXED.
   `packages/core/src/i18n-areas/hindi_sound.ts:68-69` now uses "Shusha: On" / "Shusha: Off" (Hindi: "शुशा: चालू" / "शुशा: बंद"), distinct from the sound switch's "On" / "Off". `apps/web/src/app/hindiShushaWiring.test.tsx:75-96` asserts exactly one exact "Off"/"On" at a time and covers both switches; the existing check at `apps/web/src/app/hindiSoundWiring.test.tsx:98` passes.

2. [HIGH] Mutual exclusion bypassed by keyboard shortcuts — FIXED.
   `apps/web/src/app/App.tsx:422-435` defines the coordinated setters; `apps/web/src/app/App.tsx:554-562` passes them to both hooks' `onKeyDown`. `apps/web/src/app/useHindiSound.ts:276-291` and `apps/web/src/app/useHindiShusha.ts:186-199` now call the supplied coordinated toggle instead of their own `setOn` when one is given. `apps/web/src/app/hindiShushaWiring.test.tsx:98-124` tests Alt+H and Alt+J both ways.

3. [HIGH] Lone `i`, precomposed nukta short-i and reph — FIXED.
   `packages/core/src/hindiShusha.ts:181-184` adds U+0958-U+095F to `IS_CONS`; `packages/core/src/hindiShusha.ts:259-263` maps any remaining lone `i` to `ि`. Tests at `packages/core/src/hindiShusha.test.ts:143-148` cover all three cases. Rechecked against the cited converter's `Replace_Symbols`:
   - `i` -> `ि` (the converter's `/i/g` replacement) — branch returns `ि`.
   - `ij,` -> `ज़ि्` (`\u095B\u093F\u094D`): `j,` maps to precomposed `ज़्`, then the converter's `([i])([consonant])` swap moves `ि` immediately after `ज़`, before the trailing halant — branch returns the same.
   - `k,a-` -> `र्क़ा` (`\u0930\u094D\u0958\u093E`): `k,` maps to precomposed `क़`, and the reph regex moves the halant-`र` in front of the consonant and its matra — branch returns the same.

4. [MEDIUM] Feature unreachable where typing happens; no convert action — FIXED.
   `apps/web/src/app/MatterWorkspace.tsx:2223-2243` mounts the Shusha switch beside the by-sound switch under the order box and wires `convertLastField`; `apps/web/src/app/App.tsx:2097-2103` passes the Shusha typing state with the coordinated setter. `apps/web/src/features/hindi/HindiShushaToggle.tsx:24-72` renders the compact control, shortcut note and convert button. `packages/core/src/i18n-areas/hindi_sound.ts:74-77` states the Alt+J shortcut. Screen-level coverage is at `apps/web/src/app/hindiShushaWiring.test.tsx:126-141`.

5. [MEDIUM] Missing one-step undo — FIXED.
   `apps/web/src/app/useHindiShusha.ts:20-27` adds the undo record; `:146-152` records the conversion; `:230-256` implements the Ctrl+Z/Backspace one-step restore with the same `restored` guard as the by-sound hook; `:278` and `:285` register and remove the capture listener. Test at `apps/web/src/features/hindi/HindiShusha.test.tsx:178-216` covers restore once for Ctrl+Z and Backspace.

6. [MEDIUM] Test gaps and tautological help-row test — FIXED.
   `packages/core/src/hindiShusha.test.ts:190-205` now compares each help row against hardcoded expected Devanagari; `:143-148` covers lone `i`, nukta short-i and nukta reph. App-level tests for Settings wording, mutual exclusion and the drafting-screen control/convert action are in `apps/web/src/app/hindiShushaWiring.test.tsx`.

7. [LOW] Guide contradiction — FIXED. `docs/guide/20-hindi.md:35-37` distinguishes the Shusha key layout switch from the removed legacy font option.

8. [LOW] Missing trailing newline — FIXED. Both `apps/web/src/features/hindi/HindiShushaToggle.tsx` and `packages/core/src/i18n-areas/hindi_sound.ts` now end with a newline.

## New HIGH bugs introduced by the fixes

None found. The new undo listener and focus handling mirror the existing by-sound hook, the coordinated setters are used by both Settings and the drafting screen, and `npm run typecheck` passes. Core tests for the changed mapping pass; the by-sound wiring test passes when run alone (a parallel run hit a 5 s timeout on an unrelated long test). No code was changed by this review.
