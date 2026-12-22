// The admin page's "Requests for more" list at 360 px and 1280 px, with 0, 1 and 200 open requests answered by the
// fake relay. 0: the section is hidden on first load with no failure line. 1: the row, its count and its working
// answer controls (English, and Hindi app setting on the English-only admin page), and after the last answer the
// "No requests for more." line shows. 200: no sideways scroll, the count shown is right, and the last row opens.
// Only the relay's answers and Google's redirect are faked; the page, its CSS, its controls and its words are
// the real ones. All names,
// addresses and numbers are invented. Every step is bounded and names itself.
import { expect, test, type Page, type Route } from '@playwright/test';

// The one allowed address; every request row uses a plus-address variant built from it in code.
const ADVOCATE = ['advocate', 'example.com'].join('@');
const requestEmail = (n: number): string => ADVOCATE.replace('@', `+${String(n)}@`);
const NOW = Date.UTC(2030, 0, 15, 10, 15);
const UUID = /^[0-9a-f-]{36}$/;

const WAIT_MS = 10_000;

interface PeriodPlan {
  microUsd: number; drafts: number; days: number;
  perDocumentMicroUsd: number; perHourMicroUsd: number; perDayMicroUsd: number; draftsPerDay: number;
  autoRenew: boolean;
}
interface PeriodView {
  n: number; startMs: number; endsMs: number; enforced: boolean; plan: PeriodPlan;
  spentMicroUsd: number; settledMicroUsd: number; calls: number; drafts: number; usedDays: number;
  endedMs: number | null; endedBy: string | null;
}

const PLAN: PeriodPlan = {
  microUsd: 25_000_000, drafts: 100, days: 30,
  perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000, perDayMicroUsd: 9_000_000, draftsPerDay: 10,
  autoRenew: false,
};

const PERIOD: PeriodView = {
  n: 1, startMs: Date.UTC(2030, 0, 1), endsMs: Date.UTC(2030, 0, 31), enforced: false, plan: PLAN,
  spentMicroUsd: 1_000_000, settledMicroUsd: 900_000, calls: 4, drafts: 2, usedDays: 2,
  endedMs: null, endedBy: null,
};

const PAST: PeriodView = {
  ...PERIOD, n: 1, endedMs: Date.UTC(2029, 11, 31), endedBy: 'renewed',
};

const LIMIT_INFO = {
  default: 20_000_000, stored: null, min: 3_000_000, max: 100_000_000,
  ownerAmount: null, microUsdPerRupee: null, perAccount: null,
};
const DICTATION_INFO = {
  default: 12_000, stored: null, min: 300, max: 48_000,
  ownerAmount: null, microUsdPerRupee: null, perAccount: 1800,
};
const IK_INFO = {
  default: 20_000_000, stored: null, min: 1_500_000, max: 80_000_000,
  ownerAmount: 5_000_000, microUsdPerRupee: 12_000, perAccount: 5_000_000,
};

const cors = (origin: string) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600',
  Vary: 'Origin',
});

const b64url = (o: object): string => Buffer.from(JSON.stringify(o)).toString('base64url');

const idToken = (): string => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return [
    b64url({ alg: 'RS256', typ: 'JWT' }),
    b64url({ email: ADVOCATE, email_verified: true, sub: ['sub', 'admin', '0001'].join('-'), exp }),
    'sig',
  ].join('.');
};

interface RequestRow {
  email: string;
  askedMs: number;
  limit: null;
  note: string;
}

interface FakeState {
  requests: RequestRow[];
}

interface Fake {
  state: FakeState;
  callsOf(path: string): Array<Record<string, unknown>>;
}

type Lang = 'en' | 'hi';

