Review: RF1..RF4 (DeepSeek), read-only clones ~/arzi-build/r21/RF1..RF4
Diff base: origin/main...HEAD in each clone.
Note on tests: the clones have no node_modules (nothing installed there) and checking out/installing was out of bounds, so this review is static; I read the changed code, the full call paths and every new test file, but did not execute the suites.

============================================================
RF1 — wip/sol-fix-1-retry-masking  (HIGH: Try again re-sends a removed/re-masked second paper; MEDIUM: failed second-paper pick allows one-paper Review)
Verdict: APPROVE
============================================================

Does it fix the finding: yes.
- ReadingPanel publishes the live selection {doc, docHidden, task, refDoc} into readingPanelSelection on every change (apps/web/src/features/reading/ReadingPanel.tsx:289-296) and clears it by identity on unmount; the panel stays mounted while collapsed (the early return at :477 is after all hooks), so a closed panel still publishes its real state.
- retryNotice now compares the current selection with the confirmed request: same doc, same task, same refDoc (for review) and sameHidden(docHidden) (apps/web/src/app/useReading.ts:752-765). Any change falls through to setOpen(true) + repreview instead of onRun. Hide all calls setDocHidden(next) (:449-458), so the surname list enters docHidden and the comparison fails; confirmed by the new test that clicks Hide all, sees [[PARTY_2]], clicks Try again, asserts no second POST and a fresh preview, then confirms and checks the new POST has no surname.
- Cancel (doc null) and task->Summary (refDoc null and task differs) both invalidate; tests cover both. The new refBlocked gate (:327, used in canConfirm :344 and showPreview :439) blocks Preview/Confirm while refFailure is set and refDoc is null, with a remove button (removeRef) and a clear message in en+hi; replacing or explicitly removing the failed pick clears it. No privacy leak seen: unchanged retries still compare to the originally ticked snapshot, and any changed hidden list/paper/model snapshot goes back to preview.

Findings:
1. LOW — apps/web/src/app/useReading.retryreference.test.tsx:107-109, 133-135, 152-154. The "nothing was sent" assertions rely on a fixed 30 ms setTimeout after clicking Try again; that is timing-dependent and can flake on a loaded runner. Fix: assert on the observable state transition instead (e.g. waitFor the preview region to show the new masked text / repreview counter already checked, then assert readingPosts length immediately), or gate the fake fetch with a promise and await a microtask flush + one waitFor tick.
2. LOW (test gap) — apps/web/src/app/useReading.retryreference.test.tsx. Only Hide all, Cancel and task change are covered; the typed hide-word path (hideWord/unhideWord, ReadingPanel.tsx:424-435) also mutates docHidden and should invalidate a retry. Fix: add one case that enters a word in reading.hide_word after a failed run and asserts Try again previews rather than sends.

============================================================
RF2 — wip/sol-fix-2-join-mask  (MEDIUM: multipart join re-posts unmasked names from untrusted part replies)
Verdict: APPROVE
============================================================

Does it fix the finding: yes.
- Before reading_join, runReading builds the effective map as refMap ?? masked.map (apps/web/src/reading/readingClient.ts:252), masks every string value of outputs with maskDeep (:253) and then re-checks the result with holdsName (:254, defined :51-61). holdsName walks string values and object keys with findUnmasked, so a name the masker cannot hide (or a name smuggled in a key) refuses the join locally via the existing refused('unmasked', ...) outcome rather than sending it.
- Effective map is the chained two-paper map; test 2 proves a spelling only the second paper registered is masked to its token in the forwarded part results. Test 1 proves nested fields (text, quote, refQuote, nested note array) are masked and the sent bodies contain no surname. Test 3 proves the local refusal path fires and no reading_join POST is made.
- maskDeep only walks plain objects/arrays; for anything else it leaves the value unchanged, but holdsName still walks it with isRecord and refuses if a name remains, so the fallback is fail-closed. The original outputs array is not mutated, so the cut-join fallback still returns the local (correctly unmasked-on-unmask) part results.

Findings:
1. LOW — apps/web/src/reading/readingClient.ts:254. The refusal reuses REFUSED.unmasked ("A word in this document is still readable, so nothing was sent."), but by this point the part requests HAVE already been sent; the message is factually wrong and may puzzle the advocate. Fix: use a distinct message/code (or reword) for "the answer could not be forwarded safely; nothing further was sent", keeping stage 'refused' and code 'unmasked' if the UI mapping needs the code.
2. LOW (test gap) — apps/web/src/reading/readingClient.joinMask.test.ts:51-61 lists object keys in holdsName but no test puts a registered name in a key. Fix: add a part reply with { [`served on ${NAME}`]: 'x' } and assert no join is sent.

