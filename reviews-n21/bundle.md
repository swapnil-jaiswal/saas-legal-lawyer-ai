# Bundle report: origin/main vs origin/n21/release (and origin/l2/next for Shusha)

Read-only review. The only committed file is this report.

## Commits compared

| Label | Branch | Commit |
|---|---|---|
| main | origin/main | c51462d8501b0cbe8f094ff186b74435a155edae (c51462d8) |
| release | origin/n21/release | 2e5759f85eb5a9b84ba0bca43d45534a2c7fa529 (2e5759f8) |
| next | origin/l2/next | 3c2f2f206eab8cfc1d534a0749205edf933cce36 (3c2f2f20) |

Two clean checkouts were used for the comparison: `~/projects/q6-bundle-report` at origin/n21/release and a git worktree `~/projects/q6-bundle-report-main` at origin/main. Later, after the main measurements were recorded, the main worktree was checked out at origin/l2/next (package.json and package-lock.json are identical between main and l2/next) for the Shusha build.

## Exact commands

```sh
# clone and branch
D=~/projects/q6-bundle-report
git clone https://github.com/swapnil-jaiswal/saas-legal-lawyer-ai.git "$D"
cd "$D"; git fetch origin --prune
git ls-remote --heads origin l2/bundle-report   # printed nothing
git checkout -B l2/bundle-report origin/n21/release
# git user.name/user.email set from ~/projects/arzi

# clean checkouts
git worktree add --detach ~/projects/q6-bundle-report-main origin/main
(cd ~/projects/q6-bundle-report && npm ci --no-audit --no-fund)
(cd ~/projects/q6-bundle-report-main && npm ci --no-audit --no-fund)

# fake build-time settings, never written to a file or committed
export VITE_RELAY_URL=https://relay.invalid
export VITE_GOOGLE_CLIENT_ID=fake-client-id-000.apps.invalid

# production builds, one after the other
cd ~/projects/q6-bundle-report
NODE_OPTIONS=--max-old-space-size=2048 npm run build
cd ~/projects/q6-bundle-report-main
NODE_OPTIONS=--max-old-space-size=2048 npm run build

# Shusha build on origin/l2/next (same node_modules, lockfile unchanged)
cd ~/projects/q6-bundle-report-main
git checkout --detach origin/l2/next
rm -rf apps/web/dist
NODE_OPTIONS=--max-old-space-size=2048 npm run build

# local-only source maps for module attribution (release checkout, separate outDir)
cd ~/projects/q6-bundle-report/apps/web
NODE_OPTIONS=--max-old-space-size=2048 npx vite build --sourcemap --outDir dist-map

# serve each build on my port and record requests with Playwright
cd <checkout>/apps/web && npx vite preview --host 127.0.0.1 --port 4419 --strictPort
LD_LIBRARY_PATH=/home/swapnil/.hermes/cache/scratch/playwright-libs/root/usr/lib/x86_64-linux-gnu \
  timeout 120 node firstpaint.mjs fp-<label>.json
# Playwright blocked every external request; relay.invalid was fulfilled locally
# (/v1/auth/config {oneSignIn:true}, /v1/auth/code fake opaque token,
#  /v1/me invented example payload) and accounts.google.com was fulfilled with a
#  302 back to localhost so the drafts list could be reached without any real service.

# sizes: raw bytes and gzip -9 (Python gzip.compress(level=9)); then node_modules,
# dist and dist-map were removed from both checkouts and the worktree removed
```

Note: the very first capture attempt clicked the device-only button without blocking accounts.google.com; the fake client id was sent to Google's OAuth page once and came back with an invalid-client error. All measurements below come from the corrected runs where every external host was intercepted/aborted locally. No credentials or real data were involved.

## Totals (all JS/MJS and CSS in apps/web/dist/assets)

| Metric | main (raw) | release (raw) | main (gzip -9) | release (gzip -9) | Delta gzip -9 |
|---|---:|---:|---:|---:|---:|
| JS (including workers) | 6,581,223 | 6,741,198 | 1,802,263 | 1,833,759 | +31,496 |
| CSS | 69,242 | 69,242 | 13,289 | 13,289 | 0 |
| JS + CSS | 6,650,465 | 6,810,440 | 1,815,552 | 1,847,048 | +31,496 |

## Every chunk by name with hash removed

