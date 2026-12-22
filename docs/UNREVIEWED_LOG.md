# Unreviewed log

Commits that reached the main branch without a review round are listed here, with the reason. The next review brief must cover them.

| Date | Commit range | Reason |
| --- | --- | --- |
| 2026-12-12 | d92e5bd..2b4b00b (commits dd53785 and 2b4b00b) | Second fix round on the stage 0 scaffold, pushed after its three reviews. To be covered by the review brief of the contract pull request (p0-contract) |
| 2026-12-12 | d184ac4 and 95e476e | Initial plan documents, committed before any review process existed |
| 2026-12-22 | ee63ca32..a4b51fb3 (fix commit e035c885) | Design batch (pull request 101) fix after its Sol review. Opus 5.5, Opus 5.6 and CI cleared it; Sol reached its usage limit at 6:31 PM IST. To be covered by the next Sol batch review (the second-release batch) |
| 2026-12-22 | the second-release batch, a1e99310..the merge of its pull request (branch l1/batch2) | Reviewed by DeepSeek, Opus 5.5 and Opus 5.6 only: Sol reached its usage limit at 6:31 PM IST and the owner asked not to hold the release for it. Waits for one Sol batch review after its window resets |

## Pending third review

Pull requests that merged with two of the three reviews, because the third reviewer was out of its usage limit. One combined review covers all of them before any release.

| Merged | Pull request | Commit range | Merge commit |
| --- | --- | --- | --- |
| 2026-12-13 | 7: drafting core and relay routes (stages 2 and 3) | 56cc396..482f2b7 | 089ec25 |
| 2026-12-13 | 8: matter workspace (stages 2 and 3) | 482f2b7..9692383 | ccc87a1 |
| 2026-12-13 | 12: Word file, import, annexure check and safe releases (stages 4 and 5) | ccc87a1..0f360ad | 314f962 |
| 2026-12-13 | 13: hostile tests, phone and keyboard tests, guide | 314f962..47d0db3 | caf5e67 |
| 2026-12-13 | 14: fixes of the combined review, last round before version 1 | caf5e67..4ac047b | d5f4c8a |
| 2026-12-13 | 15: the Word file as a filed petition | d5f4c8a..70cfa62 | 85e5177 |
| 2026-12-13 | 16: document types, work tracker, Hindi drafts | 85e5177..796d155 | d5f724a |
| 2026-12-13 | 17: Hindi screens, page settings, points before filing | d5f724a..d02d75c | 459ed7c |
| 2026-12-13 | 19: fixes of the third review's 14 findings | 459ed7c..0c64596 | d7261d8 |
| 2026-12-13 | 20: one date form and setup notes | d7261d8..ca5dd71 | 4ce7bde |
| 2026-12-19 | 39: Hindi quotations, Indian time, Drive sign-in and tracker on a phone (last two repair commits 5a01df3 and 640bf6c) | af5b59f..fcdfb26 | c603894 |
| 2026-12-19 | 41: worker rules for planning, reviews and merges | c603894..db43345 | 0e7a1e7 |
| 2026-12-19 | 43: Dictate (final repairs ac35ac3 and fc16308 and the merge with main) | c603894..bd96d64 | aca835d |

The third review of the three rows of 19 December was done the same night, after its usage limit reset. Its findings are repaired in the follow-up pull request that adds these rows.

The combined review of pull requests 7, 8 and 12 ran on 2026-12-13 at 0f360ad, in three parts. It asked for changes in all three parts (18 findings). The fixes are in pull request 14. The same reviewer looked at the first rounds of pull request 14 and its findings were fixed there. Its last look, at 4ac047b, did not complete because its usage limit was reached. The other two reviewers approved 4ac047b.

Status: the third review of pull requests 13, 15, 16 and 17 and of the last round of pull request 14 ran on 2026-12-13 at d02d75c, in three parts. It asked for changes in all three parts (14 findings). The fixes are in pull request 19. Versions 1.0 to 1.3 were deployed on 2026-12-13 with the owner's approval, before that review. Pull request 19 merged with the approval of the other two reviewers, because the third reviewer reached its usage limit as that review started. Its look at 459ed7c..0c64596 is pending.

