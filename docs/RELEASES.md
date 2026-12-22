# Releasing Arzi

This page is for the owner. It lists the steps that turn the current branch into
a version the advocate can use, and the steps that undo a bad release. The
short version: bump the version, write the changelog entry, run the checks on
the sample matters, open one Word file by hand, deploy, and keep a way back.

## 1. What a release is

A release is a numbered copy of the web app that the advocate opens at the same
address every day. The address stays the same. What changes is the version and
the code behind it. Nothing in a release moves, renames or deletes the
advocate's own files.

## 2. Before every release

Run the checks in this order, from the top folder of the repository, and stop at
the first one that fails:

    npm run lint
    npm run typecheck
    npm test
    npm run privacy
    npm run release-check

`npm test` does not need a local run when the run that `ci` started on `main` is
green for the exact commit being released, because CI runs the same full suite.
A green pull request is not enough, because merging makes a new commit. The other
checks in this list still run locally.

The release check is the guard for Word output. It builds every sample matter in
`samples/matters` for both document kinds, the petition and the stay
application, through the real export steps: the same gate, the same document
build and the same docx parts the Export tab uses. It then checks that two runs
give the same XML and compares every part of each package: the document, the
styles, the settings, the headers and footers, the relationships, the content
types and the properties, each against the copy stored for that sample under
`samples/matters/expected`. A part that appears or disappears is a change like
any other. It needs no browser and no network, and it writes nothing outside
that folder.

Text inside `w:t` is compared character by character, so a space a run preserves
is part of the comparison and a stored file shows such a space as `·`. Nothing
in a run is trimmed. The only whitespace the stored copy leaves out is the
indentation an element holds beside its child elements, which no reader of a
Word package prints.

The stored form is reversible: one text has one stored line and no two texts
share a line. A middle dot or a backslash that stands in the text itself is
written with a backslash, `\·` and `\\`, and so are a tab, a line break and a
carriage return, `\t`, `\n` and `\r`. So a literal dot in a paragraph can never
read as the space a run kept, and the letters `\n` in a paragraph can never read
as a line break.

The exact bytes count as well, not only the readable lines. Each sample stores a
`sha256.txt` beside its parts with one line per part, the SHA-256 of the bytes
the package would hold, so a change the readable form cannot show is still a
change and a stored file that was edited by hand is caught. Every part's XML
declaration is checked too: it has to name version 1.0 and an encoding, and the
part's bytes have to be that encoding and read back as the same text. A part
that says UTF-16 over UTF-8 bytes is refused, and so is a part whose text does
not survive its own bytes.

The samples are counted, never assumed. The set a release must keep is fixed in
the release check itself, four names: `clean`, `full`, `missing-annexure` and
`unknown-template`. `samples/matters/required-samples.txt` is the readable copy
of that set and has to name exactly those four. A required sample with no matter,
a matter that is not in the list, a list that names something else or has gone
missing, or stored XML that belongs to no matter all fail the run. `--update`
never rewrites the set or the list, so deleting the list and the other samples
cannot shrink the check: the run that compares the repository's own stored copy
still has to hold all four. Losing three inputs while their stored XML stays
behind is exactly the kind of reduced coverage that must never pass.

A sample that stores a citation confirmation is put through the app's own
confirmation rule: the paragraph, the sentence that states the proposition and
the passage text are hashed as the app hashes them and compared with the stored
confirmation, and the passage must still be marked in its judgment. The passage
text comes from a small invented fixture beside the release build, because this
run has no session and no network to read the judgment. Every stored
confirmation is checked, including one that no paragraph cites: an orphan
confirmation fails the run, because nothing on screen would ever validate it. So
does a mark whose start or end lies outside its passage, or whose text is not
the text the mark was made against. A confirmation with a wrong fingerprint, or
a passage that is not marked, fails the run as before.

A failing run names the sample, the part, the element and the attribute that
moved, prints the first differing lines, at most twenty, and exits with code 1.
Read those lines before you accept them: if the change is the one you meant, go
to section 6.

A sample that the export gate refuses, for example one whose template the app
cannot read, prints the gate's reasons and stores no XML. That is a report, not
a failure, unless the sample's own data does not hold together: a confirmation
that no longer matches the draft is reported as such and fails the run. A run
without `--update` fails when a sample that does build has no stored XML,
because a sample with no stored XML proves nothing.

