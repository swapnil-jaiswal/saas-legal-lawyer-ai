# Owner setup: what needs you and what does not

This page splits the setup into the work only the owner can do and the work that happens without you. The accounts themselves are listed on [the accounts checklist](01-accounts.md) and the relay is set up step by step on [Setting up the relay](../SETUP_RELAY.md). This page does not repeat either: it says which job is yours, why, and when it is needed.

Two rules hold for every job below.

- A key, token or password goes into Cloudflare's secret settings only. Never into this repository, an issue, a chat or an email.
- You deploy. The build session has no account on Cloudflare, Anthropic, Google Cloud or Indian Kanoon, so no step here can be done for you.

## What needs you

| # | Job | Where it is done | Why it can only be you |
| --- | --- | --- | --- |
| 1 | A Google Cloud project, its consent screen and an OAuth client of type "Web application" | Google Cloud console, under APIs and services, then Credentials | The project is in your name and the consent screen shows your app to the person signing in |
| 2 | The list of approved email addresses | Cloudflare KV, keys beginning `allow:` | It decides who may use the app at all |
| 3 | One Anthropic workspace for this app and one API key in it | Anthropic Console, then the Cloudflare secret | Billing and the workspace limit are yours |
| 4 | An Indian Kanoon API account, its token and its terms | Indian Kanoon API site, then the Cloudflare secret | You accept the terms the service sets |
| 5 | The Cloudflare account, the Worker and the Pages project | Cloudflare dashboard and your own terminal | You deploy |
| 6 | The real drafting prompts, in the private key-value store | Cloudflare KV, keys beginning `prompt:` | They must never reach this public repository |
| 7 | The monthly ceiling on model spend | `LIMITS_JSON` in `apps/relay/wrangler.toml` | It is money |
| 8 | The lawyer's answers on court format | One data file, described below | Only the pilot lawyer can confirm them |

Approved email addresses, the KV namespaces, the three secrets, the allowed origins and the first deploy are set out command by command on [Setting up the relay](../SETUP_RELAY.md). Five of the jobs need a word of explanation, and the last one has a section of its own.

### Google Cloud and the addresses you sign in from

Create the project, fill the consent screen and create one OAuth client of type "Web application". Its client id goes in two places:

- `GOOGLE_CLIENT_ID` in the production block of `apps/relay/wrangler.toml`. A client id is public, so it is already filled in there.
- `VITE_GOOGLE_CLIENT_ID` in `apps/web/.env.production`, read by `apps/web/src/app/config.ts` at build time. It is filled in as well and must be the same id.

The client must also list the addresses you sign in from, both the development address and the published one. The site refuses to start with a missing or unusable value rather than opening half wired, so a wrong client id shows up as a plain message on the first screen.

Start with the credentials page of the Google Cloud console: https://console.cloud.google.com/apis/credentials

### The site and the Worker on Cloudflare

The account is one; the two pieces are published separately. The Worker is the relay, and its pages are set out step by step on [Setting up the relay](../SETUP_RELAY.md). The site is a static build of `apps/web`: a Pages project pointed at this repository, built with the web workspace's own build script, `npm run build -w @arzi/web`, and published from `apps/web/dist`.

The site needs two values when it is built: the relay's address and the Google client id. Both are read at build time by `apps/web/src/app/config.ts`, and the site refuses to start with either missing or unusable rather than opening half wired.

The site's published address then goes into `ALLOWED_ORIGINS` in `apps/relay/wrangler.toml`, without a trailing slash, or the relay refuses its calls with a 403. The same section of the relay page covers the list.

### The prompts and how they stay out of the repository

The drafting prompts live in the `ARZI_PROMPTS` namespace, under keys that begin `prompt:`, one record per task. The relay reads the record for the task it is running and sends it as it is; there is no fallback text in the code. The record holds a version, the text, whether the task is drafting or light, the output ceiling and the description of the tool the model must answer through.

The prompts are written into that namespace by you, not committed. Tests use short placeholders, and the relay never sends a prompt to the browser. When a prompt changes, put the new record in and keep the old version's text somewhere private: there is no history in the repository to fall back on.

### The spend ceiling

`LIMITS_JSON` in `apps/relay/wrangler.toml` holds all seven limits, and `modelSpendCeilingMicroUsd` is the one for money: the monthly ceiling for all model spend together, counted in millionths of a US dollar, and a hard stop rather than a warning. The file ships with a value. Check that it is the ceiling you want before drafting is switched on, and keep the value's quotes and escaped quotes exactly as they are: a broken value stops every route except the health check, by design, so a limit is never silently wrong.

