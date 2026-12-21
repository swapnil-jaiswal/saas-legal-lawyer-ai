# Arzi version 1: build plan

This plan is the single source for the build. Every piece of work must trace to a numbered item here. Change the plan first, then the code.

## 1. What version 1 does

A signed-in advocate enters the facts of a matter and receives a formatted writ petition under Article 226, with its stay application, as a Word file for the Allahabad High Court (Lucknow Bench).

| # | Feature | Notes |
| --- | --- | --- |
| F1 | Google sign-in with an approved email list | The relay checks the list. Each account has its own monthly allowance |
| F2 | Matter entry | Default: paste the impugned order and bare facts, then answer a short interview. A full form stays available. The interview covers territorial jurisdiction, maintainability and alternative remedy, delay, earlier proceedings, necessary parties, urgency and the deponent's authority. One chronology and one party register feed every section, and contradictions between sections are flagged |
| F3 | Drafting in sections | Cause title, synopsis and list of dates, facts, grounds, prayer, affidavit, verification. Each section can be revised |
| F4 | Stay application | Drafted from the same matter data |
| F5 | Questions instead of guesses | A missing fact becomes a question to the advocate. The model never invents a sworn statement, procedural history or the contents of an annexure |
| F6 | Masking of client names | Names are replaced in the browser before any text leaves it for the relay and restored in the browser. The advocate can preview exactly what will be sent. Masking covers relay and model traffic only: drafts in the advocate's own Google Drive and backup files hold real names |
| F7 | Authorities list and citation check | See section 4 |
| F8 | Paragraph numbering by the app | Numbers and cross-references are computed in code and by Word numbering, never by the model |
| F9 | Word download | Lucknow Bench template. Paper size (A4 or legal) chosen when the document is created. Standard parts: index, memo of parties, declaration on earlier proceedings, alternative remedy paragraph, advocate's block |
| F10 | Text import | Reads the text of typed Word and PDF files. Scanned pages are listed as annexures and not read |
| F11 | Annexure check | Before download, a checklist of annexures referred to, attached or missing, with a query for each |
| F12 | My drafts list | Status, due date, urgent flag, next date and a short order note. A "due" list shows when the app opens |
| F13 | Usage meter | Used and remaining, for drafts and for summaries and reviews |
| F14 | Phone and laptop | Responsive layout. Drafts sync through a hidden app folder in the advocate's own Google Drive (`drive.appdata` scope) |
| F15 | Backup file | Encrypted export and import, with the key derived from a password the advocate chooses. The app asks the browser for persistent storage |
| F16 | Safe releases | Versioned releases, a rollback path and a fixed set of sample matters tested before each release. An update never discards a draft in progress |

Not in version 1: the Delhi High Court format, in-place editing of Word files, reading scanned pages and notifications outside the app.

## 2. Architecture

```
Browser (static site, installable)            Relay (Cloudflare Worker)
  React + TypeScript + Vite                     verifies the Google ID token
  drafts in IndexedDB                           checks the allow-list (KV: approved emails and drafting prompts)
                                                keeps usage counters, counted matter ids and the spend ledger in one Durable Object
  sync to the user's own Google Drive           forwards to the Claude API and the Indian Kanoon API
  Word export in the browser                    holds both API keys as secrets
                                                stores no document and logs no request body
```

- Hosting: Cloudflare Pages for the site, Cloudflare Workers for the relay. Free plans. The spend ledger uses a SQLite-backed Durable Object, the kind the free plan allows.
- The relay is the only holder of API keys. Nothing secret is ever in the site's code.
- The drafting prompts are loaded by the relay from its private storage (Workers KV). They are not in this repository and are never sent to the browser.
- The relay enforces a hard monthly spend ceiling in addition to the provider-side workspace limit.
- Model calls follow the current Anthropic API documentation. Read it before writing the relay. Default model for drafting: `claude-opus-5-5`. Lighter tasks: `claude-sonnet-5-5`.

## 3. Repository layout

```
apps/web        the site
apps/relay      the Worker
packages/core   shared pure logic: types, masking, numbering, citation patterns, quotas
templates/      court templates and their fixtures
samples/        small invented fixtures used by tests (never real case data or full drafts)
scripts/        privacy check and other tooling
docs/           this plan, the worker rules, setup guides, the unreviewed log
```

## 4. Citation rules (F7)

1. The model may cite only authorities on the matter's authorities list.
2. The advocate adds an authority by searching Indian Kanoon inside the app or by pasting an Indian Kanoon link. Existence is checked with the cheapest lookup first. Fetched judgments are kept for the current session only, until rule 10 is settled.
3. Only fetched text enters a prompt. The app never asks the model to recall case law.
4. For each citation the app shows the draft's proposition beside the matching passage and reports four checks separately:
   - Identity of the judgment: Found, Found but details differ, Not found or Lookup failed. A service error is never shown as Not found.
   - Exact quotation: Matches, Does not match, Not applicable (no quotation) or Not checked (source text unavailable).
   - Support for the point: Supports, Does not support or Not checked (no passage available).
   - Later judicial treatment: always shown as "Not checked by the app".
