# The authorities and the four checks

The "Authorities" stage holds the judgments the draft relies on and it checks each citation it finds in the text.

## Adding a judgment

There are two ways in and both end in the list headed "Authorities".

1. "Search". The heading is "Search Indian Kanoon". Type in the box with the label "Case name, section or words" and press "Search". Under "Search results" each hit has an "Add" button. "Next page" moves on and an empty page says "No results on this page.".
2. A link. Paste a judgment's Indian Kanoon link under "Add from a link", in the box "Indian Kanoon link", then press "Add link".

Two lines under the search box say what the search is: "Text may not be sent to the model" and "Results are not kept after this session".

The search leaves your browser as words only. A registered party name is refused and the app says "Remove party names from the search". The search also has a monthly cap, which the page [the monthly limits](14-monthly-limits.md) explains.

A link that is not a judgment gives "That link is not an Indian Kanoon judgment". An empty box gives "Paste an Indian Kanoon link first.". A good one gives "Authority added.".

## The list

Each judgment in the list has an "Open" button and a "Remove" button. With nothing added you see "No authorities yet.".

A lookup that fails shows "Retry" beside the entry. The judgment is not dropped and the app does not pretend it was found.

## Marking a passage

Open a judgment and its text appears under "Judgment text".

1. Select the words that carry your point.
2. Press "Mark passage".

The passage joins the list under "Marked passages", where each one has a "Remove passage" button. That list is what a citation can be checked against.

While the text is being fetched you see "Loading judgment". A judgment that cannot be shown says "Lookup failed", "Not found" or "The terms do not permit showing this text". Those three are kept apart on purpose: an error is never shown as a judgment that does not exist.

The text of a judgment is kept only while the browser tab is open. It is never stored with the matter and never kept in a backup.

## The four checks

Press "Check citations" and the app reads the draft for citations. Each citation gets a row with four checks.

- "Identity": is this the judgment the citation names, with the right court, year and number? The answers are "Found", "Found but details differ", "Not found", "Lookup failed" or "Not checked yet".
- "Exact quotation": does the quoted words match the judgment text word for word? The answers are "Matches", "Does not match", "Not checked (source text unavailable)" or "Not applicable (no quotation)".
- "Support for the point": does the marked passage carry the proposition the sentence makes? The answers are "Supports", "Does not support" or "Not checked yet". Press "Check support" for this one, or "Check all citations" for every citation at once. "See what is sent" shows the words before they leave.
- "Later judicial treatment": the app shows the row and says "Not checked by the app".

Then it asks you to "Confirm" a citation you have read against its passage. Once confirmed, the line reads "You confirmed this proposition against the passage above.". If the passage changes later the citation shows "Lapsed", with the advice to read the passage again and confirm once more.

## Citations confirmed by you

Some judgments cannot be fetched from Indian Kanoon. For those the "Authorities" stage has a form to confirm the judgment by hand. Press the button for a judgment that is not on Indian Kanoon.

The form asks for the citation, the supporting passage, the paragraph number and a source link. Tick the box to say that you have read the passage in the judgment and that it states the point as the court's own view. "The passage may be at most 4000 characters." The source link must be a secure web address. Press the button to save the confirmation.

Only a digest of the passage is kept in the draft. The passage itself stays in your browser and is never sent to the server or to a model. The entry then carries the badge "Confirmed by advocate". The row says that the advocate confirmed this judgment and that the app did not check it.

The download gate accepts that confirmation for the citation, as it does a passage you marked. A judgment that is already on your Indian Kanoon list is used from that entry instead.

## The citation formats the app reads

The app reads the common Indian report citations in a draft. It recognises SCC, SCC OnLine, AIR, ACJ, RD, ARC, LiveLaw and ADJ and neutral citations with a court code and an optional bench suffix. The court code is INSC, a High Court code that ends in HC, the Kerala code KER or the Delhi code DHC. The app also reads the Rajasthan codes RJ-JD and RJ-JP, though those two spellings are not yet confirmed. A colon or a slash may separate the parts. A dotted or lower case spelling of a report reads as the same report.

A citation in one of these forms is checked against your authorities list like any other. One that is on no list is taken out of the draft or held back at the gate. The app can also name the report each citation belongs to.

## The open points

Two things are deliberately not done and the screen says so.

- Later treatment is not checked. Whether a judgment has been distinguished, doubted or overruled is your work. The row is there so nobody thinks the app did it. So later treatment is a reading you do yourself and how it should be weighed later is a known open point for the project, not a hidden gap.
- A judgment whose page numbers differ from the passage you marked cannot be reconciled by the app. It holds the citation back and says so and you decide.

## The download gate

Under the checks is a panel headed "Citation checks". It reads "Citation checks passed" or "Download blocked". When the drafted sections cite nothing, it reads "No citations to check in the drafted sections". Under it a line says that the "Check and download" stage also checks citations elsewhere in the file.

Every citation in the drafted sections must be on the authorities list and confirmed against a marked passage. While one is not, the panel says "Download stays blocked until each citation is confirmed against a passage from the identified judgment.".

A citation that you type yourself and that is on no list appears as an unlisted citation, with the advice to remove it or to cite a marked passage of a listed judgment instead. Nothing is quietly stripped from your draft. When the app itself drafts such a citation, it is taken out, the section says so and a question waits in the "Questions" panel of the "Draft" stage.

This panel reads the drafted sections. The "Check and download" stage reads every text the file prints and that is more than the sections: the list of dates, the annexure list, the case details, the names in the cause title and the written answers. Each of those is checked for a citation the list does not back. So a citation left in a dated event can read "Citation checks passed" here and still block there. That stage then says "Citations need work: add the missing authorities to the list and correct or remove any quotation that does not match, then export again.". Read both before you file and take the stricter answer.

Clearing the block is the work of a minute per citation and it is the check that matters most before a filing.

Next: [the annexures](09-annexures.md).
