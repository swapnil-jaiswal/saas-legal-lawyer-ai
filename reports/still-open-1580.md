# Still open on 1.58.0: MUST heads with merge conflicts

Base: l2/ready-next-1580b 0b44b78c. Checked by script, no model: each head's test files were copied onto the base and run, and only the tests the head itself added are counted. Older tests in the same files were left out, because many of them fail only because the base has moved on.

A failing added test can also mean 1.58.0 changed that behaviour on purpose; each repair brief checks that first.

Next step: run the same check again on L1's joined 1.58.0 head, and repair only what is still open there, as small commits with the wanted output written in the brief.

## Already done on 1.58.0: drop

| Head | Added tests passing |
|---|---|
| rp-fv-injunction | 20 of 20 |
| rp-fv-plaint | 10 of 10 |

## Nearly done: waits

| Head | Failing | What |
|---|---|---|
| rp-fv-counter | 1 of 14 | asks in Hindi for the petition answered and not an impugned order |

## Still open

| Head | Failing added tests | What |
|---|---|---|
| g10-revise-one | 6 of 6 | revising one paragraph does not keep every other paragraph, label, citation and confirmation byte for byte |
| empty-answers | 2 of 2 | an old draft prints a bare heading; empty required sections are not stopped |
| rp-fv-n106 | 11 of 14 | the typed sender label is not printed on both notices (English and Hindi); a placeholder in the sender line is not stopped |
| rp-fv3-counter-n1570b | 6 of 7 | counter affidavit opening line with blank particulars: the download message names the wrong place or is missing |
| rp-fv3-up1471hia-n1570b | 8 of 9 | Hindi missing-details message (the screen word for the addressee, screen labels); one expectation (export with a warning) is the opposite of the en and hib heads (stop) |
| rp-fv-ws | 7 of 10 | side labels (appeal Appellant and Respondent, replication Plaintiff and Defendant); asking for a check when part of the court format is unconfirmed |
| batch-more | 21 of 64 | for example a cleared Filed under box with an older blank answer, a malformed placeholder line warning, the injunction court heading in English and Hindi |
| req-dates | 4 of 12 | empty fact dates not stopped and named; the notice date line; the Word text checks |
| rp-fv-writ | 3 of 11 | the earlier proceedings slot when the choice is unset, and its warning |
| n-notice-parties | 1 of 2 | the Hindi opening with and without an advocate, for one and two senders |

All ten touch files L1 holds for 1.59.0.