5. Quotations are compared word for word with the fetched text.
6. After drafting, code scans the draft for citation patterns and blocks any citation that is not on the list.
7. Download stays blocked until the advocate confirms each proposition against a passage fetched from the identified judgment. If the source or passage is unavailable, the advocate retries, replaces or removes the citation. Each confirmation is recorded with a time in the export. A confirmation lapses when the paragraph containing the citation, the proposition or the matched passage changes. The confirmation stores the judgment's identifier and hashes of the paragraph, the proposition and the passage, not the passage text. The paragraph is hashed without its own number. In both the paragraph and the proposition, cross-references are hashed by the paragraph they point to, not by its displayed number. Renumbering alone does not lapse a confirmation, but changing what a cross-reference points to does.
8. The Indian Kanoon attribution required by its API terms is shown wherever its results appear.
9. Indian Kanoon spend has its own monthly cap per account.
10. Open before stage 3: confirm that Indian Kanoon's terms allow fetched judgments to be cached in the browser. Until then, cache nothing beyond the current session.

## 5. Limits

| Limit | Value |
| --- | --- |
| Summaries and reviews each month | 15 per account, one allowance shared by summaries and reviews |
| Pages per document | 150 |
| Follow-up questions per document | 15, with a warning before the last three |
| Drafts each month, per account | 10 (configurable) |
| Total model spend each month | 20 US dollars, hard stop |
| Indian Kanoon spend each month, per account | Configurable hard stop, value set before stage 3 |

All limits are configuration in the relay, not constants in the site. One SQLite-backed Durable Object checks and updates the usage counters and the spend ledger, so that requests are handled one at a time. The model spend ceiling is one total for all accounts. The Indian Kanoon spend cap is separate for each account. Before each model call or billable Indian Kanoon request, the relay reserves an upper bound on its cost against the ceiling or cap that applies. For a model call, the bound covers the size of the input, the enforced output limit and every billable feature in use. For an Indian Kanoon request, it is the listed price of that request. The relay refuses the request if it cannot work out the bound, if the reservation would pass the ceiling or cap, or if the ledger cannot be reached. It reconciles the actual cost afterwards against the same month. A reservation that is never reconciled stays counted. Counters reset by calendar month in UTC. A draft is counted once per matter in each calendar month, on the first drafting call for that matter in that month.

## 6. Court format: Allahabad High Court, Lucknow Bench

- English text: Times New Roman, size 14, double line spacing.
- Bold only for annexure markings and the index. Italics only for extracts and for references to courts or statutory provisions. The prayer is never italic.
- Paper: A4 or legal size, chosen per document.
- Margins and the index layout are not yet confirmed. Keep them as template settings and do not hard-code them.

## 7. Stages

| Stage | Contents | Depends on |
| --- | --- | --- |
| 0 | Scaffold: workspaces, lint, unit tests, build, privacy check and CI. The contract stubs for every shared module follow in their own pull request | Nothing |
| 1 | Relay (sign-in check, allow-list, quotas, spend ceiling) and site shell (sign-in, responsive layout, drafts list, usage meter, backup file, Drive sync) | 0 |
| 2 | Matter entry, masking, drafting in sections, questions, numbering, stay application | 1 |
| 3 | Authorities list and citation check | 1 |
| 4 | Word export, standard parts, annexure check, text import | 2, 3 |
| 5 | Safe releases, sample matter test set, final review round | 2, 3, 4 |

Stages 2 and 3 can run as parallel streams.

## 8. Method

- Tests first. The planner writes each shared module as a stub with exact signatures that throws "not built yet", plus failing tests, so every piece can start at once.
- One owner per file. Pieces are small: about 12 minutes of agent time, with a save point at minute 10.
- The main session runs its own checks on every patch and never trusts a worker's report.
- Every pull request gets three independent reviews before merge.

## 9. Pilot success

The pilot is judged on completed matters: time to an advocate-approved draft, material corrections, unsupported statements, citation errors and formatting defects. The bar for expanding is a clear time saving after the advocate's review, with no fabricated authority and no invented fact.

## 10. Advocate's answers, December 2026

These changes were agreed after the reviewing advocate's answers of December 2026.

1. Every affidavit carries a verification clause.
2. Every application, appeal and notice carries a required "Filed under" provision.
3. An appeal states that the court fee is required, attaches only the impugned order and asks for condonation of delay only when the appeal is late.
4. Margins are set for each document.
5. The title of the stay application is editable.
6. A certified-translator warning is shown where a translation is needed.
7. The privacy note is optional.
8. The judgment summary opens with the ratio for the advocate's point.
9. Citations may come from SCC, SCC OnLine, LiveLaw, AIR, ADJ, ACJ, RD, ARC and neutral citations with advocate-confirmed citations for judgments not on Indian Kanoon.
10. Each application is exported as one PDF with a digital-signature reminder.
11. The app drafts a counter affidavit.
12. The app drafts an interim relief application.
13. The app handles abatement with substitution.
14. The app keeps the advocate's own registry-defect list.
15. Legal size is the default paper size for the Lucknow Bench.
16. Shusha-key Hindi typing is supported.
17. A setting lets the advocate choose the order of law reports.

## 11. Open points that do not block stages 0 to 3

- What is unclear to the pilot advocate in the entry form.
- Whether e-filing needs a searchable, bookmarked PDF.