============================================================
RF3 — wip/sol-fix-3-quote-length  (MEDIUM: three stages measure different versions of the quote; MEDIUM: cut-off review reads as completed when copied/downloaded)
Verdict: CHANGES NEEDED
============================================================

What works:
- The incomplete-note half is complete and consistent: isIncomplete/notAssessedHeadings are used by both readingscreen (ReadingResultView.tsx:305) and the shared note writer (readingResult.ts:524-530, noteSections :483-509); sanitizeResult preserves incomplete (:392); the new i18n key has en+hi; tests cover screen, note text, Word docx and Hindi.
- For quoted second-paper evidence the reproduced cases are fixed: token-bearing wire quotes are admitted with a generous cap and judged after unmask (:106-115), live check and stored read both use quoteLengthFits on normalised text (quoteCheck.ts:112-118, readingResult.ts:119-123, quoteLengthFits via quoteIsOnPage), and storedQuote keeps a raw quote whose normalised length fits. Tests reproduce both reported sizes.

Findings:
1. MEDIUM — packages/core/src/reading/readingResult.ts:113 (readWireRefQuote). The non-token branch still applies MIN/MAX_QUOTE_CHARS to `trimmed.length`, i.e. the raw masked character count, not the normalised length the live check uses. A legitimate tokenless quote from a PDF whose normalised length is <=400 but whose raw text is longer than 400 (long whitespace runs, newlines, repeated spaces - exactly the normalisation difference case 2 is about) is rejected at the wire parse as damaged, so the whole point is dropped into notFound even though the live rule would accept it. This contradicts the stated "one rule measured on the normalised original at every stage". Fix: for the wire stage do not apply MIN/MAX to raw text at all - accept any non-blank quote up to MAX_WIRE_QUOTE_CHARS (or compare normaliseForMatch(trimmed).length) and let the live check on the unmasked original be the only MIN..MAX gate; add a test with a tokenless quote whose raw length is >400 and normalised length is 399.
2. MEDIUM — packages/core/src/reading/readingResult.ts:161 (readPoint). The main quote is still `cut(quote, MAX_QUOTE_CHARS)` on the masked wire text before unmask, so the generous wire bound was only applied to refQuote. A masked quote containing a short registered name (shorter than its 11-character token, e.g. "Asha Verma") can exceed 400 masked characters while normalising to <=400 after unmask: the wire parse silently truncates it (or cuts inside a [[PARTY_n]] token, which then fails the unknown-token guard and sends the point to notFound). This is the same defect the fix removes for the second paper, left in the first paper's quote and in the wire-parse stage. Fix: read the main quote through the same token-aware wire path (non-blank, bounded only by MAX_WIRE_QUOTE_CHARS, length judged after unmask), keep storedQuote for persistence, and add a reproduction with one short name repeated in a ~400-char quote.
3. LOW (test gap) — packages/core/src/reading/readingResult.ts:392 has no test that a saved/reopened incomplete review keeps the flag and therefore still shows the warning and not-assessed headings after sanitizeReadings; the new tests add `incomplete: true` by cast to a fresh result only. Also `incomplete` is still not declared on ReadingResult in contract.ts, so every reader/writer uses casts that can drift. Fix: add incomplete?: boolean to the contract type and a sanitize-readings round-trip test for a cut-off review.

============================================================
RF4 — wip/sol-fix-4-calendar-hindi  (LOW: Hindi calendar reminder writes English alarm text)
Verdict: APPROVE
============================================================

Does it fix the finding: yes. buildCalendar takes alarmWords (CalendarAlarmWords, all three kinds) defaulting to KIND_WORDS so reminder-off output and existing callers are byte-for-byte unchanged (packages/core/src/calendarFile.ts:172,221); CalendarFilePanel passes say('calendar.kind.hearing' / next_date / due_date) in the screen language (CalendarFilePanel.tsx:141-146). Hindi test asserts the VALARM DESCRIPTION lines are Devanagari and none is English; core test asserts default English and that reminder 'none' ignores the words. Folding is already octet-safe for Devanagari; escaping is applied to alarmWords. No name or privacy impact (alarm text is only the kind).

Findings:
1. LOW — apps/web/src/features/calendar/CalendarFilePanel.tsx:141-145. On an English screen the existing kind labels are lower case ('hearing', 'next date', 'due date'), so the panel's English alarm text changes from 'Hearing' / 'Next date' / 'Due date' to lower case. That is a user-visible English regression outside the Hindi fix (the panel's previous bytes are not preserved, even though buildCalendar's default is). Fix: pass the existing title-case English strings for the en screen (or keep a dedicated alarm-words catalogue entry), leaving the Hindi values as now.
