# Arzi build plan: the case register (first version)

Final after review, 22 December 2026. Written by Fable 5.2 from the combined advice that Swapnil approved on 22 December 2026 (10:20 PM IST), then reviewed by a separate Fable 5.2 reviewer, by Opus 5.6 as a strict senior reviewer and by DeepSeek. All three said "ready after the HIGH points are fixed". Their points are worked into this text and listed in section 11.
This is a plan only. No code has been changed.

## 1. Goal

Today every draft in Arzi stands alone. A second paper in the same case starts from nothing, or from a one-time copy.
The case register gives a case a memory that the lawyer owns: one list of the people, facts, dates and orders of the case, each with its source and its standing, from which every new paper starts.

It is not an AI memory. The first version makes **no new call to any AI model**. Everything in it is ordinary browser code, so it adds no model cost of its own. A paper that starts with more facts sends more facts with each section, and that is the only cost effect.

## 2. Rules that every piece must follow

1. **Only the lawyer puts anything in the register.** Nothing enters, changes or leaves it automatically. The lawyer approves each item.
2. **Every item says where it came from and what it is.** Each fact, date and order carries its source, the day it was approved, the date it was true on where that matters and a standing (4.3).
3. **A confirmation belongs to one paper.** An item approved in the register is not thereby confirmed in any paper. A paper may state only what the lawyer confirmed for that paper (4.8).
4. **Inside a case, the register is the only road between papers.** Once a case has a register, no fact, date or order moves from one paper to another except through it (4.8). Otherwise the plain copy would carry an outdated fact around every safeguard below.
5. **Nothing is rewritten silently.** A later change never alters a paper. It raises a flag in each paper that used the old words and shows the difference.
6. **Nothing is ever lost, and a doubt never revives an old fact.** An item changes by gaining a new version; older versions stay. An entry that cannot be read in full cannot be used at all, so a damaged newest version can never bring an older one back into force.
7. **Papers are joined to a case by hand.** Arzi never joins two drafts by itself, and every link can be undone.
8. **No real name leaves the browser.** Every road that brings register words into a paper passes through one function that brings the names with them. `masking.ts` is imported, never edited. Real names never appear in a Drive file name, a Drive property or an error message.
9. **Nothing new goes to the server or to a model.** The register lives on the device and in the lawyer's own Google Drive and backup file. Register text reaches a model only as a fact the lawyer confirmed in a paper, through the request path that exists today.
10. **Old drafts are untouched.** A draft saved before this feature opens and saves back byte for byte. A build from before this feature, in another tab or on another device, must neither damage register data nor lose the links a paper holds.
11. **A check is called what it is.** The register says "approved by you on 12 December", never "verified".
12. **The feature sits behind a switch**, off until Swapnil turns it on. With the switch off, every request and every saved draft is byte for byte as before.

## 3. What exists today (each claim checked in the code by the reviewers, 22 December 2026)