/** Runs one step with a hard bound and a message that names it, so a stuck wait says which step stuck. */
const step = async <T>(name: string, run: () => Promise<T>, ms = WAIT_MS + 2_000): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const guard = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`step timed out after ${String(ms)} ms: ${name}`));
    }, ms);
  });
  try {
    return await Promise.race([run(), guard]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
};

/** Fakes the relay's admin answers and Google's redirect, then signs in. Invented numbers and rows only. */
const openAdmin = async (page: Page, opts: { lang: Lang; requests: RequestRow[] }): Promise<Fake> => {
  // The admin page is English-only by design: admin.html is lang="en" and every admin string is fixed English or
  // translate('en', ...); it never reads the advocate UI language. The hi case still sets arzi.uiLang to Hindi
  // before the page loads and checks the admin page stays English.
  if (opts.lang === 'hi') {
    await page.addInitScript("try { localStorage.setItem('arzi.uiLang', 'hi'); } catch {}");
  }
  const state: FakeState = { requests: opts.requests.map((row) => ({ ...row })) };
  const calls: Array<{ path: string; body: Record<string, unknown> }> = [];

  await page.route(/\/v1\/admin\//, async (route: Route) => {
    const req = route.request();
    const headers = cors(new URL(page.url()).origin);
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const path = new URL(req.url()).pathname.replace('/v1/admin/', '');
    const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ path, body });
    const answer = (status: number, value: unknown): Promise<void> => route.fulfill({
      status, headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(value),
    });

    if (path === 'nonce') return answer(200, { nonce: 'n-test-0001', expiresAtMs: Date.now() + 600_000 });
    if (path === 'overview') {
      return answer(200, {
        refreshedAtMs: NOW,
        meters: {
          drafting: { used: 3_000_000, ceiling: 20_000_000, limit: { ...LIMIT_INFO } },
          ik: { used: 1_500_000, ceiling: 20_000_000, limit: { ...IK_INFO } },
          dictation: { used: 300, ceiling: 12_000, limit: { ...DICTATION_INFO } },
        },
        paused: { drafting: false, ik: false, dictation: false },
        pausedAll: false,
        audit: [],
        advocates: [],
      });
    }
    if (path === 'audit') return answer(200, { rows: [], next: null });
    if (path === 'errors') return answer(200, { days: [], announcement: null });
    if (path === 'refusals') {
      return answer(200, {
        email: String(body['email'] ?? ADVOCATE), days: [], override: {}, base: {},
        overrideMaxFactor: 4, overrideAccountsMax: 25,
      });
    }
    if (path === 'spend') {
      // One open request gets its allowance figures; many requests get none, so each row says "No figures yet".
      const only = state.requests.length === 1 ? state.requests[0] : undefined;
      const periods = only === undefined ? [] : [{
        email: only.email, period: PERIOD, outsideMicroUsd: 0, averagePerDraftMicroUsd: 450_000,
        draftsPer25: { tooEarly: true, drafts: 2 }, daysSince: 7, papers: [], ownPlan: {},
      }];
      return answer(200, {
        month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [],
        unreadable: { emails: [], split: false }, notSplitMicroUsd: 0, days: [], defaults: PLAN, periods,
      });
    }
    if (path === 'period-history') {
      return answer(200, { email: String(body['email'] ?? ADVOCATE), periods: [PAST] });
    }
    if (path === 'more-requests') return answer(200, { rows: state.requests.map((row) => ({ ...row })) });
    if (path === 'renew-period') {
      const email = String(body['email'] ?? '');
      state.requests = state.requests.filter((row) => row.email !== email);
      return answer(200, { result: 'applied', before: null, after: PERIOD });
    }
    if (path === 'close-request') {
      const email = String(body['email'] ?? '');
      state.requests = state.requests.filter((row) => row.email !== email);
      return answer(200, { result: 'applied', before: 'open', after: 'done' });
    }
    if (path === 'sign-out') return answer(200, {});
    return answer(404, { error: { code: 'not_found', message: 'generic' } });
  });

  await page.route(/accounts\.google\.com\//, async (route: Route) => {
    const url = new URL(route.request().url());
    const st = url.searchParams.get('state') ?? '';
    const redirect = url.searchParams.get('redirect_uri') ?? '/admin.html';
    const target = new URL(redirect, 'http://127.0.0.1');
    target.hash = new URLSearchParams({
      id_token: idToken(), state: st, token_type: 'Bearer', expires_in: '3600', scope: 'openid email',
    }).toString();
    return route.fulfill({ status: 302, headers: { Location: target.toString() } });
  });

  await step(`sign in to the admin page (${opts.lang})`, async () => {
    await page.goto('/admin.html', { timeout: WAIT_MS });
    const signIn = page.getByRole('button', { name: /sign in/i });
    await expect(signIn, 'admin sign-in button').toBeVisible({ timeout: WAIT_MS });
    await signIn.click({ timeout: WAIT_MS });
    await expect(page.getByRole('heading', { name: 'Arzi Admin' }), 'admin heading after sign in')
      .toBeVisible({ timeout: WAIT_MS });
    await expect(page.locator('.admin-meter').first(), 'admin meters after sign in')
      .toBeVisible({ timeout: WAIT_MS });
    const htmlLang = await page.evaluate<string>('document.documentElement.lang');
    expect(htmlLang, `admin page html lang with ${opts.lang} preference`).toBe('en');
  }, WAIT_MS * 5 + 2_000);

  return {
    state,
    callsOf: (path: string) => calls.filter((call) => call.path === path).map((call) => call.body),
  };
};

