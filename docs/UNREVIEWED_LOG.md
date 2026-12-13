# Unreviewed log

Commits that reached the main branch without a review round are listed here, with the reason. The next review brief must cover them.

| Date | Commit range | Reason |
| --- | --- | --- |
| 2026-12-12 | d92e5bd..2b4b00b (commits dd53785 and 2b4b00b) | Second fix round on the stage 0 scaffold, pushed after its three reviews. To be covered by the review brief of the contract pull request (p0-contract) |
| 2026-12-12 | d184ac4 and 95e476e | Initial plan documents, committed before any review process existed |

## Pending third review

Pull requests that merged with two of the three reviews, because the third reviewer was out of its usage limit. One combined review covers all of them before any release.

| Merged | Pull request | Commit range | Merge commit |
| --- | --- | --- | --- |
| 2026-12-13 | 7: drafting core and relay routes (stages 2 and 3) | 56cc396..482f2b7 | 089ec25 |
| 2026-12-13 | 8: matter workspace (stages 2 and 3) | 482f2b7..9692383 | ccc87a1 |
| 2026-12-13 | 12: Word file, import, annexure check and safe releases (stages 4 and 5) | ccc87a1..0f360ad | 314f962 |
| 2026-12-13 | 13: hostile tests, phone and keyboard tests, guide | 314f962..47d0db3 | caf5e67 |

The combined review of pull requests 7, 8 and 12 ran on 2026-12-13 at 0f360ad, in three parts. It asked for changes in all three parts (18 findings). The fixes are in the pull request `sol-fixes`, and the same reviewer checks them there, together with pull request 13. Until that review approves, nothing is released.
