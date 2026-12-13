# Word file check: the finished .docx as Word itself lays it out

A release check for the Word file the app writes. The app builds a .docx in the browser and nobody has ever looked at
what Word does with it. These four small programs make a file for every kind of document and every page set, turn each
one into a PDF with Word, read the PDF back with the same pdfjs the app already has, and compare every line with what
it should be. They also draw the first pages as pictures, so a person or a model can look at them.

Nothing here is a new package and nothing here changes the app. The programs stand in `scripts/wordcheck/` and are run
by hand before a release.

## The four steps

Run them in this order. Every step reads the folder the one before it wrote, and nothing is written outside it.

```
node scripts/wordcheck/make-samples.mjs out/wordcheck
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\wordcheck\word-to-pdf.ps1 -InputFolder out\wordcheck
node scripts/wordcheck/check-pdf.mjs out/wordcheck
node scripts/wordcheck/pages-to-png.mjs out/wordcheck
```

1. **make-samples** writes one `.docx` for every type of document in the registry (16 of them), for each of three page
   sets (standard A4, legal paper, and a compact A4 with its own margins, font, spacing and alignment), in English and
   in Hindi: 96 files, all with made-up facts. It does it through the app's own steps - `buildCaseDocument`,
   `buildDocxParts`, `writeDocx` - so the file is the file the app would hand the advocate. Beside them it writes
   `expect.json`: for each file its paper and margins in points, its font, size, line spacing, alignment and first line
   indent, and the text of every paragraph of the first three pages, with the alignment that paragraph asks for.
   TypeScript is run through esbuild, which Vite already installs (`run-ts.mjs`), so no package is added.

2. **word-to-pdf.ps1** (Windows PowerShell 5.1, plain ASCII) opens every file read only, in ONE hidden Word of its
   own, and writes a PDF beside each in `out/wordcheck/pdfs/`. One Word for the whole folder is what keeps a hidden
   copy from being left behind: a Word per file stayed running when `Quit` was called without the argument Word's own
   signature asks for. The script turns alerts and macros off, closes every document without saving, passing the
   argument of `Close` and of `Quit` by reference (`[ref]`), and quits only the Word it started: that process is the
   one with an id that was not there before the script began, no window, and a start time after the script began, and
   at the end the script stops that id only, and only if it is still running. It never attaches to a Word the person
   has open and never changes an option. Every file has a time limit: a separate small PowerShell process kills that
   same process alone if the limit passes.

3. **check-pdf** reads each PDF with the pdfjs the app already has, groups the text into lines, and compares them with
   `expect.json`: each line inside the margins (2 points of tolerance), a centred line centred between the margins
   (3 points), a left or justified line starting at the margin or at the margin plus the indent, a right aligned line
   ending at the margin, table columns inside the margins, the page size, the fonts, no empty page in the middle, and no
   heading left alone at the foot of a page. A table is compared CELL BY CELL: the page prints a whole row on one line,
   so a row is read as the cells it holds (`disableCombineTextItems` keeps Word's own runs apart), each cell of
   `expect.json` is looked for in the order the table gives them, a cell that wraps goes on with the line under it, the
   index's page column — a page number Word printed from a field, which `expect.json` never names — is read as Word's
   own answer and not as a fault, and the pieces of a row no cell names are what is left over. A Devanagari file asks
   for Mangal; a Windows without it gives Word Nirmala UI, and that is written as a note, not as a failure, because the
   words are still set and still readable. It prints one line for each file, PASS or FAIL with the page, the text of
   the fault and the distance in millimetres, writes `report.json`, and exits 1 if anything fails.

4. **pages-to-png** draws the first three pages of each PDF as a PNG at 100 dpi, in `out/wordcheck/png/`, with one
   contact sheet for each document. The drawing is done by the Chromium Playwright installed, with the app's own pdfjs;
   the file is never played as a document and nothing in it runs.

## How the pages are known before Word runs

Word decides where a line ends, so a check cannot pretend to know the line breaks. What the sample does fix is which
paragraph belongs to which page: `withPageBreaks` writes a page-break block into the document model before a block that
would arrive on a page more than 45 per cent full, and cuts a short file smaller until it stands on at least three
pages. No page is ever planned to end on a heading, because a heading carries keep-with-next and Word would move it.
Every page is therefore less than half full, and only the first three pages are compared, so what Word does with the
rest cannot change the answer.

## The proof that the check can fail

`check.proof.test.ts` draws two PDFs in the test, with no Word and no browser. One stands where it should; the other
has its centred line 6 mm too far right. The first passes; the second fails, and the report says 6.0 mm:

```
npx vitest run scripts/wordcheck/check.proof.test.ts --maxWorkers=1
```

The same test file proves the other rules with a fault of their own: a left line 5 mm right of the margin, a heading at
the foot of a page, a line of the file missing from the page, a page of the wrong size, a font the file does not carry,
an empty page in the middle, and a file that is not a PDF at all.

## Tests

```
npx vitest run scripts/wordcheck --maxWorkers=1
```

The tests cover the samples themselves (96 files, the paper and margins the file really carries, the Hindi font, the
same bytes twice), the whole check step as it is run by hand (report.json and the exit code), the line grouping, and
the pictures.

## What it does not do

- It does not test the app, the relay or a browser screen. It tests the Word file.
- It reads three pages. A file whose fault stands on page nine is not found by `check-pdf`; the pictures show the same
  three pages.
- It says nothing about what is right for a court. The margins and the font in `expect.json` come from the template the
  app ships, not from a court rule.
- Word itself is not tested by the agent that wrote this: `word-to-pdf.ps1` only runs on Windows with Word installed.
- The first time it runs on a Windows machine, a Hindi file needs the Mangal font (it ships with Windows). If it is
  missing, Word substitutes a font and `check-pdf` says so, which is the finding, not a fault of the check.

## When Word may run

Word writes about 80 MB of diagnostic logs on drive C: for every start.

- Every change is checked without Word: the unit tests and `release-check` read the XML of the .docx.
- Real Word runs once for each release, on the whole folder, in one hidden Word. Helpers and test agents never start it.
- The script does not start while Word is open. When its own Word has ended it deletes only the log files made during
  that run; if another Word was seen, it deletes none and says so.
