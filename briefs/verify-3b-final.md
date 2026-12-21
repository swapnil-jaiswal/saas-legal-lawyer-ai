# verify-3b-final

Base: branch `admin-caps`, commit `7187327b004a6cb1b9237dbaf0f806ef10928c98`. FIRST in the queue. No code change and no commit.

Run and report with exact counts, and for each failure the test name, the first error line and whether it passes alone twice: `npm run -s typecheck`, eslint over the repository, the whole unit suite and the whole Playwright suite (few workers, in shards). Report as soon as the browser suite is done; it decides a release at 3:30 AM IST.
