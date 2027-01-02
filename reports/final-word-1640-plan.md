# Final Word check 1.64.0: plan (L2)

Built new on 1.62.0's head. Target Sunday 3 Jan 2027, 10 AM IST. Everything runs in the browser and nothing is sent.
Word is never started.

## 1. Reading: one reader for both files

1. The zip directory and `[Content_Types].xml` list every part. Each part is one of four kinds:
   - **text:** document, header*, footer*, footnotes, endnotes, comments, and the text boxes, shapes, SmartArt and
     charts inside them;
   - **not text of the paper:** a fixed list named on the screen: styles, settings, fontTable, theme, webSettings,
     numbering definitions, relationships, content types, docProps, customXml item properties and pictures;
   - **unknown with text:** "could not be checked: <part>";
   - **unreadable:** "could not be checked: <part> (damaged)".
2. Each text part is walked element by element into pieces in order:
   - text (w:t, m:t, a:t);
   - tab, line break, page break, column break;
   - symbol (w:sym gives its character), no-break hyphen, soft hyphen;
   - field;
   - paragraph end, cell end, row end;
   - the start and end of a note, comment or text box.

   Containers are read through and leave no trace: runs, smartTag, hyperlink, sdt, customXml, ins, moveTo,
   bookmarks, proofErr, rsid attributes, lastRenderedPageBreak and xml:space.
3. **Count (proof 1).** For every part, the characters of every leaf text element are counted (w:t, w:delText,
   w:instrText, w:delInstrText, m:t, a:t and the rest of the list). The check is:
   read + field instructions + second copy of alternate content = total.
   - Any leaf element with text that is not on the list gives "could not be checked: <part>, <element>".
   - **Second counter.** A separate, very simple counter checks each part's sum a second time: it strips the tags
     from the raw XML with a regex and decodes the entities. This way the reader does not check itself.
4. Our own file is made fresh by the app in memory (runExport) and read by the SAME reader. Nothing is stripped or
   made equal on either side.

## 2. Comparing

- **Tokens:** words, runs of spaces, single punctuation marks and the pieces of 1.2. Joined back in order, the
  tokens give the text exactly.
- **Diff:** a general Myers diff in two steps: first paragraphs (by hash), then tokens inside each changed block.
- **Order of parts:** body, then headers, footers, footnotes, endnotes and comments.
- **Matching headers and footers:** by what the section refers to (section number; default, first or even), never by
  file name, because Word renames the files when it saves.
  - Parts that Word adds without text (footnotes.xml and endnotes.xml holding only separators) make no difference.
  - A header that no section uses is listed as read, "not used in the document".
  - A part on one side only is shown whole, as added or removed.