## 3. Version

The version lives in the top `package.json`. Use the small number for a fix, the
middle number for a new feature and the large number for a change that alters a
stored draft's format. Raise it once per release, in the same commit as the
changelog entry, and tag that commit with the same number. A working tree that
is not clean does not get a version.

## 4. Changelog

Every release adds one section at the top of this page under "Releases", with
the version, the date and one line per change in plain English. Write what the
advocate can now do, not which file changed. Keep the old sections as they are.

## 5. Sample matters

`samples/matters` holds four invented matters: `clean.json`, `full.json`,
`missing-annexure.json` and `unknown-template.json`. They use three made-up
names and no real case data. `full.json` is a whole service-dismissal writ with
a stay application, two petitioners, three respondents, twelve dated facts,
eight grounds with cross references, four annexures, a verification that states
every basis and one confirmed made-up citation. Together the samples cover the
ordinary path, the largest file, a missing annexure and a template the app does
not know. When a release changes the export code or the template data, the
samples show the change before the advocate sees it. `required-samples.txt` names
all four, so a release that loses one of them fails instead of passing on what is
left.

The stored XML lives in `samples/matters/expected`, one folder per sample, one
folder per document kind and one file per part, for example
`samples/matters/expected/full/petition/word/document.xml` and
`samples/matters/expected/full/petition/word/styles.xml`. Each file is
pretty-printed, one element per line, so a difference shows as one changed line
in a pull request. Beside them stands `sha256.txt`, one line per part with the
digest of the bytes that part holds, written in the same form as `sha256sum`
prints it: the digest, two spaces, the part name. The update step in section 6
writes all of these files. Read them before you commit them.

## 6. When the advocate sends corrections

A correction that changes the court format goes through the samples first. In
order:

1. Change the template data. Edit the value in
   `packages/core/src/templateData/court-default.v1.json` — a margin, a heading,
   a font, the wording of a part. A court-format value never lives in code.
2. Run `npm run release-check` from the top folder.
3. Read what it prints: the sample, the part, the element and the attribute that
   moved, then the first differing lines. Ask of every line whether it is the
   change the advocate asked for, and nothing else.
4. If every line is meant, store the new copy with
   `npm run release-check -- --update`, read the changed files under
   `samples/matters/expected` once more, and commit them together with the
   template change.
5. If a line is not meant, change the template data again and repeat from step 2.
6. Release as usual: version, changelog, one Word open, deploy, sections 3, 4, 7
   and 8.

A correction that does not touch the format, such as a party name or a fact,
needs no update step. The check compares the samples, never the advocate's
drafts.

## 7. One Word open by the owner

Before deploying, export one sample matter, open the file in Microsoft Word
once on the owner's own machine and read the first page. This catches a file
that opens with a repair prompt or loses a margin, which no automated check
sees. Approval means: the page opens without a prompt, the text sits where the
template says, and the page count matches the draft.

## 8. Deploy

The build is hosted on Cloudflare Pages. Merge the release commit to the main
branch, wait for the Pages build to finish and open the production address.
Cloudflare keeps the earlier production deployments in the same project, which
is what the rollback step below uses.

## 9. Rollback

A bad release is undone by pointing the project back at the previous Pages
deployment, not by editing code in a hurry. In the Pages project, open
Deployments, find the previous production deployment, choose "Rollback to this
deployment" and confirm. A rollback never deletes or rewrites a file in the
advocate's Drive: it only changes which copy of the app answers the address.
After a rollback, note the version in the changelog so the next release does not
repeat the fault.

## 10. Drafts and Drive files

A release never touches the advocate's drafts. Drafts live in the app's local
storage and in the advocate's own Google Drive, and a release changes neither
one. Deploying a new version, or rolling back to an older one, leaves every
draft in place, including a draft that was open while the release went out. The
app keeps the draft on the device and offers it again after the reload. No
release step clears a draft, and no release step changes a Drive file.

## 11. After the release

Record the version, the date and the result of the sample check in the
changelog. If the release needed a rollback, say so in the same entry and open
an issue for the cause.

## 12. Answer parsers

The answer parsers on the page ignore unknown keys, so the relay can add a field
first and an admin page left open across a release keeps reading its answers.

## Releases