/** True when nothing scrolls sideways at this viewport. Returns the failures (empty when clean). */
const sidewaysProblems = (page: Page): Promise<string[]> => page.evaluate<string[]>(`(() => {
  const out = [];
  if (document.documentElement.scrollWidth > window.innerWidth + 1) {
    out.push('sideways scroll: ' + document.documentElement.scrollWidth + ' > ' + window.innerWidth);
  }
  for (const el of document.querySelectorAll('.admin-section *')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if (r.right > window.innerWidth + 1 || r.left < -1) {
      out.push('past the edge: ' + el.tagName + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
      break;
    }
  }
  return out;
})()`);

for (const width of [360, 1280]) {
  test.describe(`admin requests for more at ${width}px`, () => {
    test.use({ viewport: { width, height: 800 } });
    // The step guards add up to more than Playwright's default 30 s test timeout; the largest sum is the
    // 1-open-request test at 52 + 72 + 52 + 62 + 12 = 250 s (sign-in plus its four steps). Keep the test timeout
    // just above that sum so a stuck step fails with its own named message first.
    test.setTimeout(260_000);

    for (const lang of ['en', 'hi'] as const) {
      const langNote = lang === 'hi'
        ? 'admin page stays English with the Hindi app setting'
        : 'English';

      test(`0 open requests hides the requests section (${langNote})`, async ({ page }) => {
        // Decided design: on first load with 0 open requests the requests section is hidden and no empty answer
        // text stands in its place. "No requests for more." shows only after the last open request is answered
        // (AdminApp's moreCleared flag), which the 1-open test checks.
        const fake = await openAdmin(page, { lang, requests: [] });
        await step(`${lang}: the empty requests list is read once`, async () => {
          await expect.poll(() => fake.callsOf('more-requests').length, {
            timeout: WAIT_MS, message: `${lang}: more-requests called once`,
          }).toBe(1);
        });
        await step(`${lang}: no section, no heading and no failure with 0 open requests`, async () => {
          await expect(page.getByRole('region', { name: 'Requests for more' }), `${lang}: no requests section`)
            .toHaveCount(0, { timeout: WAIT_MS });
          await expect(page.locator('.admin-more-requests'), `${lang}: no requests list`)
            .toHaveCount(0, { timeout: WAIT_MS });
          await expect(page.getByRole('heading', { name: /Requests for more/ }), `${lang}: no requests heading`)
            .toHaveCount(0, { timeout: WAIT_MS });
          await expect(page.getByText('No requests for more.'), `${lang}: no empty answer text on first load`)
            .toHaveCount(0, { timeout: WAIT_MS });
          await expect(page.locator('.admin-failure'), `${lang}: no failure line`).toHaveCount(0, { timeout: WAIT_MS });
          await expect(page.getByRole('heading', { name: 'Arzi Admin' }), `${lang}: admin heading stays`)
            .toBeVisible({ timeout: WAIT_MS });
        }, WAIT_MS * 6 + 2_000);
      });

      test(`1 open request shows its row and working answer controls (${langNote})`, async ({ page }) => {
        const one = requestEmail(1);
        const fake = await openAdmin(page, {
          lang,
          requests: [{ email: one, askedMs: NOW - 60_000, limit: null, note: 'Need more drafts for an invented matter' }],
        });
        const heading = page.getByRole('heading', { name: 'Requests for more (1)' });
        const row = page.locator('.admin-more-requests__row');
        await step(`${lang}: one row and the count 1 are shown`, async () => {
          await expect(heading, `${lang}: requests heading with count 1`).toBeVisible({ timeout: WAIT_MS });
          await expect(row, `${lang}: exactly one request row`).toHaveCount(1, { timeout: WAIT_MS });
          await expect(row, `${lang}: row shows its address`).toContainText(one, { timeout: WAIT_MS });
          await expect(row, `${lang}: row shows its note`)
            .toContainText('Need more drafts for an invented matter', { timeout: WAIT_MS });
          await expect(row, `${lang}: row shows its usage`).toContainText('2 drafts, $1.00', { timeout: WAIT_MS });
          await expect(page.getByRole('button', { name: `Renew for ${one}` }), `${lang}: Renew button`)
            .toBeVisible({ timeout: WAIT_MS });
          await expect(page.getByRole('button', { name: `Not now for ${one}` }), `${lang}: Not now button`)
            .toBeVisible({ timeout: WAIT_MS });
        }, WAIT_MS * 7 + 2_000);
        await step(`${lang}: Renew opens its question and Cancel closes it`, async () => {
          await page.getByRole('button', { name: `Renew for ${one}` }).click({ timeout: WAIT_MS });
          const dialog = page.getByRole('dialog', { name: `Confirm renew for ${one}` });
          await expect(dialog, `${lang}: renew question`).toBeVisible({ timeout: WAIT_MS });
          await expect(dialog, `${lang}: renew question words`).toContainText(
            `Start a new allowance for ${one} with their saved limits? The current one ends now.`,
            { timeout: WAIT_MS },
          );
          await dialog.getByRole('button', { name: 'Cancel' }).click({ timeout: WAIT_MS });
          await expect(dialog, `${lang}: renew question closed`).toHaveCount(0, { timeout: WAIT_MS });
          expect(fake.callsOf('renew-period'), `${lang}: no renewal sent after Cancel`).toEqual([]);
        }, WAIT_MS * 5 + 2_000);
        await step(`${lang}: Not now answers the request and the row goes`, async () => {
          await page.getByRole('button', { name: `Not now for ${one}` }).click({ timeout: WAIT_MS });
          const dialog = page.getByRole('dialog', { name: `Confirm not now for ${one}` });
          await expect(dialog, `${lang}: not now question`).toBeVisible({ timeout: WAIT_MS });
          await dialog.getByRole('button', { name: 'Yes, not now' }).click({ timeout: WAIT_MS });
          await expect.poll(() => fake.callsOf('close-request').length, {
            timeout: WAIT_MS, message: `${lang}: close-request sent once`,
          }).toBe(1);
          expect(fake.callsOf('close-request')[0], `${lang}: close-request body`).toEqual({
            email: one, idempotencyId: expect.stringMatching(UUID),
          });
          await expect(heading, `${lang}: requests heading gone`).toHaveCount(0, { timeout: WAIT_MS });
          await expect(page.getByText('No requests for more.'), `${lang}: empty answer text after the last answer`)
            .toBeVisible({ timeout: WAIT_MS });
        }, WAIT_MS * 6 + 2_000);
        await step(`${lang}: nothing scrolls sideways`, async () => {
          expect(await sidewaysProblems(page), `${lang}: sideways problems`).toEqual([]);
        });
      });
    }

    test('200 open requests render without sideways scroll and the last row opens', async ({ page }) => {
      const requests: RequestRow[] = Array.from({ length: 200 }, (_, i) => ({
        email: requestEmail(i + 1),
        askedMs: NOW - 60_000 - i * 1_000,
        limit: null,
        note: i % 25 === 0 ? `Please allow more drafts for invented matter ${String(i + 1)}` : '',
      }));
      const fake = await openAdmin(page, { lang: 'en', requests });
      const heading = page.getByRole('heading', { name: 'Requests for more (200)' });
      await step('200: heading, count and rows shown', async () => {
        await expect(heading, 'requests heading with count 200').toBeVisible({ timeout: WAIT_MS });
        await expect(heading, 'requests heading count words')
          .toHaveText('Requests for more (200)', { timeout: WAIT_MS });
        await expect(page.locator('.admin-more-requests__row'), '200 request rows')
          .toHaveCount(200, { timeout: WAIT_MS });
      }, WAIT_MS * 3 + 2_000);
      await step('200: nothing scrolls sideways', async () => {
        expect(await sidewaysProblems(page), 'sideways problems with 200 rows').toEqual([]);
      });
      const lastEmail = requestEmail(200);
      await step('200: scroll to the last row and open its question', async () => {
        const last = page.locator('.admin-more-requests__row').last();
        await last.scrollIntoViewIfNeeded({ timeout: WAIT_MS });
        await expect(last, 'last row shows the 200th address').toContainText(lastEmail, { timeout: WAIT_MS });
        await page.getByRole('button', { name: `Not now for ${lastEmail}` }).click({ timeout: WAIT_MS });
        const dialog = page.getByRole('dialog', { name: `Confirm not now for ${lastEmail}` });
        await expect(dialog, 'last row question opened').toBeVisible({ timeout: WAIT_MS });
      }, WAIT_MS * 4 + 2_000);
      await step('200: answering the last row works and the count becomes 199', async () => {
        const dialog = page.getByRole('dialog', { name: `Confirm not now for ${lastEmail}` });
        await dialog.getByRole('button', { name: 'Yes, not now' }).click({ timeout: WAIT_MS });
        await expect.poll(() => fake.callsOf('close-request').length, {
          timeout: WAIT_MS, message: 'close-request sent once for the last row',
        }).toBe(1);
        expect(fake.callsOf('close-request')[0], 'close-request body for the last row').toEqual({
          email: lastEmail, idempotencyId: expect.stringMatching(UUID),
        });
        await expect(page.getByRole('heading', { name: 'Requests for more (199)' }), 'count after the last answer')
          .toBeVisible({ timeout: WAIT_MS });
        await expect(page.locator('.admin-more-requests__row'), '199 rows left after the answer')
          .toHaveCount(199, { timeout: WAIT_MS });
      }, WAIT_MS * 4 + 2_000);
    });
  });
}