Status, later on 2026-12-13: the third reviewer was still at its usage limit when its look at 459ed7c..0c64596 was started again, so that look is pending, and so is its look at pull requests 20 and 21. Each range gets that review when the limit resets, and any finding is fixed in a follow-up.

Status, evening of 2026-12-13: the limit reset and the third reviewer looked at pull requests 19, 20 and 21. It had no findings on pull request 20. It asked for changes in pull request 19; those fixes go into the follow-up, version 1.5.1. It looked at pull request 21 at 80344d6, 3aedc43 and 662c72d and its findings are fixed in pull request 21. Its limit was reached again before its look at the last round, 662c72d..8050c9b, so that one is pending. The other two reviewers approved it.

Status, night of 2026-12-13: the third reviewer's limit reset and it looked at the last round of pull request 21, 662c72d..da3d993. It had no major findings and four minor ones; one of those, on very long names, is fixed in version 1.5.1 (pull request 22). A fix of a second one, a changed note beside a name, was taken out again there because it could interrupt typing. What merged after da3d993 in pull request 21 is one test helper and this log. No review is pending for pull requests 1 to 21.

Pull request 22 (version 1.5.1) was reviewed by all three. The last commit only takes out the change the third reviewer objected to and edits this log.

## Sol pending

The third reviewer reached its usage limit on the evening of 2026-12-14 and the review tool answered with a smaller model without saying so. Pull requests 27, 29 and 30 were merged without it. It reviewed all of them on 2026-12-15 after its limit was reset. Its findings are repaired in version 1.6.2.

It reached its limit again in the night of 2026-12-15. These parts were reviewed by the other reviewers only and wait for it:

- Pull request 33 (version 1.6.2): everything after c817daf. The third reviewer saw the state before and its findings are repaired.
- The pull request of one sign-in: the repairs after its second review.
- Pull request 64 (version 1.12.7), the announcement link check: reviewed by DeepSeek and Opus over five rounds, not by Sol. The last commit, af2ac93, takes the numeric-host rule back to the form both reviewed at f0cbfa9 and keeps the non-Latin fix of 911bf03, which both reviewed. One difference stays open for Sol to judge: a bare four-part number with no three-digit part, such as 1.1.1.1, passes in an announcement. DeepSeek rates this medium, Opus low (the line is plain text and never a link, only the admin writes it, and refusing it also refuses paragraph numbers such as 4.1.2.3).

Sol's batch review of pull requests 61, 62 and 64 ran on 2026-12-20 (early morning). It judged the bare 1.1.1.1 case above not a blocker. Its findings 1 to 4 and 6 are repaired in pull request 68 (version 1.13.1); findings 5 (oversize requests missing from the refusal history) and 7 ("Para 101.1.2.3" refused in an announcement) are repaired in the pull request that adds these lines.

Reviewed by DeepSeek and Opus only, waiting for Sol:

