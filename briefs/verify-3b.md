# Check of the fixes in part 3b (read only for product code; branch admin-caps at 806b5972b5ec67ae41bdcb735fa61a638c44e46a)
Colleagues on L1 only change layout and wording now.
1. Take your reviewer tests of l2/review-3b-tests onto this commit. The renewal test ends differently by design: on the press after a lost renewal under other values NOTHING is sent, the figures are read again and a check text is shown; only the next press sends a new renewal. Change that ending so: still one request, and the check text. All must pass. Push them as l2/review-3b-tests-2.
2. The whole unit suite (npx vitest run, split by folders over as many workers as fit): counts, and each failure run again alone.
3. Try once more to get two renewals from one wish: drawer and list, two tabs, Refresh at every moment, a 503 after the relay applied it, sign-out in between.
4. The money core above 50 open matters changed: apps/relay/src/ledgerPeriod.ts reserveIn counts a new matter at once by its id. Random runs with repeated calls on one matter: no place left behind, no limit passed, money equal to the sum of the calls.
Made-up sample data only. npm run -s privacy before each push. Answer: counts, findings HIGH/MEDIUM/LOW with file:line, branch and commit.
