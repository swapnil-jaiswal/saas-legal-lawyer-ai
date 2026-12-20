# Review of n21/p8-shusha (DeepSeek)

Verdict: CHANGES NEEDED

Reviewed `git diff origin/main...origin/n21/p8-shusha` (10 files, +1330/-3). The pure core mapping was compared against the cited Shusha-to-Unicode converter (sanskrit-coders mirror): the hardcoded words `iktaba`, `nyaayaalaya`, `Praqa-naa p~`, `rama`, `kma-`, `xao~`, `ihndI`, `ist`, `dRiYT`, `kIit-`, `EaI &ana xao~`, `Eawa s~I`, `d`va Baart kla` all match that converter. Privacy: no new network/relay path; conversion is local and pasted text is skipped by inputType; no client data leaves the browser in this diff. XSS: all rendered mapping/source values are static strings rendered through React text nodes; no `dangerouslySetInnerHTML` or HTML injection. The findings below are correctness, broken tests, reachability, and test gaps.

## Findings

1. [HIGH] Existing test suite breaks on duplicate exact text "Off" in Settings.
   File:line: `apps/web/src/features/hindi/HindiShushaToggle.tsx:47-49` (renders `hindi.shusha.switch.off` = "Off"), `packages/core/src/i18n-areas/hindi_sound.ts:68-69`, breaking `apps/web/src/app/hindiSoundWiring.test.tsx:98`.
   Why: `hindiSoundWiring.test.tsx` renders the real app, opens Settings, and calls `screen.getByText('Off', { exact: true })`. The new Shusha switch renders a second visible `Off` on the same screen, so `getByText` throws "Found multiple elements". The same duplicate "On" appears if both switches are on.
   Fix: Give the Shusha state words a distinct visible string (for example "Shusha: Off" / "Shusha: On", or make Shusha on/off wording differ from the sound switch), or otherwise ensure the Settings screen has only one exact "Off"/"On" text node at a time; add a Settings integration test covering both switches.

2. [HIGH] Mutual exclusion is bypassed by the keyboard shortcuts; both listeners can convert the same field.
   File:line: `apps/web/src/app/App.tsx:418-435` and `apps/web/src/app/App.tsx:554-562`; `apps/web/src/app/useHindiShusha.ts:166-177`.
   Why: `setHindiSoundOn` / `setHindiShushaOn` turn the other mode off only for the checkbox handlers. The hooks' own `onKeyDown` calls their internal `setOn` directly (line 170 of `useHindiShusha.ts`; same pattern in `useHindiSound.ts`). Pressing Alt+J while by-sound is on turns Shusha on without turning sound off; pressing Alt+H while Shusha is on turns sound on without turning Shusha off. Both document listeners then process the same input event and each dispatches a synthetic `input`, so one conversion can be converted twice (mixed ASCII and Devanagari, corrupted caret/base state).
   Fix: Route shortcut toggles through the same mutual-exclusion setter in `App.tsx` (for example have `onKeyDown` accept/return the toggle intent or expose a coordinated handler), and add a test that Alt+J disables by-sound and Alt+H disables Shusha.

3. [HIGH] Short-i and reph reordering fail for standalone `i` and for precomposed nukta consonants emitted by the map.
   File:line: `packages/core/src/hindiShusha.ts:181`, `packages/core/src/hindiShusha.ts:240-260`, `packages/core/src/hindiShusha.ts:264-300`.
   Why: `moveShortI` only rewrites `i` when followed by a member of `IS_CONS`; it has no final `i -> ि` fallback. The cited converter does `.replace(/i/g, "ि")` unconditionally. The `CONS` literal contains decomposed `क़` (U+0915 U+093C) etc., while `SHUSHA_KEYS` maps `k,`, `K,`, `j,`, `j a,`, `f,`, `F,`, `D,`, `Z,` to precomposed U+0958-U+095F letters. `IS_CONS` therefore does not contain those letters, so `moveShortI` and `moveReph` skip them and leave Latin `i` in the output. Verified against the branch code: `shushaToUnicode('i')` returns `i` (cited source returns `ि`); `shushaToUnicode('ij,')` returns `iज़्` (cited source returns `ज़ि्`); `shushaToUnicode('k,a-')` returns `क़ार्` (cited source moves the reph and returns `र्क़ा`).
   Fix: Normalize or include U+0958-U+095F in `IS_CONS` (or represent those letters decomposed consistently), and add the cited converter's final `i -> ि` replacement for any `i` not consumed by reordering. Add tests for standalone `i`, short-i before nukta letters, and reph after nukta letters.

4. [MEDIUM] The feature is not reachable where typing happens and pasted Shusha text can never be converted.
   File:line: `apps/web/src/app/App.tsx:2187-2198`, `apps/web/src/app/MatterWorkspace.tsx:2217-2225`, `apps/web/src/app/useHindiShusha.ts:158-164`, `apps/web/src/features/hindi/HindiShushaToggle.tsx:54-64`, `apps/web/src/app/useHindiShusha.ts:179-236`.
   Why: The only Shusha switch is on the Settings screen. The drafting screen mounts only `HindiSoundToggle` under the order box, so an advocate cannot see or change Shusha mode while drafting. If Shusha was turned on in Settings, the drafting screen's only typing control still says the by-sound switch is Off, which is misleading. `convertField`/`convertLastField` exist only in the hook and are never passed to any button; since pasted text is deliberately never auto-converted, a pasted Shusha draft cannot be converted at all. The Alt+J shortcut is also not mentioned in the hint/help text.
   Fix: Mount the Shusha control (or a shared two-mode typing control with state) on the drafting screen where the sound toggle lives, wire a convert button to `convertLastField`, show the shortcut in the hint/help, and add a screen-level test that reaches the feature from the visible controls.

5. [MEDIUM] Missing one-step undo parity with the existing sound hook.
   File:line: `apps/web/src/app/useHindiShusha.ts:104-236` (compare `apps/web/src/app/useHindiSound.ts:268-369` and `useHindiSound.ts:44-66`).
   Why: `useHindiSound` deliberately records one conversion per field so Ctrl+Z or Backspace immediately after a conversion restores the typed letters (needed because the hook writes the value with the native setter and dispatches a synthetic input). The Shusha hook omits this record and restore path, so an accidental conversion has no clean undo and browser undo can behave unpredictably on the synthetic write. No test covers undo for Shusha.
   Fix: Port the undo record/restore handling from `useHindiSound` (or extract shared code) and add a test for undoing a Shusha conversion.

6. [MEDIUM] New tests do not cover app wiring, mutual exclusion, or the bug cases above, and the help-row test is tautological.
   File:line: `packages/core/src/hindiShusha.test.ts:205-215` and `apps/web/src/features/hindi/HindiShusha.test.tsx` (no App-level test; see also existing `apps/web/src/app/hindiSoundWiring.test.tsx`).
   Why: `SHUSHA_HELP_ROWS` computes `result: shushaToUnicode(keys)` at module load, and the test only asserts `row.result === shushaToUnicode(row.keys)`, so it cannot detect a mapping regression. There is no test rendering the real App with Shusha enabled, no test that the two shortcuts/modes are mutually exclusive, no test for standalone `i`/nukta/reph, and no test for the convert button or reachability from the drafting screen.
   Fix: Hardcode expected Devanagari for the help rows (as already done for the three words), add core tests for the failing cases in finding 3, and add App/wiring tests for mutual exclusion, settings rendering, and the drafting-screen control/convert action.

7. [LOW] Guide contradicts the new Settings control.
   File:line: `docs/guide/20-hindi.md:33-35`.
   Why: The guide says the app does not offer a legacy font such as Shusha and that there is no box for it in "Settings". The branch now adds a Settings checkbox labelled "Type Hindi with Shusha keys" (a keyboard layout, not a legacy font, but the paragraph still contradicts the visible UI).
   Fix: Update the guide to distinguish the Shusha key layout switch from the removed legacy-font option.

8. [LOW] Missing trailing newline in new/edited files.
   File:line: `apps/web/src/features/hindi/HindiShushaToggle.tsx:95`, `packages/core/src/i18n-areas/hindi_sound.ts:79`.
   Why: Both files end without a newline (visible as `\ No newline at end of file` in the diff).
   Fix: Add a final newline.