- Next version, unreleased. New documents, Hindi typing and dates change as set out below. The app still marks these document types "Not yet confirmed".

  New documents
  - An application for a temporary injunction in a suit can be drafted. The advocate types the court and the suit number. The provision is prefilled as Order XXXIX Rules 1 and 2 read with Section 151 of the Code of Civil Procedure, 1908. The advocate can edit it. Section 151 is optional. The three conditions (prima facie case, balance of convenience and irreparable injury), the prayer and the affidavit in support each need text before the application can be downloaded. When an ex parte order is sought, the urgency and ex parte relief section needs text too.

  Drafting and printing
  - A counter affidavit whose typed verification names paragraph numbers that no longer match shows a warning before download. The app does not change the typed text.
  - The two legal notices have a new box, "The sender's label". It starts with Sender. The advocate can type another word, such as Landlord or Payee, and the word is sent with the draft. The layout of the notice does not change.
  - The counter affidavit prints its DEPONENT signature line after its sworn verification.
  - A placeholder with spaces inside its brackets is filled or reported like any other.
  - The stay application asks for Filed under but its box can stay empty. An empty box prints no line and does not hold the download back.
  - A document type's answer with a pre-filled text, such as the injunction application's provision, is sent with the draft until the advocate edits or clears it.
  - Before a section is sent, "What will be sent" marks single words in document answers and confirmed facts that may be names. Each word has a Hide button. The list is a help only and can miss a name, so the advocate must still read the text before sending. At most 20 words are listed, with a line for the number not shown.
  - On the Check and download stage, a blocked Filed under row or Required answers row has a repair button that opens Brief, the Questions about the case step, and puts the cursor in the empty box.
  - Download waits for a margin save that is still running before it makes the file, and uses the margins that were saved.
  - If a margin save fails, the fields keep the number typed and the screen says so, while the file prints with the last saved margins.
  - A saved margin outside 0.25 to 3 inches is named beside the margin fields, and that side uses the court default.
  - After an application paper is removed in the PDF panel, the keyboard focus moves to the next Remove button, or the previous one, or the Add an application paper list.
  - A change to the reason the Make the PDF button is off is read once by a screen reader.

  Hindi
  - Hindi can be typed with Shusha keys. Typed keys turn into Devanagari letters when a word is finished.
  - Comma: directly after a Shusha letter that takes a nukta (k, K, ga, ja, D, Z, f), a comma adds the nukta; anywhere else it types a plain comma; a second comma straight after that nukta removes the nukta and leaves the plain letter with a comma.
  - Full stop: after a letter it types a danda; after a digit, a space or at the start of a field it stays a plain full stop; a second full stop straight after a freshly typed danda replaces it with a plain full stop.
  - Shusha typing fixes keep numbers and dates as typed, leave existing Devanagari alone and keep a leading full stop plain. They also let Backspace or the convert button take back a conversion straight after it.
  - Shusha typing works in the middle of existing text. Only the typed word changes and the text before and after it stays as it is. A matra typed beside a matra or nasal sign already in the text is kept.
  - Dates in Hindi drafts print in Hindi. Date facts the app writes and dates it writes in words use Hindi month names and the numerals the draft asks for. A date the app writes with dots or with slashes uses Devanagari numerals when the draft asks for Devanagari numbers. English drafts do not change. A date already saved as an English fact stays as saved.
  - A Hindi draft prints its section headings, VERIFICATION and DEPONENT and the party labels that match an exact Hindi word in Hindi. A pair of side labels stays wholly English if either side has no exact Hindi word. Other headings, document titles and party labels stay English until a certified translator confirms them.

  Privacy
  - In the answers to a document type's questions, the unregistered names the app finds, email addresses and phone numbers are hidden before drafting. A phone number is hidden even when it is written with dots between the digits or with no spaces.
  - The same hiding now covers every text a request sends: all interview answers, the answers typed in the Questions tab, the relief sought, the chronology, the annexure labels and descriptions, the impugned order, the party descriptions and the drafted sections. The text of cited judgments stays readable, except for names in the parties list and names or numbers hidden elsewhere in the same request.
  - In Hindi text, dates and ordinary legal words such as अस्थायी निषेधाज्ञा are no longer hidden as if they were names.
  - The words typed for a redraft are read for names too: a full name asks for a look before the send, and a single name is marked with a Hide button.
  - A date typed in a date box counts as a confirmed fact even when the same date is still waiting to be confirmed in the facts list.
  - Finding facts and checking a citation hide unregistered names and phone or identity numbers too, and the "This is what will be sent" sheet shows exactly that text.
  - Schools, hospitals, states and terms of court papers such as Show Cause Notice stay in clear.
  - Dates, amounts, case numbers, legal phrases and legal numbers stay in clear in those answers. A PAN is hidden only when it is written without spaces.
  - The suit number of an injunction application is hidden like a case number before the draft goes out.

  Fixes
  - A backup that holds an old draft with no paper size is restored with a note instead of being refused. The draft keeps the paper size it already has on this device, and A4 is used only when neither the backup nor the device has a size.
  - An answer or section that holds only blank or invisible characters counts as empty.

  Known limits
  - Name marks in the send preview can miss a name. Read the text before sending it.
  - Some words in Hindi drafts stay English until the translator confirms them.
  - The heading of a district court paper waits for the lawyer. The advocate types the court line in the Court box.

