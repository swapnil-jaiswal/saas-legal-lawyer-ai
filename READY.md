# L2 ready pieces

| branch | commit | what it does | tests and check | files shared with L1 | must |
|---|---|---|---|---|---|
| l2/ready-t-form | a6c91873 | New paper list in five groups, Not yet confirmed said once, no High Court choice on notices, Lucknow Bench wording | gate: TYPES-OK LINT-OK privacy: 0 findings, 17 commits scanned Test Files  1 failed | 18 passed (19) Tests  2 failed | 135 passed (137); check CK t-form-r2: HIGH 0, MEDIUM 0, LOW 1 | none | can wait |
| l2/ready-amt-tiny | 5933f021 | Amount check reads only one whole figure in digits; two different figures warn; anything else one soft note | gate: TYPES-OK LINT-OK privacy: 0 findings, 6 commits scanned Test Files  2 passed (2) Tests  15 passed (15); check CK amt-tiny-r3: HIGH 0, MEDIUM 0, LOW 3 | none | must |