- A draft is a `DraftRecord` (`packages/core/src/types.ts` line 39): a `meta` and a `body` (`MatterBodyV1`, `packages/core/src/matter.ts`). There is no case object.
- A body holds `parties` (with hidden words), `facts` (`proposed` or `confirmed`), `chronology`, one `impugnedOrder`, `annexures`, `reliefSought`, `caseDetails` and a `diary` of hearings. `meta` holds `status` (`in_progress`, `ready`, `filed`, `archived`), `nextDate` and `orderNote`.
- What is sent (`toPromptMatter`, `packages/core/src/sections.ts` lines 56 to 77): confirmed facts and confirmed date rows only, but **the order, the annexure descriptions, the interview answers, the relief and the answers go with no confirmed state at all**. Confirmed date rows are also printed in the list of dates by code, without a model.
- The diary is never sent and never printed (`caseDiary.ts`, decision 1).
- Name tags are made for each request from that draft's own parties (`runSection.ts`); masked text is never stored, so tags need not match between papers. What must hold is that every name in a carried text is on the receiving paper's list.
- "New paper from this case" (branch `l1/f-contracts`): **confirmed facts and date rows are copied and stay confirmed** (`newPaperFacts.ts` lines 4 to 6), and the copy works from an allow list that drops any key it does not name (`newPaperTypes.ts`, decision 1). Hidden words always come along, and a party whose name stands in a carried text comes along as a hidden word (decisions 2 and 3). A case link on the new draft is being added to that branch now.
- **Only unknown keys at the top level of a body survive a load and save** (`matterOps.ts` lines 626 to 629). A fact, a date row and the order are rebuilt from fixed keys (lines 227 to 246, 251 to 275, 540 to 545), so an extra key inside them is erased by the next save, in this build and in every older one. An unknown `source` word on a fact makes the whole draft unreadable in an older build.
- Sync (`apps/web/src/sync/sync.ts`, `mergeDrafts` in `drafts.ts`): a draft can have several Drive files, files are never changed, and only files downloaded in the same run are removed. Two different edits give a conflict copy of the whole draft, which copies the meta and the body (`drafts.ts` lines 325 to 351). The diary is merged entry by entry only when nothing else differs.
- The Drive listing ignores a file without `draftId`, `revision` and `updatedAt` (`drive.ts` lines 41 to 49), so an older build neither reads nor deletes any other file.
- The browser database is opened at version 1 with no handling of an open older tab (`draftStore.ts` lines 12 to 23).
- Only a change to a fact marks sections as needing a redraft; a change to a date row or the order does not, and the export gate has no check for it.
- In the calendar code `caseId` already means a draft's own id.

## 4. The design

### 4.1 A case and its papers

