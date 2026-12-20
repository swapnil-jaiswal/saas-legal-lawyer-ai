# Recheck: l2/q5-manual-citation (DeepSeek, read-only)

Reviewed branch `origin/l2/q5-manual-citation` after its six "Fix review" commits (c41f052, 902bcd0, 9df470c, 76a1708, ebd816b, 226ff33, b67cef3), against the earlier findings in `reviews-n21/review-sol-n21.md` and `reviews-n21/review-ds-n21-b.md`. Static read of the branch and fix diffs; no test suite was executed in the fresh clone.

Neither earlier review recorded a HIGH finding for l2/q5-manual-citation. Earlier MEDIUM findings:

1. FIXED — Sol MEDIUM 1 (`packages/core/src/exportGate.ts:262`): manual paragraph no longer drops the `mine` self-check coverage. The `manualHere` branch now unions the self-check place set with the manual citation's span index (`packages/core/src/exportGate.ts:275-283`, helper `manualCitationStarts` at `:212-217`) and counts remaining blocking citations with `blockingCount`. Mixed-paragraph test added at `packages/core/src/exportGate.manual.test.ts:85-95`.

2. FIXED — Sol MEDIUM 2 (`apps/web/src/app/useAuthorities.ts:1742`): `confirmManually` now refuses any citation already held by a non-manual or IK-backed entry (`apps/web/src/app/useAuthorities.ts:1745-1747`, returns `{ ok: false, code: 'ik_listed' }`), the edit callback re-checks `ikDocId`/`source` before attaching (`:1763-1765`), the manual-id loops require empty `ikDocId` and `source === 'manual'` (`:986`, `:1109`), and `exportGate`'s `manuallyConfirmed` applies the same guard (`packages/core/src/exportGate.ts:196-204`). UI surfaces the refusal (`apps/web/src/features/authorities/AuthoritiesPanel.tsx:530-541`) with EN/HI text (`packages/core/src/i18n-areas/authorities.ts:127-134`) and the panel test checks the alert (`apps/web/src/features/authorities/AuthoritiesPanel.manual.test.tsx:39-55`).

3. FIXED — DS MEDIUM 1 (`apps/web/src/app/useAuthorities.ts:1742` and `packages/core/src/exportGate.ts:196-204`): same IK/manual collision on the gate path; fixed on both sides as above. The gate ignores a manual record attached to a `source: 'search'` entry or an entry with a non-empty `ikDocId`, and a regression test covers it (`packages/core/src/exportGate.manual.test.ts:69-76`).

4. FIXED — DS MEDIUM 2 (test gap at useAuthorities level): new `apps/web/src/app/useAuthorities.manual.test.tsx` covers hash-only storage with no network/build/model call and no passage text in the saved matter (`:83-101`), gate open for a paragraph with only the manual citation and shut when another unlisted citation shares it (`:103-112`), and refusal + blocking rows preserved when the typed citation matches an IK entry (`:114-138`). A failure-path test for missing WebCrypto is also present (`:58-80`).

## New HIGH bugs introduced by the fixes

None found.

Minor non-blocking observation: `apps/web/src/features/authorities/AuthoritiesPanel.tsx:569-578` still renders any stored `manualConfirmation` as "Confirmed by advocate" without checking `entry.source`/`ikDocId`, so a legacy record written before the refusal fix could still display the badge; the export gate and useAuthorities gate now both ignore it, so this is display-only.