- 0.1.0, 21 December 2026. The advocate's answers of December 2026 are built in. New documents, drafting, citations, filing and Hindi all change as set out below.

  New documents
  - Counter affidavits can be drafted, with their own Hindi labels.
  - Interim relief applications can be drafted. The app asks for the pending case, the relief sought and the urgency.
  - Substitution abatement is handled. The app asks the abatement question and drafts the answer.
  - Appeals ask for the appeal particulars and whether the appeal is late. Condonation of delay is offered only for a late appeal. Only the impugned order or decree is attached. The advocate ticks it before the document can be exported.
  - Applications, appeals and notices ask for a required "Filed under" line and print it.
  - Every affidavit carries its own full verification clause.
  - New writ petitions can use the Delhi High Court format, chosen when the draft starts.

  Drafting and printing
  - Margins can be set for each document, in inches. Values from 0.25 to 3 inches are accepted, with a decimal comma too. Values outside that range are refused.
  - The title of the stay application can be edited. Placeholders the court format does not use are not offered. An unfilled placeholder prints as underscores.
  - New documents for the Lucknow Bench default to Legal-size paper. Existing drafts keep the size they already have. Delhi drafts stay on A4.
  - A warning is shown where a translation is needed, naming a certified translator in English and Hindi.
  - The privacy note is optional and no longer holds up any work.
  - The judgment summary opens with the ratio for the advocate's point. The advocate can give the case focus.
  - The selected title is printed as the application heading and in its index entry.
  - The advocate's own registry-defect list can be edited in Settings. It is kept in backups.
  - The order of law reports can be chosen in Settings.

  Citations
  - Citations are recognised from SCC, SCC OnLine, LiveLaw, AIR, ADJ, ACJ, RD, ARC and neutral citations, including parallel citations.
  - A judgment that is not on Indian Kanoon can be entered by hand. A citation the advocate has confirmed is marked "Confirmed by advocate". One confirmation covers each parallel citation.
  - Citation checks saved earlier stay valid.

  Downloads and e-filing
  - Each application is exported as one PDF, with a reminder to sign it digitally.
  - Annexures not assigned to an application go into the main PDF.
  - Where filing is split, each application option gets its own PDF. The size limit is checked for each one. An over-limit file is named.
  - Annexures and PDF parts can be marked with the court they are filed with.
  - E-filing checklist points are added.

  Hindi
  - Document-type questions, appeal particulars and the counter affidavit appear in Hindi on the real screens.
  - Wording is corrected for the counter affidavit and for setting aside. The advocate's own defect checks read in natural Hindi word order.
  - Calendar alarm text follows the language of the screen.

  Fixes
  - A margin set saved for an older draft applies to both the petition and the stay application.
  - Try again uses the current focus text. An edited or removed focus is never resent.
  - A damaged saved court choice no longer blocks a draft.
  - A backup with a damaged optional setting restores everything else, instead of being refused.
  - Spaces typed in the court-fee box are kept.
  - The late-appeal question skips blank answers.
  - A single-document filing no longer makes an annexure-only packet.

- 0.0.0, unreleased. The project scaffold, the sign-in shell and the drafting
  workspace under construction. No release has been made yet.