- A case is an id with a record of its own (4.2). The lawyer gives it a name (for example the client's surname and the year). The name is a client detail: it stays on the device, in Drive and in the backup.
- **Membership is written on each paper**, in one new top-level key of the draft body (called `caseLink` here; the calendar already uses `caseId` for something else). It holds the case id and, for each item taken from or given to the register, the item id, the entry id, the version id and the exact words at that moment. The first paper of a case gets the same key when the case is made, so it can be taken out like any other.
- "New paper from this case" writes the link on the new draft. C0 settles the one name and place with that branch before either merges.
- A draft belongs to at most one case. A draft with no link works exactly as today.
- A conflict copy of a draft is never a paper of the case. It is shown under its original as "conflict copy", is never a source and is never offered for taking. A deleted draft leaves the paper list and is shown as "removed".

### 4.2 The case record

One record for each case, in **a browser database of its own** for each account and in its own Drive files, never inside a draft. It holds:

| Part | What it holds |
|---|---|
| `name` | The lawyer's own name for the case. |
| `people` | Every party and every hidden word the case knows: name, other spellings and whether it is a party or only a word to hide. No roles, because a person's role changes from paper to paper. |
| `entries` | The facts, dates and orders of the case (4.3). |
| `papers` | One row for each linked paper (4.6). |

"Delete this case" removes the record and every link to it on all devices after one confirmation that names what goes. Client data must never be undeletable.

### 4.3 A register entry

An entry is one fact, one dated event or one order. It has a fixed id and a list of versions that only grows. A version, once written, never changes.

Each version holds:

- `text`: the words. A dated event also has `date` and `dateText`. An order also has `court`, `date`, `reference`, whether it is interim or final and its state: in force, stayed, modified or set aside.
- `asOn` (optional): the date on which the fact was true, for things that change, such as possession, custody, service or compliance.
- `standing`, chosen by the lawyer:
  - `ours`: a fact the lawyer puts forward as true.
  - `admitted`: a fact the other side has admitted. The entry must say by whom and where.
  - `other_side_says`: something another party asserts and the lawyer does not accept. The entry names who.
  - `disputed`: a point the two sides state differently.
- `source`: a paper of the case (draft id and title at that time), or a typed source for papers Arzi never drafted, such as the other side's counter-affidavit: document, date, paragraph and page.
- `reason`, on every version after the first:
  - `corrected`: the earlier words were wrong.
  - `later`: the earlier words were right on their date and things have changed since.
  - `varied_by_order`: an order changed the position.
  - `withdrawn`: the entry is taken off the list.
- `approvedAt` and the device that wrote it.
- `after`: the ids of the version or versions this one follows.

The version in force is the one that no other version follows. Clocks decide nothing here.

**An entry is usable only when it has exactly one version in force and every version in its history can be read.** If any version is unreadable, of an unknown shape, or names a parent that is missing, the whole entry shows "cannot be read in full", cannot be ticked, raises the flag of 4.9 and is stored and uploaded exactly as received.

### 4.4 How things enter the register

1. **From a paper.** In a linked paper the lawyer presses "Add to case register" and sees that paper's confirmed facts and confirmed dates, none ticked; proposed items are not offered. The order is offered on its own line. The lawyer ticks, checks the standing and approves. The standing shown first is `ours` for an item of the lawyer's own paper and it is always visible beside the item. The link is written on the source item too, so a later correction in that paper is noticed (4.9).
2. **Typed in the register**, with a standing the lawyer must choose and a source. The existing name suggestions run on the typed words, and a name found is offered for the people list before the entry is saved.
3. **When an existing draft is linked** (4.5), the list of point 1 is offered once.

An item that looks the same as an existing entry (same words in the comparison form, or same date and event) is shown beside it with the choice "same item", "new version of it" or "a different item". The same check runs after every merge from another device, because two devices can each add the same fact. Arzi never merges two items by itself.

### 4.5 Joining papers to a case

- "New paper from this case" links the new paper, because the lawyer started it from the case.
- "Add to a case" on a standalone draft: the lawyer picks a case or starts one. The screen names both sides before the link is made: "Join 'Stay application' to the case 'Sharma 2026' with 3 papers".
- "Take out of this case" undoes a link, for any paper including the first. The paper keeps its own facts; its links are kept in a "taken out" state so the step can be undone. Entries that named it as source stay and show "source paper no longer in this case".
- Not in the first version: suggestions of which papers belong together, and joining two cases.

### 4.6 The paper list

For each paper of the case the register shows its type, title and state (being drafted, ready, filed), and:

- **one line typed by the lawyer** on what the paper is for. Arzi writes no summary;
- the relief sought, word for word from the paper's own relief field;
- "Filed as it stands in Arzi" or "Changed after download", a mark the lawyer sets, because the Word file that was filed may differ from Arzi's text. If two devices disagree, "Changed after download" wins, as the cautious value. Such a paper shows that warning wherever its items are offered.

### 4.7 Two devices

- Merging two copies of a case record is the union of their versions, entry by entry, by version id, and the union of `people`. It gives the same result in any order and changes nothing when repeated. No conflict copy of a case is ever made and no clock is consulted.
- **The limits of 4.10 never apply in a merge.** A merge keeps everything and shows a notice when a case has grown past a limit.
- The same version id with different content on two sides: both are kept and the entry is "cannot be read in full".
- Two versions in force for one entry is a **conflict**, with two exceptions: two versions with identical content count as one, and two withdrawals count as one. A withdrawal against an edit is a conflict.
- The register shows a conflict side by side with device and time. The lawyer picks one or types a third, which becomes a new version following both. Settling is always allowed, whatever the limits.
- `people` only grows by merging. The lawyer can take a wrongly hidden word off the list; that is a marked change with its history kept, and it applies only to papers that take text afterwards.
- The purpose line of a paper follows the diary's rule (the later change wins).
- A case's Drive files follow the drafts' own rule: a file is never changed, every upload is a new file, and only files downloaded in this run are removed, after a successful upload. File names and properties hold ids only.
- The start screen shows when the register was last synced. When Create is pressed, the versions are checked again, and a tick whose entry has changed since the list was drawn is refused with the new words shown.
- If a paper has a case link and the case record is not on this device, the paper says so plainly instead of showing no flags.

### 4.8 Starting a paper from the register

**One list, not two.** In a case that has a register, the start screen of "New paper from this case" shows parties, court, case number and advocate as today, and in place of its facts, dates, order and bare-facts ticks it shows "From the case register". Below it, "In this paper, not yet in the register" lists the open paper's confirmed facts and dates; ticking one adds it to the register (4.4) and takes it in the same step. A case with no register yet keeps the plain copy, with one line offering to start a register.

In the list:

- Every usable entry is shown with its full words, standing, source, approval date and `asOn` date. Entries are grouped by source and dates are in date order. On a later visit, entries that are new or changed since this paper last took from the register are shown first.
- Entries with standing `ours` or `admitted` have a tick box, not ticked at the start. There is no "tick all".
- Entries that are `other_side_says` or `disputed`, in conflict, withdrawn or not readable in full are shown and **cannot be ticked**. The screen says why. The lawyer can type their own fact about such a point in the new paper.
- **The tick is the confirmation for this paper.** Above the list: "What you tick here will be used as a confirmed fact of this paper. A ticked date goes into the list of dates as it stands." The tick is recorded in that paper with the time, and the Facts and dates step shows "from the case register, approved on …" beside it.
- An entry with an `asOn` date shows that date in the tick line: "True as on 3 March 2026. Is it still so?"
- **Orders.** An order is never taken by a plain tick. The lawyer either picks it as this paper's impugned order, with the present order and the new one shown side by side if the paper already has one, or takes it as a date row. Its state (stayed, modified, set aside) is shown at that moment.
- The deponent's basis of knowledge is never carried from one paper to another.

**One function writes register words into a paper.** The start screen, a later "take from register" in an open paper, "Use the new words" (4.9) and the settling of a conflict all go through it. It adds the text and, in the same step, every name from the case's people list that stands in that text: as a party when the lawyer ticked the parties and gave roles, otherwise as a hidden word (the rule of `carryParties`). No other code may write register text into a paper.

Two further guards for names: the people list is refreshed whenever a linked paper is saved with a new party or hidden word, and before each request of a paper that holds register links, the case's names are looked for in the outgoing texts; one that is not yet on the paper's list is added as a hidden word and the lawyer is told. These may hide more than today, never less.

### 4.9 When something changes later

A paper holds, for each linked item, the entry, the version and the words taken. A flag is raised when the entry's version in force is no longer that version, when the entry is in conflict or not readable in full, or when the paper's own words no longer match the words taken.

All flags of a paper are on one screen, each with the paper's present words and the register's present words side by side and the reason:

- `corrected`: "Use the new words" or "Keep this paper's words".
- `later` or `varied_by_order`: the new version is offered as an additional fact; the old one stays unless the lawyer takes it out.
- `withdrawn`, or a change of standing to `other_side_says` or `disputed`: "Take this fact out of the paper" or "Keep this paper's words". "Use the new words" is not offered.
- In conflict or not readable in full: no choice here; a link to the register to settle it first.

Further rules:

- A choice is remembered against that version only. A newer version raises the flag again.
- "Use the new words" goes through the one function of 4.8, so names are covered. It marks as needing a redraft every section that rests on the changed fact, **date row or order**; date rows and the order are new here and are part of piece C6. Nothing is redrafted by itself.
- A filed paper gets the flag and no button to change it. Only a `corrected` version shows "This paper is filed. Consider whether a correction needs to be moved." A `later` version does not, because a paper that was true on its date needs no correction.
- The other direction: when the lawyer edits, in a paper, an item linked to the register (taken from it or given to it), the paper asks once "Also put this in the case register?" and asks for the reason (`corrected` or `later`). "No" is remembered for that version.
- **Download.** The check lives in the export gate (`exportGate.ts`), beside the existing checks and weakening none. For a paper that is not filed, the Word file is not made while any flag has no choice, or while any section still rests on words the lawyer chose to replace. The screen lists them. "Keep this paper's words" is a choice, so the lawyer is never stuck; they only cannot download without having decided.
- The case page lists the papers already marked filed or changed after download that hold words since corrected.

### 4.10 Limits

- At most 500 entries in a case and 50 versions of one entry. At the limit the screen refuses a new entry or version with the count, and never drops an old one. Merging and settling a conflict are exempt.
- Entry text has the same length limit as a fact today.

## 5. Pieces, in build order

Each piece is sized for one worker under the planning rule of about 12 minutes and 20 files. Write the failing tests first. Contract files are planner-owned. Use only made-up names and facts in tests.

**Before C0:** "New paper from this case" and the open name-hiding work are merged.

**C0. Contract and stored shapes (planner).**
Types for the case record, entry, version, paper row and the `caseLink` key; signatures of every pure function; the switch; the name and place of the case link agreed with "New paper from this case"; the allow list of that feature extended so a copied item keeps its link.
Tests: a draft with `caseLink` loads and saves in this build with the key intact, **and in the build before this feature** (run the old `parseMatterBody` on it); a draft without it is byte for byte as before; no new value is added to `FactSource`; the old Drive listing ignores a case file and the old clean-up never deletes one; an older build restoring a backup that holds cases either keeps them or refuses with a clear message (if it does neither, the backup format version is raised).

**C1. Which papers make a case.** Pure functions: papers of a case from the list of drafts; link, take out and undo.
Tests: the first paper can be taken out; a conflict copy is never a paper of the case; a deleted draft is left out; take out then undo returns the same state; a link change alone is seen by sync as a real edit.

**C2a. The merge.** The pure function of 4.7 in `packages/core`.
Tests: merge(a, b) equals merge(b, a); merge(a, a) equals a; three devices in any order reach one result; nothing held by one side is lost; two edits give a conflict; identical edits and two withdrawals do not; withdrawal against edit does; same id with different content is "cannot be read in full"; a damaged **newest** version never puts an older one in force; two sides of 50 versions merge without loss; `people` is a union.

**C2b. The store.** A separate database for each account.
Tests: the drafts database and its version are untouched; an older build in another tab still opens every draft; switching account or signing out shows no other account's case.

**C2c. Drive.** Case files under the rule of 4.7.
Tests: no file is changed in place; only files downloaded in the run are removed; names and properties hold ids only; restore on an empty browser brings back the case and its links.

**C2d. Backup.** An optional `cases` part.
Tests: an old backup restores as before; a backup restored over a newer register is merged, not written over; the screen reports how many cases were restored.

**C3a. Entry rules.** Add, new version with reason, standing, withdraw, the usable rule of 4.3 and the look-alike check.
Tests: every change adds a version and keeps the old; only confirmed items of a paper are offered; a typed entry cannot be saved without a standing and a source; `admitted` needs by whom and where; limits refuse and never drop; look-alikes are found after a merge.

**C3b. The register screen.** Entries, history, conflict view, delete case.

**C4. Names.** The people list (union, refresh on save, removal by the lawyer) and the one function of 4.8. Add only; run the word-by-word comparison tool before review. **C5 must not merge or be switched on before C4.**
Tests: a name in register text that is not among the paper's parties is hidden in that paper's outgoing request; a name first typed in a register entry is offered for the list; other spellings and Hindi spellings are covered; taking out a paper removes no name; the guard before a request adds a missing case name; a paper with no `caseLink` sends byte for byte what it sent before.

**C5a. Taking rules.** What can be ticked, the tick as confirmation, the order rule, the recheck on Create, links written on both sides.
Tests: only `ours` and `admitted` entries can be ticked; a conflicted, withdrawn or unreadable entry cannot; nothing reaches `toPromptMatter` without a recorded tick; an existing order is never replaced without the side-by-side question; a tick on an entry changed since the list was drawn is refused; the basis of knowledge is not carried.

**C5b. The start screen.** One list in a case with a register; the plain copy only in a case without one.
Tests: in a case with a register the plain facts, dates, order and bare-facts ticks are absent; nothing is ticked at the start; there is no "tick all".

**C6a. Flag rules.** 4.9 as pure functions, and the redraft mark for date rows and the order.
Tests: each reason raises the right flag in every paper that holds the old version and in no other; an edit in the source paper raises the question; a choice holds for one version only; "Use the new words" marks the sections resting on a fact, a date row and the order; a `later` version on a filed paper shows no correction line.

**C6b. Flag screen and export gate.**
Tests: no existing block of the export gate is weakened; an unfiled paper with an undecided flag cannot be downloaded; after "Use the new words" and a redraft **the text of the Word file** holds the new words and not the old; a filed paper offers no change.

**C7. The paper list and the case page.** 4.6.
Tests: the relief sought is the paper's own text; the purpose line is never filled by code; "Changed after download" wins a disagreement; none of this reaches `toPromptMatter` or the Word file.

**C8. Whole-flow tests, wording and guide.** Two simulated devices from first entry to settled conflict to flag to download; restore on an empty browser; the switch off; `npm run privacy`; in a case of made-up names, no request of a paper that took register text contains a name from the people list. English and Hindi wording. One guide page.

Order: C0; then C1, C2a and C2b together; then C2c, C2d and C3a; then C3b and C4; then C5a and C5b; then C6a, C6b and C7; then C8.

## 6. Choices made in this plan, for Swapnil to overrule

All three reviewers agreed on the first. The others are the stricter of the options raised.

1. **The tick on the start screen is the confirmation** for the new paper (one check, with the full words, source and date in view, no "tick all"). The alternative, confirming again in the Facts and dates step, was rejected by all reviewers because a second check gets pressed through.
2. **An unfiled paper cannot be downloaded while a register flag is undecided.** "Keep this paper's words" counts as a decision.
3. **Admissions are in the first version** as their own standing, with by whom and where.
4. **Old facts are not asked to be confirmed again after a period.** The approval date and the "true as on" date are shown instead.
5. **Items from the lawyer's own paper start with the standing `ours`**, shown beside each item; typed entries have no starting value.

## 7. Not in the first version

- Summaries written by an AI, and a box for asking questions about the case.
- Learned wording preferences. When built, they belong to the lawyer across all cases.
- Using `other_side_says` and `disputed` entries in drafting. A reply or rejoinder gains most from this; it needs a change to the prompts and to the grounding check, so it is the first thing to plan next.
- Suggestions of which papers belong together, joining two cases and copying an entry to a connected case.
- The line for relief granted, the hearings of all papers on one page and a printable case index.
- Reference papers (their own approved plan stands).

## 8. Known limits to state honestly

- The register is only as right as what the lawyer approved. It makes a wrong fact easier to find and correct in every paper; it does not detect one.
- A flag says that the register changed. It does not say what was filed in court.
- The annexure descriptions, interview answers and relief of a paper are outside the register and are sent as they are today.

## 9. Cost

No new model calls. Illustration only: twenty extra confirmed facts of forty tokens each add about 800 input tokens to a section request, about 6,400 over eight requests. Measure on the first real cases.

## 10. Waiting on other work

- "New paper from this case": the case link must be a top-level key of the draft body under a name that does not clash with the calendar's `caseId`, written on the first paper as well, and its copy must keep that key.
- The open name-hiding work must be merged before C4.

## 11. What the reviews changed

Found by all three reviewers:
- Links kept inside a fact would be erased by the next save, so the flags would stop silently. Links moved to one top-level key.
- A damaged newest version would have brought an old fact back into force. An entry that cannot be read in full is now unusable.
- Three roads brought register words into a paper without covering names. One function now serves every road.
- Merge gaps: limits during a merge, the same fact added on two devices, no rule for `people`.
- Conflict copies would have joined the case by themselves.

Found by Fable 5.2 and Opus 5.6:
- The plan wrongly said copied facts arrive unconfirmed; they arrive confirmed. The plain copy is therefore replaced by the register list inside a case.
- The order has no confirmed state and a paper holds only one. Orders have their own rule.
- Raising the version of the browser database would lock an older tab out of every draft. Cases get their own database.

Found by Opus 5.6:
- "Wrong" and "changed later" are different. Versions carry a reason and facts a "true as on" date.
- "Use the new words" did not reach the Word file for date rows and orders, and nothing stopped a download. Both are now in C6.
- A correction made in the source paper was missed. The link is now written on both sides.
- The other side's papers had no place as a source; admissions added.
- A stale device: last-synced time and a recheck on Create.

Found by DeepSeek:
- The download check belongs in the export gate, beside the existing checks.
- An older build restoring a newer backup must not drop the register silently.
- The lawyer must be able to take a wrongly hidden word off the people list.
- `replaced` as a standing was unclear; it is now a reason on a version.

Not taken up: dropping the question "Also put this in the case register?" (Fable), because Opus showed corrections would otherwise be missed; and asking the lawyer to confirm old facts again after a period (raised by Opus as a question).