- Pull request 65 (version 1.12.8, the phone Dictate hotfix). Its last commit, 09491b0 (the level meter counts as working above exactly zero, and held pieces are sent before a failed piece is reported), merged without a review round after the two rounds HR and HS. The low findings HS left open (the nothing-heard check compared translated text, the laptop Dictate button could start from a box that is not a Dictate box, no tests for wiping the bytes of a dropped piece) are repaired in the pull request that adds these lines.
- Pull request 68 (version 1.13.1, admin limits and the announcement end date): three rounds; its last two low findings are repaired in the pull request that adds these lines.
- Pull request 69 (version 1.13.2, phone Dictate polish): four rounds; the last round approved.
- Announcement link check, a residual accepted on 2026-12-20: after an explicit paragraph label ("Para", "Paragraph", "¶") a bare four-part number passes, so "para 203.0.113.5" passes too. The citation and the address cannot be told apart; Sol asked for the citation to pass. The line is plain text, never a link, and only the admin writes it.
- Calendar reminder (PR 75) fix commits after its review, merged without a new round, for the next batch review: the reminder box moved outside the name choice, the guide line made truthful (the alert shows the event title; some calendars drop reminders from a file), tests for both. Open LOW: the alarm's own text is English on a Hindi screen.
- Two-paper review, a residual accepted on 2026-12-20: the per-document page budget counts only the first paper's pages. The second paper is capped at 60 000 characters and by the plan's page count in the panel, and one review is one unit of the month whatever the papers.
- Two-paper review (PR 72) fix commits after its last review, merged without a new round, for the next batch review: f600171 (a new main paper clears the second paper; helper moved) and the revert of 7f7f795 (usage figures against an override: taken out, it added a Durable Object call and left out the bonus; the LOW stays open).
- Phone Dictate cell (PR 76), residuals accepted on 2026-12-20 after the re-review (LOW only): the page foot over-reserves about 56 px in the five-cell bar; the Dictate word sits about 8 px lower than its neighbours and the bar grows by about 13 px in a draft; for one frame before the slot is found the circle shows no word; a nudge during the 5 s Undo window is not drawn (a screen reader still hears it).
- Reading batch fixes (PR 80), a residual accepted on 2026-12-21 (LOW): when the parts of a long review cannot be joined, the parts already read are kept and marked not complete, but the line on the screen says the answer was cut off, and there is no Try again for that case.
- Reading batch fixes (PR 80), further residuals accepted on 2026-12-21 (LOW, odd model output or rare states only): a point whose text starts with over 2,000 spaces is dropped on reopen; in a cut-off review a heading whose only point failed its check says it may not have been assessed; with the month used up, a second paper that never finishes loading leaves only Cancel.
- Reading batch fixes (PR 80), long quotes, residuals accepted on 2026-12-21 (LOW, a point goes to Not found, never a false pass): a quote that begins with hundreds of dots; a word of 200 or more letters broken at character 400; hundreds of dotted capital I. On screen a word broken at a line end shows a space after its hyphen; Copy and Word do not.

## Accepted small points, 21 Dec 2026

- 1.14.12 (sign-in keys, `apps/relay/src/auth.ts`): a waiting sign-in gives up after 2 seconds while a download may run 8 seconds, so in a slow minute the advocate has to press sign in again; one comment near the top describes the older rule; a few small test gaps. Both reviewers approved with these open.
- Shared limits on the admin page: an unknown field in the stored limits stops claims on purpose (no limit is ever lifted by a damaged value), so a later release that adds a field cannot simply be rolled back. The server cannot be rolled back to 1.14.12 or older after a limit was changed: fix forward. When the used amount and the highest lie within the same cent or minute, the form shows a lowest just above the highest and sometimes only Close is left, not always Back to the default.

## Drafting allowances (parts 3b and 3c), accepted small points

All of these matter only once `draftPeriod.rule` is on, except the last two.

- The first call of a document can be refused with nothing used yet when its largest possible cost is above that advocate's document, hour or day limit. The admin form does not warn about it, because the relay sends no such figure.
- A period that ran out of days and is renewed later is kept in the history as ended by the renewal.
- An open request for more whose limit has an unknown name shows neither as a request nor as unreadable.
- The history keeps 120 past periods; with the rule off old rows are not deleted.
- Going back to 1.15.2 is safe for every answer. A call running at that moment leaves its reserve in the cost of its document: reset that counter on the admin page after going forward again.
- A renewal whose answer was lost is remembered only until the admin signs out. After signing in again the page reads the figures afresh and shows the new allowance; Renew then makes one more. The same holds for a second tab.

## PR 102, 22 Dec 2026

- PR 102, range 8aba0f72..57821b0f: review fixes (1aa856b5, 92b268a5), the merge of main 97db9257 and the small follow-up fixes. Sol (gpt-6.2-sol) fully reviewed 8aba0f72 with no HIGH. Opus 5.6 and DeepSeek approved 92b268a5. The Sol check of this range hit the ChatGPT limit and doesn't count, so a full Sol review of the range is due after 9:02 PM IST on 22 December.

## PR 95, 22 Dec 2026

- PR 95, range c96f0ed6 up to the commit that adds this line: review rounds after Sol's approval of c96f0ed6 and the merge of main 0069020c (8d218f19). The test-only step count, on only when a test turns it on (6341a8bc; off in production: no Proxy, no counter change), counts: the citation-marker reads and loop steps of the right-to-left scan (c10124b5, 6341a8bc); the left-to-right span pass, the span cursor and stopInsideQuotation (c10124b5); the stops list, sentenceFor and its binary search firstStopFrom, the span reads inside draftQuotations, and the loops of quoteWordsUpTo and quoteContinuesAfter (the commit that adds this line). DeepSeek, Opus 5.5 and Opus 5.6 review this range; a full Sol review of it is due after the ChatGPT limit resets.