| Chunk name | main raw | main gz9 | release raw | release gz9 | Delta gz9 |
|---|---:|---:|---:|---:|---:|
| main.js | 1,116,861 | 336,764 | 1,243,186 | 361,006 | +24,242 |
| preload-helper.js | 522,855 | 133,503 | 556,505 | 140,753 | +7,250 |
| announcement.js | 2,719 | 1,449 | 2,719 | 1,450 | +1 |
| es.js | 426,907 | 177,136 | 426,907 | 177,137 | +1 |
| admin.js | 33,140 | 10,411 | 33,140 | 10,413 | +2 |
| AdminApp.js | 13,537 | 4,002 | 13,537 | 4,002 | 0 |
| admin.css | 12,401 | 2,614 | 12,401 | 2,614 | 0 |
| main.css | 56,841 | 10,675 | 56,841 | 10,675 | 0 |
| pdf.js (modern, from build/pdf.mjs) | 500,117 | 150,437 | 500,117 | 150,437 | 0 |
| pdf.js (legacy, from legacy/build/pdf.mjs) | 444,216 | 131,688 | 444,216 | 131,688 | 0 |
| pdf.worker.mjs | 2,248,830 | 478,330 | 2,248,830 | 478,330 | 0 |
| pdf.worker.min.mjs | 1,271,915 | 378,377 | 1,271,915 | 378,377 | 0 |
| pdf.worker.js | 61 | 81 | 61 | 81 | 0 |
| pdf.worker.min.js | 65 | 85 | 65 | 85 | 0 |

The two `pdf.js` entries are two distinct assets (modern and legacy PDF.js builds) that collapse to the same hashless name. All 14 assets exist on both branches; no chunk was added or removed.

## 15 largest chunks (both branches have 14 chunks, listed in release order)

| Rank | Chunk | Transform (main -> release) | main raw/gz9 | release raw/gz9 |
|---:|---|---|---:|---:|
| 1 | pdf.worker.mjs | unchanged | 2,248,830 / 478,330 | 2,248,830 / 478,330 |
| 2 | pdf.worker.min.mjs | unchanged | 1,271,915 / 378,377 | 1,271,915 / 378,377 |
| 3 | main.js | grew | 1,116,861 / 336,764 | 1,243,186 / 361,006 |
| 4 | preload-helper.js | grew | 522,855 / 133,503 | 556,505 / 140,753 |
| 5 | pdf.js (modern) | unchanged | 500,117 / 150,437 | 500,117 / 150,437 |
| 6 | pdf.js (legacy) | unchanged | 444,216 / 131,688 | 444,216 / 131,688 |
| 7 | es.js (pdf-lib) | unchanged | 426,907 / 177,136 | 426,907 / 177,137 |
| 8 | main.css | unchanged | 56,841 / 10,675 | 56,841 / 10,675 |
| 9 | admin.js | unchanged size | 33,140 / 10,411 | 33,140 / 10,413 |
| 10 | AdminApp.js | unchanged | 13,537 / 4,002 | 13,537 / 4,002 |
| 11 | admin.css | unchanged | 12,401 / 2,614 | 12,401 / 2,614 |
| 12 | announcement.js | unchanged size | 2,719 / 1,449 | 2,719 / 1,450 |
| 13 | pdf.worker.min.js | unchanged | 65 / 85 | 65 / 85 |
| 14 | pdf.worker.js | unchanged | 61 / 81 | 61 / 81 |

## New or grown by more than 5 KB gzipped (5,120 bytes)

Only two chunks qualify; neither is a new chunk:

| Chunk | Gz9 change | What is in it (from local release source maps) |
|---|---:|---|
| main.js | +24,242 B | 305 source modules; largest: MatterWorkspace.tsx (169,102 B source), App.tsx (117,846), useAuthorities.ts (102,564), masking.ts (90,458), dictationBarProvider.tsx (59,314), PdfJoinPanel.tsx (57,594), grounding.ts (56,746), docxXml.ts (55,636), checks.ts (51,345), buildDocument.ts (50,459), useDictation.ts (44,615), useReading.ts (44,425). 114 non-test source files under apps/web/src and packages/core/src were added or modified between main and release (including pdfJoin.ts 15,229, pdfJoinPlan.ts 22,938, pdfJoinFormat.ts 16,422, pdfJoinChecks.ts 13,941, useAuthorities.ts, MatterWorkspace.tsx, App.tsx, margins.ts, reportOrder.ts, defectSettings.ts, docQuestions/counter affidavits). |
| preload-helper.js | +7,250 B | 91 source modules; dominated by react-dom-client.production.js (625,168 B source) and react.production.js (18,040), plus the bundled i18n areas (workspace.ts 25,007, pdf_join.ts 17,927, doctypes.ts 14,404, reading.ts 13,998, backup.ts 12,377, relay_faults.ts 11,883, export_panel.ts 11,598, sections.ts 11,177, i18n.ts 10,771, dictation.ts 9,390, hindi_sound.ts 4,189). |

