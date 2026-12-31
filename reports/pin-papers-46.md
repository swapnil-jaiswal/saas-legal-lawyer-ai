# pin-papers-46: old-draft printed paper text, main 8bb921a8 vs l2/ready-next-1580b 0b44b78c

READ ONLY. No repo file changed, no commit, no push. Base 0b44b78c (= origin/l2/ready-next-1580b), main 8bb921a8.

Status: open (no origin/l1/* branch or existing report for this point; both commits still differ on the old-draft pin).

Method: two detached /tmp worktrees (8bb921a8 and 0b44b78c), node_modules cp -al. Harness copied from packages/core/src/oldDrafts.paper.test.ts lines 1-92 (same oldDraftOf/buildOldMatrix, ALL_DEFINITIONS 23 x en/hi = 46 papers) plus a writer of the generated lines; run with NODE_OPTIONS=--max-old-space-size=1536 npx vitest run ... --maxWorkers=2 in each worktree. Lines diffed with difflib.SequenceMatcher; every emitted set matched its own commit's oldDrafts.paper.pin.json (46/46 on both). Commits named by git log -S on the new words in 8bb921a8..0b44b78c and checked against the source change that prints the line. Worktrees and scripts removed at the end.

Summary: 46 papers; 27 same, 19 different.

| Paper id | Same/different | First 3 differing lines (old -> new) [commit] |
|---|---|---|
| petition\|en | different | L42: `cause_title\|paragraph\|1. Zorvan Quillfeather` -> (removed) [f1a08bbc5]<br>L43: `cause_title\|paragraph\|…Petitioner(s)` -> (removed) [f1a08bbc5]<br>L44: `cause_title\|paragraph\|VERSUS` -> (removed) [f1a08bbc5] |
| petition\|hi | different | L1: `index\|heading\|INDEX` -> `index\|heading\|अनुक्रमणिका` [29ad40172]<br>L4: `index\|table\|Annexure` -> `index\|table\|अनुलग्नक` [29ad40172]<br>L42: `cause_title\|paragraph\|1. Zorvan Quillfeather` -> (removed) [f1a08bbc5] |
| stay\|en | same | — |
| stay\|hi | different | L1: `index\|heading\|INDEX` -> `index\|heading\|अनुक्रमणिका` [29ad40172]<br>L4: `index\|table\|Annexure` -> `index\|table\|अनुलग्नक` [29ad40172] |
| misc_application\|en | same | — |
| misc_application\|hi | same | — |
| condonation_application\|en | same | — |
| condonation_application\|hi | same | — |
| early_hearing_application\|en | same | — |
| early_hearing_application\|hi | same | — |
| amendment_application\|en | same | — |
| amendment_application\|hi | same | — |
| substitution_application\|en | same | — |
| substitution_application\|hi | same | — |
| interim_relief_application\|en | same | — |
| interim_relief_application\|hi | same | — |
| injunction_application\|en | different | L11: `brief_facts\|paragraph\|1 Invented text of brief_facts.` -> `brief_facts\|paragraph\|1. Invented text of brief_facts.` [62c052933]<br>L13: `prima_facie_case\|paragraph\|2 Invented text of prima_facie_case.` -> `prima_facie_case\|paragraph\|2. Invented text of prima_facie_case.` [62c052933]<br>L15: `balance_of_convenience\|paragraph\|3 Invented text of balance_of_convenience.` -> `balance_of_convenience\|paragraph\|3. Invented text of balance_of_convenience.` [62c052933] |
| injunction_application\|hi | different | L11: `brief_facts\|paragraph\|1 Invented text of brief_facts.` -> `brief_facts\|paragraph\|1. Invented text of brief_facts.` [62c052933]<br>L13: `prima_facie_case\|paragraph\|2 Invented text of prima_facie_case.` -> `prima_facie_case\|paragraph\|2. Invented text of prima_facie_case.` [62c052933]<br>L15: `balance_of_convenience\|paragraph\|3 Invented text of balance_of_convenience.` -> `balance_of_convenience\|paragraph\|3. Invented text of balance_of_convenience.` [62c052933] |
| notice_tpa_106\|en | same | — |
| notice_tpa_106\|hi | same | — |
| notice_ni_138\|en | same | — |
| notice_ni_138\|hi | same | — |
| replication\|en | different | L10: `reply\|paragraph\|1 Invented first paragraph.` -> `reply\|paragraph\|1. Invented first paragraph.` [5ab93c6bc]<br>L11: `reply\|paragraph\|2 As sworn in paragraph 1 of the verification.` -> `reply\|paragraph\|2. As sworn in paragraph 1 of the verification.` [5ab93c6bc]<br>L13: `verification\|paragraph\|1 Invented verification of the factual contents.` -> `verification\|paragraph\|1. Invented verification of the factual contents.` [5ab93c6bc] |
| replication\|hi | different | L10: `reply\|paragraph\|1 Invented first paragraph.` -> `reply\|paragraph\|1. Invented first paragraph.` [5ab93c6bc]<br>L11: `reply\|paragraph\|2 As sworn in paragraph 1 of the verification.` -> `reply\|paragraph\|2. As sworn in paragraph 1 of the verification.` [5ab93c6bc]<br>L13: `verification\|paragraph\|1 Invented verification of the factual contents.` -> `verification\|paragraph\|1. Invented verification of the factual contents.` [5ab93c6bc] |
| rejoinder\|en | same | — |
| rejoinder\|hi | same | — |
| evidence_affidavit\|en | same | — |
| evidence_affidavit\|hi | same | — |
| first_appeal\|en | different | L16: `index\|table\|Grounds of appeal` -> `index\|table\|GROUNDS` [9dabca38b]<br>new L41: (added) `\|paragraph\|Date of the decree: 10 January 2030` [6c4d316d4]<br>new L42: (added) `\|paragraph\|Date the certified copy was applied for: 10 January 2030` [6c4d316d4] |
| first_appeal\|hi | different | L1: `index\|heading\|INDEX` -> `index\|heading\|अनुक्रमणिका` [29ad40172]<br>L4: `index\|table\|Annexure` -> `index\|table\|अनुलग्नक` [29ad40172]<br>new L41: (added) `\|paragraph\|डिक्री की तिथि: 10 जनवरी 2030` [6c4d316d4] |
| second_appeal\|en | different | L19: `index\|table\|Grounds of appeal` -> `index\|table\|GROUNDS` [9dabca38b]<br>new L44: (added) `\|paragraph\|Date of the decree: 10 January 2030` [6c4d316d4]<br>new L45: (added) `\|paragraph\|Date the certified copy was applied for: 10 January 2030` [6c4d316d4] |
| second_appeal\|hi | different | L1: `index\|heading\|INDEX` -> `index\|heading\|अनुक्रमणिका` [29ad40172]<br>L4: `index\|table\|Annexure` -> `index\|table\|अनुलग्नक` [29ad40172]<br>new L44: (added) `\|paragraph\|डिक्री की तिथि: 10 जनवरी 2030` [6c4d316d4] |
| fafo\|en | different | L16: `index\|table\|Grounds of appeal` -> `index\|table\|GROUNDS` [9dabca38b]<br>new L41: (added) `\|paragraph\|Date of the order: 10 January 2030` [6c4d316d4]<br>new L42: (added) `\|paragraph\|Date the certified copy was applied for: 10 January 2030` [6c4d316d4] |
| fafo\|hi | different | L1: `index\|heading\|INDEX` -> `index\|heading\|अनुक्रमणिका` [29ad40172]<br>L4: `index\|table\|Annexure` -> `index\|table\|अनुलग्नक` [29ad40172]<br>new L41: (added) `\|paragraph\|आदेश की तिथि: 10 जनवरी 2030` [6c4d316d4] |
| special_appeal\|en | different | L16: `index\|table\|Grounds of appeal` -> `index\|table\|GROUNDS` [9dabca38b]<br>new L41: (added) `\|paragraph\|Date of the order: 10 January 2030` [6c4d316d4]<br>new L42: (added) `\|paragraph\|Date the certified copy was applied for: 10 January 2030` [6c4d316d4] |
| special_appeal\|hi | different | L1: `index\|heading\|INDEX` -> `index\|heading\|अनुक्रमणिका` [29ad40172]<br>L4: `index\|table\|Annexure` -> `index\|table\|अनुलग्नक` [29ad40172]<br>new L41: (added) `\|paragraph\|आदेश की तिथि: 10 जनवरी 2030` [6c4d316d4] |
| counter_affidavit\|en | different | L12: `preliminary_submissions\|paragraph\|1 Invented first paragraph.` -> `preliminary_submissions\|paragraph\|1. Invented first paragraph.` [bcd47c37b]<br>L13: `preliminary_submissions\|paragraph\|2 As sworn in paragraph 1 of the verification.` -> `preliminary_submissions\|paragraph\|2. As sworn in paragraph 1 of the verification.` [bcd47c37b]<br>L15: `para_wise_reply\|paragraph\|3 Invented text of para_wise_reply.` -> `para_wise_reply\|paragraph\|3. Invented text of para_wise_reply.` [bcd47c37b] |
| counter_affidavit\|hi | different | L12: `preliminary_submissions\|paragraph\|1 Invented first paragraph.` -> `preliminary_submissions\|paragraph\|1. Invented first paragraph.` [bcd47c37b]<br>L13: `preliminary_submissions\|paragraph\|2 As sworn in paragraph 1 of the verification.` -> `preliminary_submissions\|paragraph\|2. As sworn in paragraph 1 of the verification.` [bcd47c37b]<br>L15: `para_wise_reply\|paragraph\|3 Invented text of para_wise_reply.` -> `para_wise_reply\|paragraph\|3. Invented text of para_wise_reply.` [bcd47c37b] |
| other_party_application\|en | same | — |
| other_party_application\|hi | same | — |
| interim_order_application\|en | same | — |
| interim_order_application\|hi | same | — |
| criminal_application\|en | same | — |
| criminal_application\|hi | same | — |
| writ_rejoinder_affidavit\|en | different | L17: `verification\|paragraph\|1 Invented verification of the factual contents.` -> `verification\|paragraph\|1. Invented verification of the factual contents.` [c36c74006] |
| writ_rejoinder_affidavit\|hi | different | L17: `verification\|paragraph\|1 Invented verification of the factual contents.` -> `verification\|paragraph\|1. Invented verification of the factual contents.` [c36c74006] |

Commits named:
- 29ad40172 Hindi index and titles: words the app already prints
- f1a08bbc5 Keep the party block in the memo only and update the stored sample
- 62c052933 Print the definition numbering marks on injunction paragraphs
- 5ab93c6bc Print a full stop after a replication paragraph number
- bcd47c37b Print the counter affidavit paragraphs with the rule's full stop
- c36c74006 Join repair: keep the court heading and respondent blocks on old drafts, the old verification number and the annexure word
- 9dabca38b Print appeal grounds with the court template heading and numbering
- 6c4d316d4 Print the entered appeal dates under the memo of parties
- 8e91be85e Print the replication deponent name above the signature and set the advocate block apart

Note: where a paper has more than 3 differing lines, the remaining lines come from the same commit set; e.g. replication also inserts `verification\|paragraph\|Mirel Tandakar` and `advocate_block\|paragraph\|` [8e91be85e], and appeal papers also change the grounds heading/numbering [9dabca38b].