## PR 98 round 3, 22 Dec 2026

- PR 98, range 9cc617b5..237867f1: round 3 fixes after the last review (office words after a Hindi title; numbers W6; place or office word before a name W5; L1's round 3 probes with the reviewers' expected output; modal, personal cue, number cue, Acts and reports W8; title evidence, no crossing commas, Patna and Hindi forums W7) and the merge of main 0069020c. DeepSeek, Opus 5.5 and Opus 5.6 review this range; a full Sol review of it is due after the ChatGPT limit resets.

## PR 98 round 4, 22 Dec 2026

- PR 98, range ef630e71 up to the commit that adds this line: round 4 fixes after the Opus 5.6 review of ef630e71 (H1 to H4, M1 to M5), with one rule: where a new readability exemption cleared a word main hides, the code goes back to main's hiding. Titled paper words and no peeling of personal names, verbs after forums and a bounded title look-back (7cbe7437); case words only before numbers, listed report names, ALL-CAPS modals and a capped Aadhaar-like group run (41409541); main's hiding kept by the guard tests, with phone-shaped test numbers built at run time (4b704ecc); whole name runs of list words, three-word names, no new refusals, verbs and relations readable (17659a9b); registered common words in every casing, "the said Board" and "That Board meeting" readable, long digit runs (b60b38c6); a hidden spelling of a registered party hidden as the party is (19412ef5); and the merges of main 942e1cc4 and 05408023. Tests rewritten to main's hiding, each marked "round 4 ruling: back to main": p98.w2 (District Court Saket), p98.w1, p98.w4, p98.w6, p98.w8, commonNameWords and p98.r4.mask. A send-path comparison with main over 32,859 generated cases and a fresh set of 10,000 found no word main hides that this range sends clear, no private number lost and no new refusal. Its inputs held registered parties only: no word the advocate hid and no suggested hidden name, so it did not test the hidden-word exemptions; round 5 widened the inputs (below). DeepSeek, Opus 5.5 and Opus 5.6 review this range; a full Sol review of it is due after the ChatGPT limit resets.

## PR 98 round 5, 22 Dec 2026

- PR 98, range 4fc691ac up to the commit that adds this line: round 5 and round 6 fixes, with the rule that the new code may hide more than main, never less, and never refuses where main sends. Aliases keep the register's token, a role takes no stop, prose after a forum in capitals (8005676e); at most four words after a title, a stop after Advocate, Judge or Justice ends the name, forum and role words need support (cadcb933); name runs end at a line break and numbers are matched without one large pattern (c7f68c3b); numbers use main's legal-number test and runs of ten or more digits stay private (1c17e5fa); a capitalised name ends before a word in small letters, and a small-letter name after a role keeps only its supported words (9cc2ccab, ea61b91d); tests for legal words before a phone number (7f3e28e8). Round 6: the merge of main bfb336cc removes every hidden-word exemption, so a word the advocate hid or a suggested hidden name is always hidden, as on main (c632504d); a hidden spelling of a registered party is hidden also as a lower-case modal (8318a975); tests rewritten to that rule, each marked "round 6 ruling" (6d26a8a8); a test that only listed report names stay readable in a citation (06bc50bc); and the merges of main 7a4845d3 and bfb336cc. A send-path comparison with main over the 32,859 and 10,000 sets, 23,924 cases built from the reviewers' inputs and 2,652 cases with hidden words and suggested hidden names in every context the old exemptions covered finds no refusal where main sends and no private number lost. Two shapes send a word main hides and are accepted, so reviewers need not report them again: a legal word from the fixed lists before a phone number ("Claim Nos.", "Cri LJ") stays readable while the number is hidden, and the listed report name "SCC OnLine" in a citation stays readable while a hidden word after it is hidden; a hidden or registered "SCC" or "OnLine" is still hidden there. Sixteen-digit card numbers are hidden whole. DeepSeek, Opus 5.5 and Opus 5.6 review this range; a full Sol review of it is due after the ChatGPT limit resets.