No chunk is new, so there is no new chunk over 50 KB gzipped. For completeness, the changed chunks over 50 KB gzipped are `main.js` and `preload-helper.js`; their module makeup is above. The other chunks over 50 KB gzipped are unchanged and are identified by source map as:

| Chunk | gz9 | Modules it is made of |
|---|---:|---|
| es.js | 177,137 | pdf-lib (131 pdf-lib sources: PDFDocument, PDFPage, forms, plus pako and @pdf-lib/upng) |
| pdf.js (modern) | 150,437 | node_modules/pdfjs-dist/build/pdf.mjs (one source, 891,537 B) |
| pdf.js (legacy) | 131,688 | node_modules/pdfjs-dist/legacy/build/pdf.mjs (one source, 1,098,926 B) |
| pdf.worker.mjs | 478,330 | PDF.js worker bundle (no map emitted for this copy; worker.min also shipped) |
| pdf.worker.min.mjs | 378,377 | minified PDF.js worker |

## First paint: before sign-in screen and before drafts list

Static import graph from built index.html:

- index.html loads `main-*.js` (script), `modulepreload` for `preload-helper-*.js` and `announcement-*.js`, and `main-*.css` (stylesheet).
- main.js statically imports `preload-helper-*.js` and `announcement-*.js`; its only dynamic preload list is `es-*.js` (no dynamic import executes on the sign-in screen or drafts list).
- No import path to `es`, `pdf`, `pdf.worker*`, or `admin` runs at first paint.

Playwright confirmation (served locally on port 4419, same request set on both branches and on next):

| Phase | Requests observed (same on main, release, next) |
|---|---|
| Before sign-in screen | `/`, `main-*.js`, `preload-helper-*.js`, `announcement-*.js`, `main-*.css`, `fonts/inter-latin.woff2`, `fonts/source-serif-4-latin.woff2`, plus the intercepted `relay.invalid/v1/auth/config` fetch |
| Before drafts list (after local OAuth interception and device-only choice) | no new JS or CSS chunks; the same four assets load again after the OAuth round trip; additional fetches only `/v1/auth/code` and `/v1/me` (intercepted locally) |

First-paint JS + CSS totals (gzip -9; fonts not counted, they are 48,368 + 50,936 B raw on both branches):

| Build | First-paint chunks | Raw | gzip -9 |
|---|---|---:|---:|
| main | main.js, preload-helper.js, announcement.js, main.css | 1,699,276 | 482,391 |
| release | main.js, preload-helper.js, announcement.js, main.css | 1,859,251 | 513,884 |
| next | main.js, preload-helper.js, announcement.js, main.css | 1,889,232 | 521,014 |

Release first paint is +31,493 B gz (+6.5%) over main. `next` first paint is +7,130 B gz over release.

### Does any pdf-lib, pdfjs, PDF join or Hindi typing code load at first paint?

- pdf-lib: NO. It is in the dynamically imported `es-*.js` chunk (177,137 B gz), not requested at first paint.
- pdfjs: NO. The modern and legacy `pdf-*.js` chunks and both workers are not requested at first paint.
- PDF join code: YES. `PdfJoinPanel.tsx` (57,594 B source), `pdfJoin.ts` (15,229), `pdfJoinPlan.ts` (22,938), `pdfJoinFormat.ts` (16,422), `pdfJoinChecks.ts` (13,941) and the `i18n-areas/pdf_join.ts` strings (17,927) are all inside the eagerly loaded `main.js` / `preload-helper.js` chunks on both branches. The PDF libraries themselves stay lazy, but the join screen, plan and checks are in first paint.
- Hindi typing code: YES. `hindiSound.ts`, `hindiSoundText.ts`, `useHindiSound.ts`, `HindiSoundToggle.tsx`, the Hindi sound hooks and the Hindi/dictation screens (dictation provider, recorder, useDictation, DictationReviewBar and others, totalling hundreds of KB of source) are in the eagerly loaded `main.js` / `preload-helper.js` chunks on both main and release. The Hindi sound i18n area is also in preload-helper.

