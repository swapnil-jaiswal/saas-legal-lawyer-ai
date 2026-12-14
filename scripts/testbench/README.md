# The test bench

A copy of Arzi that runs on this computer so an agent (or a person) can check features through the real screens.
The relay is the real one — the same router, routes, ledger Durable Object, grant storage, configuration and adapters
as `apps/relay` — with only its edges replaced: sign-in, the prompts, and the outside services. Nothing here is
imported by the app, and `no-bench-word.test.ts` proves that neither the app's sources nor the built site hold this
folder's name.

## Run it

    scripts/testbench/start.sh 5240          # site on 5242, relay on 5241, stand-ins on 5240
    node scripts/testbench/smoke.mjs http://127.0.0.1:5242

`start.sh` builds its own copy of the site with that relay's address, starts the stand-in services, the relay
(`wrangler dev --local`, real Durable Object) and a small server for the built files, waits until all three
answer, prints the address and stops everything when it is stopped. `PORTBASE` must be 5240 to 5246: the bench uses
`PORTBASE..PORTBASE+3`, so it stays inside ports 5240 to 5249. Each port base builds and keeps its own state
(`${TMPDIR:-/tmp}/arzi-bench-<PORTBASE>`), so several benches run side by side; it starts from an empty ledger
unless `TB_KEEP_STATE=1`. `HEADED=1` shows the smoke run, `TB_SHOTS=<dir>` saves screenshots and the stored draft.

Nothing leaves this machine: the stand-ins listen on 127.0.0.1 only, and `relay-entry.ts` sends the two provider
hosts and Google's token host (`oauth2.googleapis.com`) there instead of the internet. The browser is answered for
Google's authorization page and for Drive's addresses the same way. No real key, prompt or case is anywhere in the
folder.

The built files are served by `site.mjs` rather than by vite's own preview, because two preview servers cannot
share one project folder, and two benches must be able to run at once.

## Signing in

Three made-up people, chosen by the token the site sends: `testbench-a` and `testbench-b` are approved, and
`testbench-stranger` signs in and is then refused by the allow-list. All three use `advocate@example.com`; the
account id (`sub`) is what tells them apart, so each keeps its own meter.

`start.sh` makes fresh made-up secrets for every run (`GOOGLE_CLIENT_SECRET` and `GRANT_KEY`, never printed or
written to a file) and gives the same pair to the relay and to the stand-in services. With both present the relay's
one sign-in is on. The stand-in services answer Google's token address (`/token`), its revoke address (`/revoke`)
and its authorization page (`/o/oauth2/v2/auth`): the page lists the three made-up people as links back to the site
root with a code and the state, answers a silent try (`prompt=none`) at once for the account in `login_hint`, shows
the account list for `prompt=select_account` and the consent screen for `prompt=consent`, and refuses a request that
breaks the contract (no PKCE S256, a redirect that is not the site root, an unlisted prompt, an email in
`login_hint`). The token answer carries `scope` exactly as Google grants it, and revoking either token of a grant ends
that grant. `googleOAuth.mjs` holds those answers and `googleOAuth.test.ts` checks them without a socket.

The relay keeps one renewable session per sign-in in the ledger store: `POST /v1/auth/code` takes
`{ code, codeVerifier, drive, browser }` and answers `{ idToken, drive, renewKey, needsConsent }`; `POST /v1/auth/renew` and
`POST /v1/auth/signout` take `{ sub, renewKey }` with no `Authorization` header (`/renew` answers `{ idToken, drive }`
and `/signout` answers `{ signedOut: true }`); `POST /v1/auth/disconnect` is signed in and takes `{ driveToken }`.
The browser tests in `e2e/oneSignIn.spec.ts` fake the same shapes without a bench.

`signin.mjs` is a Playwright helper. `openApp(browser, siteUrl, 'a')` answers the outside world locally (Google's
authorization page and script, Drive's addresses), signs in through the app's own path and gives back
`{ page, escaped }`; `prepare(...)` stops before the click, so `signInExpectingRefusal(page)` can prove the stranger
is refused; `screenshot(page, folder, name)` writes a full-page PNG; `saveDraft(page, folder, title)` writes one
stored draft out of the browser's own IndexedDB as JSON. Both ways in are handled: the newer "Continue with Google"
with the stand-in page, and the older "Sign in with Google (test)" button when the two secrets are absent.

## Magic words

Typed in the advocate's own text (the bare facts, usually), each makes one case happen in the stand-in services:

| word | what comes back |
| --- | --- |
| `TB401` | the service refuses the key: the app shows that drafting is not set up yet |
| `TB429` | the service is busy: the app asks for a few minutes |
| `TB500` | the service failed: the app says the model could not answer |
| `TBTIMEOUT` | the service is slower than the relay's 1.5 s: the app says it took too long |
| `TBREFUSE` | a refusal with no output at all, which is the one free refusal |
| `TBCUT` | an answer cut off by the output limit, marked truncated |
| `TBSUM` | in a drafted section, a sum the advocate never entered, which the money check should doubt |
| `TBCITE` | a citation to an authority that does not exist |
| `TBQUOTE` | one wrong quotation: in extraction the sentence holding the word, in reading one point, and in a draft a bad quote |
| `TBFAKE` | in a drafted section, a paragraph that holds a quotation that differs from the marked passage |
| `TBQUESTION` | extraction adds two open questions |
| `TBNOTFOUND` | a reading follow-up whose answer is not in the document |
| `TBEMPTY` | (in a search) no judgment, the definite miss |
| `TBDOWN` | (in a search) the service fails |

`answers.mjs` holds the model and search answers, and `googleOAuth.mjs` holds the sign-in stand-in, so a unit test
asks for each case directly without a socket; `answers.test.ts` and `googleOAuth.test.ts` are those tests and
`smoke.mjs` drives the four that a screen shows. `TBSUM` and `TBFAKE` act only
in a drafted section, not in extraction or reading, and a section draft needs confirmed facts before it can be sent.
Reading answers follow
`apps/relay/src/upstream/readingSchema.ts` and `packages/core/src/reading/contract.ts`: points with the task's
allowed headings, the page or paragraph number from the request and a quotation copied from that page or paragraph.
The prompt store holds made-up placeholders for `system.common` and every task name, including the four reading
prompts, so `/v1/reading` works end to end.

## Word files

Test agents never start Microsoft Word or PowerShell: each start of Word writes about 80 MB of logs on drive C:. Check
a downloaded .docx by its size and its XML (it is a zip file). Word itself runs once for each release, by the lead.