- **Small differences:** a difference is "small" when both sides are spaces only, or quote marks that differ only in
  form (' ’ ‘ " “ ”). Small is only a mark: the difference stays in its place in the same list and is never grouped
  apart.
- **Moved paragraphs** show as removed plus added, and the screen says so.
- **Proof 2,** in every test and for all generated files: `rebuild(result)` gives back both full texts, identical
  character for character to what the reader gave.
- **Speed:** a Web Worker, plus 20 ms slices, with a progress line and Stop. I will measure a 60-page pair and a
  60-page pair against another paper. Above the limit found by measuring, the screen says "too long to compare
  here" and claims nothing.
- **Internal errors:** any internal error gives "could not be checked", never an empty result.

## 3. Input table (decided)

| # | Input | Result |
|---|---|---|
| 1 | Opened and saved by Word without change (runs split, rsid, proofErr, smartTag, hyperlink, sdt, bookmarks, lastRenderedPageBreak, xml:space, renamed header files, separator-only notes) | 0 differences, "No differences", all parts read. Tested on a simulation of Word's save until L1 has a file that Word really saved; the report says so |
| 2 | Calculated fields: PAGE, NUMPAGES, SECTIONPAGES, PAGEREF, DATE, TIME, SAVEDATE, PRINTDATE, CREATEDATE, EDITTIME, NUMWORDS, NUMCHARS | Shown as {page number}, {number of pages}, {page of: …}, {date} and so on, on both sides; the saved value is counted as read. A changed field kind is an item |
| 3 | Other fields (HYPERLINK, REF, MERGEFIELD) | The shown result is compared as text. The instruction is counted, and a changed instruction of a text field (a link's address) is an item |
| 4 | Automatic numbering (w:numPr) | Numbers Word writes without text are not compared, and the screen says so with the count. A paragraph whose numbering was switched on or off is an item: "automatic number added/removed" |
| 5 | Alternate content (mc:Choice + mc:Fallback) | Both copies are read and counted, and the text is shown once when the two are equal (proved in a test). If they differ: "could not be checked: text stored twice with different words", and both are shown |
| 6 | Tracked insertion (w:ins, moveTo) | Part of the new text, marked "inserted in Word (tracked)" |
| 7 | Tracked deletion (w:del, delText, moveFrom), and text both inserted and deleted | Always an item, marked "marked as deleted in Word". It stays out of the compared text but is in the rebuilt text, so the proof covers it |
| 8 | Comments | Always items, with the words each is anchored to. Compared as their own part |
| 9 | Hidden text (w:vanish) | Compared, marked "hidden in Word" |
| 10 | Text boxes and shapes | Read in place at their anchor, between text-box marks |
| 11 | Draft changed in the app since the download | A download record (browser only, no text: revision, time, digest; deleted with the draft's other local data at sign-out; never in the synced matter; an existing download time is reused). Says "changed after the download of {time}", or "not downloaded in this browser", or nothing when equal |
| 12 | An older draft | As row 11; many differences, no guessing |
| 13 | Password / .doc | The present refusals, kept |
| 14 | PDF | "The check needs the .docx file, not a PDF." |
| 15 | Damaged zip or XML | "The file is damaged and could not be read." No result |
| 16 | Empty (no text in any text part) | "The file has no text." Never "No differences" |
| 17 | Huge file | The import size limit stays; above the compare limit, "too long to compare here" |
| 18 | Hindi | Compared as written; Devanagari digits are never changed |
| 19 | Shusha / Kruti Dev (from w:rFonts) | Compared letter by letter as typed; the screen names the font and says so |
| 20 | Math, symbols, unseen characters | Compared; shown as [tab], [line break], [no-break space] and so on where they differ |
| 21 | Formatting and pictures | Never checked; the screen always says so |
| 22 | Internal error | "Could not be checked", never an empty result |

Rows added by L1:

| # | Input | Result |
|---|---|---|
| 23 | Saved unchanged in Word, but the texts still differ by a character | Shown as a difference, never smoothed away. Only the calculated fields of row 2 are an exception |
| 24 | The same letter stored in two forms (NFC/NFD, e.g. क़ as one or two characters) | Equal in the comparison. The rebuilt texts keep each file's own characters. Canonical equivalence only (NFC), never NFKC. A zero-width joiner stays a shown difference |
| 25 | A file that isn't this draft's paper | Said first: "This file doesn't look like this draft's paper: only {n}% of the words match.", with a button "Show the differences anyway". Fixed threshold, tested with another paper of the same case, an old version of the same draft and a heavily edited one (the last two must not trigger it) |

Real Word files (the original, saved unchanged, and edited) come from L1 on l1/word-fixtures. Row 1 moves from the
simulation to them as soon as they arrive.

"No differences" appears only when both texts are identical, every part could be read, and no tracked change,
comment or "could not be checked" item exists.

## 4. Tests

- **Row tests:** each row of the table has its own test.
- **Old cases:** the 60 fault cases and 112 clean cases of `finalWordDiff.cases.ts` (l2/final-word-1620-wip), plus
  the input pairs of the present finalWord tests.
- **Generated edits:** 300 edits over the body, tables, headers, footers, footnotes, endnotes, comments, text boxes,
  tracked changes, fields, alternate content, hidden text, numbering, Hindi and Shusha. Zero may be missed, and both
  proofs run on every file.
- **Earlier HIGH inputs:** every one from the reviews of final-word-lite, -diff, -1600, -1600b and -1620 ("Page 2",
  "1.5 lakh"/"2.5 lakh", "2030.01.10"/"2031.01.10", a double copied paragraph, quotes in an added line and the
  rest).
- **Browser specs:** the e2e specs run in English and Hindi at 390 px and 1280 px, with the keyboard.

## 5. Files

**Reused:**
- zip reading (readZipEntry + inflateRaw);
- decodePart, the encoding and entity checks and the namespace families from importText.ts;
- readPickedFile, the password/.doc logic and readDraftAsFile from finalWordReaders.ts;
- finalWordSetting.ts and the DraftTools entry.

**New in core** (packages/core/src/wordFull/, pure, each with its own tests):
- types.ts (the contract);
- parts.ts, reader.ts, rawCount.ts (the second counter);
- tokens.ts, diff.ts, proof.ts;
- cases and the generator.

**New or rewritten in web:**
- fullCheck.worker.ts;
- FinalWordPanel.tsx, finalWord.css, i18n-areas/final_word.ts;
- the download record;
- e2e/finalWordCheck.spec.ts and widthFinalWord.spec.ts.

**Goes, in a commit of its own, last:**
- finalWord.ts, finalWordTypes.ts and the 34 finalWord.*.test.ts (their pairs move into the new case set);
- extractFinalWordText and its page-field marks, and readFinalWordText, if nothing else uses them;
- the old panel words and their noResult entries.

## 6. Screen words (en | hi)

| Key | English | Hindi |
|---|---|---|
| title | Check my final Word file | मेरी अंतिम Word फ़ाइल जाँचें |
| pick | Choose the .docx you edited in Word | Word में बदली गई .docx फ़ाइल चुनें |
| compared | Compared with this draft as the app would write it now | इस ड्राफ़्ट से मिलाया गया, जैसा ऐप इसे अभी लिखेगा |
| reading | Reading both files… | दोनों फ़ाइलें पढ़ी जा रही हैं… |
| stop | Stop | रोकें |
| count | {n} differences, {s} of them small (spaces or quote marks) | {n} अंतर, इनमें {s} छोटे (रिक्त स्थान या उद्धरण चिह्न) |
| none | No differences: both texts are identical and every part could be read. | कोई अंतर नहीं: दोनों पाठ एक जैसे हैं और हर भाग पढ़ा जा सका। |
| old / new | In the draft / In your file | ड्राफ़्ट में / आपकी फ़ाइल में |
| removed / added | removed / added | हटाया गया / जोड़ा गया |
| next / previous | Next difference / Previous difference | अगला अंतर / पिछला अंतर |
| places | Body, paragraph {p} / Header {h} / Footer {f} / Footnote {n} / Endnote {n} / Comment {n} / Text box {n} | मुख्य पाठ, अनुच्छेद {p} / शीर्षलेख {h} / पादलेख {f} / पाद-टिप्पणी {n} / अंत-टिप्पणी {n} / टिप्पणी {n} / टेक्स्ट बॉक्स {n} |
| tracked | inserted in Word (tracked) / marked as deleted in Word | Word में जोड़ा गया (ट्रैक) / Word में हटाया गया चिह्नित |
| hidden | hidden in Word | Word में छिपा हुआ |
| number | automatic number added / removed | स्वचालित संख्या जोड़ी गई / हटाई गई |
| fields | {page number} {number of pages} {date} {time} | {पृष्ठ संख्या} {कुल पृष्ठ} {तारीख} {समय} |
| marks | date / amount / citation / number (on top only; nothing hidden, sorted or grouped) | तारीख / राशि / उद्धरण / संख्या |
| small | small | छोटा |
| not checked | Not checked: changes of formatting and pictures. | जाँचा नहीं गया: फ़ॉर्मैटिंग और चित्रों के बदलाव। |
| moved | A paragraph that was moved shows as removed in one place and added in another. | जो अनुच्छेद खिसकाया गया, वह एक जगह हटाया और दूसरी जगह जोड़ा दिखेगा। |
| could not | Could not be checked: {where} | जाँचा नहीं जा सका: {where} |
| read | Read: {part} {n} characters | पढ़ा गया: {part} {n} अक्षर |
| unused | not used in the document | दस्तावेज़ में उपयोग नहीं हुआ |
| not text | Not text of the paper (not compared): styles, settings, properties and {n} more parts | पेपर का पाठ नहीं (मिलाया नहीं गया): शैलियाँ, सेटिंग्स, गुण और {n} अन्य भाग |
| numbering | The automatic numbers of {n} paragraphs are not compared. | {n} अनुच्छेदों की स्वचालित संख्याएँ नहीं मिलाई गईं। |
| old font | Text in the old Hindi font {font} is compared letter by letter as typed, not as Hindi. | पुराने हिंदी फ़ॉन्ट {font} का पाठ टाइप किए अक्षरों के रूप में मिलाया गया, हिंदी के रूप में नहीं। |
| changed | The draft changed in the app after the download of {time}; those changes show as differences too. | {time} के डाउनलोड के बाद ऐप में ड्राफ़्ट बदला गया; वे बदलाव भी अंतर के रूप में दिखेंगे। |
| no record | This draft was not downloaded in this browser, so the check cannot tell whether it changed since. | यह ड्राफ़्ट इस ब्राउज़र में डाउनलोड नहीं हुआ, इसलिए नहीं बताया जा सकता कि उसके बाद यह बदला या नहीं। |
| pdf | The check needs the .docx file, not a PDF. | जाँच के लिए .docx फ़ाइल चाहिए, PDF नहीं। |
| damaged | The file is damaged and could not be read. | फ़ाइल खराब है और पढ़ी नहीं जा सकी। |
| empty | The file has no text. | फ़ाइल में कोई पाठ नहीं है। |
| too long | Too long to compare here. | यहाँ मिलाने के लिए बहुत लंबी। |
| not this paper | This file doesn't look like this draft's paper: only {n}% of the words match. | यह फ़ाइल इस ड्राफ़्ट का पेपर नहीं लगती: केवल {n}% शब्द मिलते हैं। |
| show anyway | Show the differences anyway | फिर भी अंतर दिखाएँ |
| unseen | [space] [no-break space] [tab] [line break] | [रिक्त] [अटूट रिक्त] [टैब] [पंक्ति विराम] |

**Keys:** N is the next difference, P the previous one, and Esc closes. Focus moves to the difference, and its place
is read aloud.

## 7. Order of work

1. **By hand, on 5ca35759 and moved to the base later:** the contract (types.ts), the input table as failing tests,
   the generator and the Word-save simulation.
2. **DeepSeek piece 1:** reader, both counters, tokens, diff and proof.
3. **DeepSeek piece 2:** worker, screen and e2e.
4. **One DeepSeek review**, then the gate: types, lint, units, old drafts, specs in English and Hindi at 390 px and
   1280 px, and the 60-page timing.
5. **Last, in its own commit:** the old lite check goes.