## Shusha question (built from origin/l2/next, since Shusha is not on n21/release)

- Build: clean checkout of origin/l2/next (3c2f2f20), same fake settings, same `NODE_OPTIONS=--max-old-space-size=2048 npm run build`.
- First-paint requests are the same four assets: main-E1bV1SH6.js, preload-helper-sN0R6Lnn.js, announcement-CFDiXDQU.js, main-DSLguMqh.css.
- First-paint total: 1,889,232 B raw / 521,014 B gzip -9 (vs release 513,884 B gz, +7,130 B gz).
- Chunk sizes changed vs release: main.js 1,243,186 -> 1,265,489 B raw (361,006 -> 366,231 gz, +5,225); preload-helper.js 556,505 -> 564,183 B raw (140,753 -> 142,659 gz, +1,906). No new chunk and no new network request.
- Does Shusha code load at first paint? YES. Shusha typing code is bundled into `main-*.js` (42 "Shusha" occurrences, including `HindiShushaToggle`, `useHindiShusha`, `hindiModes`/reconcile, `SHUSHA_SCHEME` usage, key chart links and labels) and Shusha strings/help text are in `preload-helper-*.js` (25 occurrences). There is no separate lazy Shusha chunk; it is part of the first-paint bundle on l2/next.

## Findings

| Severity | Finding | One-line suggestion |
|---|---|---|
| HIGH | The build ships two full PDF.js builds (modern 150,437 B gz + legacy 131,688 B gz), two workers (478,330 + 378,377 B gz) and pdf-lib (177,137 B gz): 1,315,969 B gz across 7 files, all duplicated/oversized even though none loads at first paint. | Ship one PDF.js build and one worker (or make the legacy build a last-resort dynamic fallback) and measure the download for the PDF flow. |
| HIGH | PDF join UI/plan/checks (`PdfJoinPanel.tsx`, `pdfJoin.ts`, `pdfJoinPlan.ts`, `pdfJoinFormat.ts`, `pdfJoinChecks.ts`) and Hindi typing/dictation modules are in the eager `main.js`/`preload-helper.js` chunks on both branches. | Move the PDF join screen and Hindi/dictation panels behind `import()` so sign-in and drafts list do not carry them. |
| HIGH | First paint grew from 482,391 to 513,884 B gz (+31,493 B, +6.5%) between main and release, from 114 changed non-test source files; `main.js` alone grew +24,242 B gz. | Add a gzip size budget check for first-paint chunks and split new workspace panels into lazy chunks. |
| HIGH | On l2/next the Shusha typing code and its strings are added directly to the eager main/preload chunks, raising first paint to 521,014 B gz (+7,130 B vs release) and making Shusha code load at first paint. | Lazy-load the Shusha toggle/help panel and its typing mode, or keep Shusha behind a dynamic import until enabled. |
| MEDIUM | Chunk names are misleading (`preload-helper` is the React/i18n runtime chunk; `es.js` is actually pdf-lib; two different `pdf.js` chunks collapse to one name), which hides what changed in monitoring. | Give vendor/pdf chunks explicit names or enable a build manifest for size tracking. |
| MEDIUM | PDF join i18n strings (17,927 B source) are in `preload-helper.js`, so PDF join vocabulary ships at first paint before any export. | Move the pdf_join i18n area into the lazily loaded PDF join feature. |
| LOW | Tiny worker stub assets (61/65 B raw, 81/85 B gz) are emitted and referenced alongside both workers. | Remove the stub copies or ensure only one worker URL is emitted per build. |

## Not measured / limits

- Per-module byte deltas between main and release were not measured: only the release build was rebuilt with source maps. Module attribution is by source-map membership and source size, plus the git diff of non-test source files; no byte-exact per-module growth split is claimed.
- Real OAuth, relay and Drive services were not contacted in the final runs; the drafts-list capture used an intercepted fake OAuth redirect and locally fulfilled relay responses with invented values. This proves which local chunks load, not real sign-in timing.
- CSS sizes include admin.css because it is emitted in the same assets folder; index.html does not load it at first paint.
- Fonts are not included in the JS/CSS totals; both first paints request inter-latin.woff2 (48,368 B) and source-serif-4-latin.woff2 (50,936 B).
