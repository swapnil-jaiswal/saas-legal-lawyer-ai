# Full browser tests of the joined allowance part (read only for product code)
Branch admin-caps at commit ba16bdbd1b422109df6d81d466d6573903ebac49. Colleagues on L1 still change the relay's money core, the default limits and the drawer's dialogs: report, do not fix product code.

1. Check out that commit, clean install, then run every browser test file in e2e/ with --trace off, split into as many parallel parts as the memory allows. For each failure: run that one test again alone, three times. Report file, line, message and whether it fails alone too.
2. A failure that comes from the test only (an old text, an old count) may be fixed on a branch l2/caps-e2e, one commit each with the reason. Never weaken a check.
3. New browser tests on the same branch, in e2e/allowance-rule-off.spec.ts: with the rule off and a relay that answers /v1/me with an allowance block without stops, no page shows a limit, a warning, "Request more" or a share used; a reading over 50 pages asks the cost question without naming an allowance. In English and Hindi, at 1440 and 360 px.
4. A second review by DeepSeek, read only, of `git diff origin/main` for apps/web/src/admin and apps/web/src/app: late answers, double sending, words that are untrue while the rule is off, keyboard, 360 px. HIGH/MEDIUM/LOW with file:line and a scenario.
Made-up sample data only (the one allowed sample address is advocate@example.com). npm run -s privacy before each push. Answer: counts, failures, review findings, the branch and its commit.