The other six fields and the second ceiling that applies to Indian Kanoon alone are described on [Setting up the relay](../SETUP_RELAY.md), section 7.

### Indian Kanoon: the token and the terms

Create the API account and confirm it is active, then put the token in the `INDIAN_KANOON_API_TOKEN` secret. The relay keeps Indian Kanoon switched off until its per-account ceiling is set above zero, so nothing is spent by accident.

The terms are the part to read before that ceiling moves. Read them where the service publishes them: https://api.indiankanoon.org/terms/

Two questions in the terms matter for this app, and both are recorded as decisions before stage 3 is switched on.

- Whether fetched judgment text may be kept beyond the session. The app keeps it for the session only until the terms are settled.
- Whether fetched text may be passed to a model. If the terms do not allow it, the citation check still works on your screen, but the model is never shown fetched text.

The terms also require the service's attribution wherever its results appear. The app shows it; nothing further is needed from you.

## The court format is not confirmed until the lawyer answers

Every court-format value is data: paper sizes, margins, font and size, line spacing, headings, emphasis, headers and footers, page numbers, the index and list-of-dates columns, annexure labels, numbering, section titles, cause-title lines and the wording of the standard parts. All of it sits in one file, `packages/core/src/templateData/court-default.v1.json`. No type, function or component holds one of those values, and no test treats one as a fixed truth: the tests bring their own made-up template.

Each value carries a provenance entry: where it came from, the source, the day it was checked and whether a person confirmed it. At present no entry is confirmed. The paper size, the font and the emphasis rules cite the build plan; the margins come from a report nobody opened; the rest are provisional choices made so the app can work. The template's own name says provisional.

The app shows that mark where the format is chosen. The exported Word file never carries it, because a mark about our own uncertainty does not belong in a document filed in court. So the marks are a to-do list, and the lawyer's answers are what clear it.

## How a court-format change ships

1. Change the data, not the code. Edit the values in the JSON file and add one to its `revision`.
2. Record where each changed value came from. Give the value a provenance entry with origin `lawyer`, the source you were given and its date, the day you read it in `checkedOn`, `confirmed: true` and a short note. A value marked confirmed without a source a person actually opened is the one mistake that matters here.
3. Name the narrowest key you can. A key may name a group, such as `margins`, or one value inside it, such as `margins.topMm`. The most specific key covering a value wins. A value under no key counts as not confirmed, and a key that names no real path is an error when the template loads.
4. Run the checks from the top folder: `npm run lint`, `npm run typecheck`, `npm run test` and `npm run privacy`.
5. Deploy the site again. Nothing else changes: the code is not touched, so the review is one data file. The export screen shows the template's revision, so a file made before the change can be told apart from one made after it.

A correction later is the same kind of change: one file, one new revision. Keep what the lawyer sent beside your own records; the source line points to it, and the next question may need it.

## What does not need you

- The code, the tests and the checks. The build session writes them and the required `ci` check runs lint, typecheck, unit tests, build, the privacy check and the browser tests on every pull request.
- A Google account for testing. The browser tests fake Google and the relay, so no real sign-in is needed.
- Sample matters. The set used to check a release is invented. Nobody supplies real case papers.
- The court layout itself. The app already reads it from the data file, so laying it out again is not a task for you.
- Drafts, backups and Drive sync. Each advocate's own Google account holds them, and the backup file is encrypted with a password that advocate chooses.

## When each stage needs which job

| Stage | What it adds | Needs from you |
| --- | --- | --- |
| 1 | Sign-in, drafts list, usage meter, backup, Drive sync | Jobs 1, 2 and 5 |
| 2 | Matter entry, masking, drafting in sections, questions, numbering, stay application | Jobs 3, 6 and 7 |
| 3 | Authorities list and citation check | Job 4 |
| 4 | Word export, standard parts, annexure check, text import | Job 8, plus the site's own address in `ALLOWED_ORIGINS` |
| 5 | Safe releases and the sample matter set | Your approval of each release; nothing new to create |

Tell the build session when a job is done, as the accounts checklist says. A job that is not done yet is not a fault in the code: the app says plainly what is missing and stops short of the step that needs it.
