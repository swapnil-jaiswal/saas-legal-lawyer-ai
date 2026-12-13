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
12. Only the lead may start Microsoft Word. Every other person and agent that tests Word documents, also one that only reads, must get this rule in its brief and checks a `.docx` by its XML or from PDFs and page images that Word has already made. If a check needs Word itself, report it to the lead.
    - The lead opens one Word for the whole batch, normally once for each release, and closes it when the batch is done. The lead does not start it while the owner has Word open.
    - Each start of Word writes large log files. Once the lead's Word has closed, the lead deletes only the log files created by that run. If the owner has Word open then, no log files are deleted.
