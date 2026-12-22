# Worker rules

These rules apply to every person and every agent that changes this repository. Include this file in every brief.

## Project facts

- Stack: TypeScript, npm workspaces, Vite and React for `apps/web`, a Cloudflare Worker for `apps/relay`, Vitest for unit tests, Playwright for browser tests.
- Commands (available after stage 0): `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run e2e`, `npm run privacy`.
- Required CI check name: `ci`. Do not rename it.
- This repository is public. Anything committed stays in its history for everyone.
- Protected paths that need the owner's approval before any edit: `.github/`, `docs/BUILD_PLAN.md`, `docs/WORKER_RULES.md`, `templates/`.
- Commits that merged without a review are listed in `docs/UNREVIEWED_LOG.md`.

## Sensitive data: never commit

- API keys, tokens, client secrets or anything from a `.env` or `.dev.vars` file.
- Email addresses, phone numbers or names of real people. Use `advocate@example.com` and clearly made-up names in tests.
- Real case data of any kind: party names, facts, orders, petitions or annexures, even if "anonymised" by hand. Samples must be invented.
- The real drafting prompts. They live in the relay's private storage. Tests and examples use short placeholder prompts.
- Sample drafts, lawyer feedback, prices or business plans.
- Real judgment citations in fixtures unless the test needs one and its source is recorded. Never invent a citation that looks real.

## Working rules

1. One owner per task and per file. Do not edit a file another piece owns.
2. Branch from the newest `origin/main` unless the brief names another base.
3. Work only inside your own clone or worktree, on your own ports.
4. Run only the unit tests and the browser tests nearest your files. The full suite runs in CI.
5. By minute 10, commit what you have (a `WIP:` subject is fine), write your patch and a short `<piece>.progress.txt` saying what is done, what is not and the next step.
6. Do not install, patch or rebuild shared packages. If your piece needs a new package, say so in your report and stop.
7. Delete reinstallable build output when you finish. Keep code and patches.
8. Never weaken or skip a test to make it pass. Report the failure.
9. Never log request bodies in the relay, and never send unmasked client names to the relay or to a model. Real names may be stored in the advocate's own Google Drive and in password-encrypted backup files.
10. Keep content original. No copied third-party code, text, images, names or brands without a licence that allows it.
11. Writing style in documents and interface text: plain English, prefer " and" over ", and", check grammar.
12. Test Word documents without Microsoft Word wherever that is enough: read the XML of the `.docx`. PDFs and page images that the lead has already made with Word may be used too. Put this rule in the brief of every sub-agent that tests Word documents, including read-only testers.
    - Sub-agents never start Word. If a check needs Word itself, they report it to the lead.
    - If any check of a batch needs Word, the lead starts one hidden Word of its own, uses it for the whole batch, quits it at the end and confirms that its process has ended. The lead does not start Word while the owner has it open and never closes a Word that the owner uses.
    - Normally the lead does this once for each release. It does not replace the owner's own look in section 7 of `docs/RELEASES.md`, which only the owner does.
    - Each start of Word writes large log files in its diagnostics folder. The lead lists that folder before the run and watches during the whole run for any other Word. Once the lead's Word has closed, the lead deletes only the files that its own run created. If another Word was open at any time from the start of the run to the clean-up or the lead cannot rule that out, no log files are deleted.
13. Prevent endless loops and memory crashes. A test that ends with "JavaScript heap out of memory" or `signal SIGABRT` has almost always hit an endless loop, not a test that needs more memory.
    - In hook and component tests, keep options stable: define functions, mocks, arrays and objects once, outside the `renderHook` or `render` callback. A new `now: () => AT` or `{ call: vi.fn() }` on every render can make the hook run again without end.
    - After one such crash, do not run the test again as it is and never raise the memory limit. Look for the endless loop first.
    - While looking, give the test a small memory limit and a time limit, so that a loop fails quickly: `NODE_OPTIONS=--max-old-space-size=512 timeout 60 npx vitest run <file> --maxWorkers=1`
    - Use these limits for the first run of a new test file, for throwaway tests and whenever a test runs against older, faulty code.
    - In product code, a loop that steps through text moves forward by a whole character on every turn (a whole code point, not one half of it). Test it with an emoji.
    - An effect or hook does not depend on the identity of a helper function or object that a caller may create anew on every render.
    - Start no more than two test workers for each task. Put these rules in the brief of every sub-agent that writes or runs tests.

## Planning, reviews and merges

These rules come from timing one night of parallel work. Most of the time went into repeated review and repair rounds on one very large change, not into coding.

1. Review the design of a feature before any code is written. Reviewers check the plan, the shared contracts and where things go on the screen.
2. Keep each pull request small, about 20 files, and review pieces as they land instead of one large change at the end.
3. Every first review round uses this checklist, so most findings come out at once:
   - where typed text, dictated speech or a draft can be lost;
   - switching accounts and signing out;
   - leaving the page, closing a draft, opening another draft and unmounting a component;
   - refunds and double charges;
   - the laptop layout first, then the phone layout;
   - the feature switched off in config and every way the config can be missing or wrong.
4. A piece that changes behaviour also updates the existing tests of that behaviour in the same piece. The plan gives the piece those test files. If another piece owns them, the piece reports it to the lead. A changed test asserts the new behaviour exactly, with a comment naming the decision behind it. Deleting, skipping or loosening an assertion is weakening a test, and working rule 8 forbids it.
5. Full test runs happen in CI, not on the laptops. Each piece runs only its nearest tests. The lead runs lint, typecheck, the privacy check, the build and the tests nearest the joined changes, then pushes the joined branch and opens one draft pull request, which starts CI. A pushed work branch without a pull request starts nothing. Merge only when the `ci` check is green on the latest commit of the pull request. CI tests that commit joined with `main` as `main` was when the run started, so if `main` has moved since then, merge `main` into the branch and wait for a new green run. After a failure, run only the failed test files locally. Run the full `npm test` locally only when GitHub is down or a failure appears only on a laptop, one run at a time and with limits on memory and time as in working rule 13. Keep every CI test job under 10 minutes and add a part when one regularly takes more than 8.
6. The approvals of the first two reviewers are the gate for a merge. The third reviewer has a usage limit, so its reviews are grouped to fit that limit. A pull request that merges before the third review is listed in `docs/UNREVIEWED_LOG.md` under "Pending third review" until that review is done. The lead who merges adds that entry in the same hour. That review happens before the next release. Its findings go into a follow-up pull request, and a finding that can lose text, speech or money, or leak private data, is repaired before the next release or the feature is switched off in config until it is.
7. Pieces are sized at about 12 minutes of agent time. Do not make them longer to save time: most finish in 5 to 10 minutes, and longer pieces mean fewer running at once and bigger joins.
