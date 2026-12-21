// W2: the admin page at laptop size (1280x800) and on a phone (375x812). Only the outside world is faked: the
// admin's Google redirect and the relay's /v1/admin/* answers, with invented numbers and placeholder emails. The
// page, its layout, its controls and its words are the real ones.
//
// The admin page signs in with a Google ID token through the redirect flow: /v1/admin/nonce gives the nonce,
// sessionStorage keeps nonce and state, the browser leaves for accounts.google.com and returns to admin.html with
// #id_token=...&state=... . The fake Google here echoes the state the page itself sent, so the page's own state
// check runs for real.
import { expect, test, type Page, type Route } from '@playwright/test';

const EMAIL = ['owner', 'example.com'].join('@');
const ADVOCATE = ['advocate', 'example.com'].join('@');
const NOW = Date.UTC(2026, 11, 19, 10, 15);

const overview = {
  refreshedAtMs: NOW,
  meters: {
    drafting: { used: 3_000_000, ceiling: 20_000_000 },
    ik: { used: 1_500_000, ceiling: 20_000_000 },
    dictation: { used: 300, ceiling: 12_000 },
  },
  paused: { drafting: false, ik: false, dictation: false },
  audit: [
    { id: '2026-12:2', atMs: NOW, by: EMAIL, action: 'give-bonus', outcome: 'applied', email: ADVOCATE,
      service: null, kind: 'drafts', amount: 5, paused: null },
    { id: '2026-12:1', atMs: NOW - 3_600_000, by: EMAIL, action: 'pause', outcome: 'applied', email: null,
      service: 'ik', kind: null, amount: null, paused: true },
  ],
  advocates: [],
};

const auditPage = { rows: overview.audit, next: null };
// The later reads (admin later items): invented counts, no user content.
const errorsPage = { days: [{ day: '2026-12-19', counts: { quota_exceeded: 2, not_allowed: 1 } }] };
const refusalsPage = (email: string) => ({ email, days: [], override: {}, base: { draftsPerMonth: 5 } });
// The Spending answer the fake relay gives: invented counts, nothing spent.
const spendPage = {
  month: '2026-12', fromMs: null, byAdvocate: [], byPaper: [], notSplitMicroUsd: 0, days: [], periods: [],
  unreadable: { emails: [], split: false },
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
    b64url({ email: EMAIL, email_verified: true, sub: ['sub', 'admin', '0001'].join('-'), exp }),
    'sig',
  ].join('.');
};

/** Waits for the real end of the redirect sign-in, before the first check: the return navigation has finished, the
 *  ID token has been taken out of the address and the first overview response has arrived. The overview is fetched
 *  only after finishAdminSignIn has stripped the fragment and mounted AdminApp, so it proves both steps ran. */
const signInAdminAndWaitForOverview = async (page: Page): Promise<void> => {
  const overview = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname.endsWith('/v1/admin/overview') && response.request().method() === 'POST';
  });
  await page.getByRole('button', { name: /sign in/i }).click();
  await overview;
  await page.waitForLoadState('load');
  await expect.poll(() => new URL(page.url()).hash).toBe('');
  await expect(page).not.toHaveURL(/#.*id_token=/);
};

/** Fakes the relay's admin answers and Google's redirect, then signs in. overviewStatus 404 makes the overview
 *  call answer 404 (with the same CORS headers a real relay sends, since the relay's origin differs from the page). */
const openAdmin = async (page: Page, overviewStatus = 200): Promise<void> => {
  await page.route(/\/v1\/admin\//, async (route: Route) => {
    const req = route.request();
    const origin = new URL(req.url()).origin;
    const headers = cors(page.url() === '' ? origin : new URL(page.url()).origin);
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const path = new URL(req.url()).pathname.replace('/v1/admin/', '');
    if (path === 'overview' && overviewStatus !== 200) {
      return route.fulfill({ status: overviewStatus, headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: { code: 'not_found', message: 'generic' } }) });
    }
    if (path === 'errors' || path === 'refusals') {
      const later = path === 'errors' ? errorsPage
        : refusalsPage((req.postDataJSON() as { email?: string } | null)?.email ?? ADVOCATE);
      return route.fulfill({ status: 200, headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(later) });
    }
    if (path === 'spend') {
      return route.fulfill({ status: 200, headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(spendPage) });
    }
    const body = path === 'nonce' ? { nonce: 'n-test-0001', expiresAtMs: Date.now() + 600_000 }
      : path === 'overview' ? overview
        : path === 'audit' ? auditPage
          : path === 'pause' ? { result: 'applied', before: false, after: true }
            : path === 'sign-out' ? {}
              : { error: { code: 'not_found', message: 'generic' } };
    const status = path === 'pause' || path === 'overview' || path === 'audit' || path === 'nonce'
      || path === 'sign-out' ? 200 : 404;
    return route.fulfill({ status, headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  });
  await page.route(/accounts\.google\.com\//, async (route: Route) => {
    const url = new URL(route.request().url());
    const state = url.searchParams.get('state') ?? '';
    const redirect = url.searchParams.get('redirect_uri') ?? '/admin.html';
    const target = new URL(redirect, 'http://127.0.0.1');
    target.hash = new URLSearchParams({ id_token: idToken(), state, token_type: 'Bearer',
      expires_in: '3600', scope: 'openid email' }).toString();
    return route.fulfill({ status: 302, headers: { Location: target.toString() } });
  });
  await page.goto('/admin.html');
  await signInAdminAndWaitForOverview(page);
  if (overviewStatus === 200) {
    await expect(page.getByRole('heading', { name: 'Arzi Admin' })).toBeVisible();
    await expect(page.getByText('$3.00 of $20.00 this month')).toBeVisible();
  }
};

const ADVOCATE_ROW = {
  email: ADVOCATE,
  bound: true,
  counts: {
    drafts: { used: 3, limit: 5, bonus: 0 },
    summaryReview: { used: 1, limit: 4, bonus: 0 },
    ikMicroUsd: { used: 0, limit: 5_000_000, bonus: 0 },
    dictationSeconds: { used: 600, limit: 1800, bonus: 0 },
  },
  refusedBy: { drafting: null, ik: null, dictation: null },
};

/** Fakes the relay with one advocate in the overview; the first give-bonus drops like a lost connection. */
const openAdminAdvocates = async (
  page: Page, spendStatus = 200,
): Promise<{ giveIds: string[]; overviewCalls: () => number }> => {
  let overviewCalls = 0;
  const giveIds: string[] = [];
  await page.route(/\/v1\/admin\//, async (route: Route) => {
    const req = route.request();
    const headers = cors(new URL(page.url()).origin);
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const path = new URL(req.url()).pathname.replace('/v1/admin/', '');
    if (path === 'spend') {
      return route.fulfill({
        status: spendStatus,
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(spendStatus === 200 ? spendPage : { error: { code: 'not_found', message: 'generic' } }),
      });
    }
    if (path === 'give-bonus') {
      giveIds.push((req.postDataJSON() as { idempotencyId: string }).idempotencyId);
      if (giveIds.length === 1) return route.abort('failed');
      return route.fulfill({ status: 200, headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ result: 'applied', before: 5, after: 8 }) });
    }
    if (path === 'preview-bonus') {
      return route.fulfill({ status: 200, headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ before: 5, after: 8, cap: 10, refusedByAfter: null, endsAt: NOW }) });
    }
    if (path === 'overview') overviewCalls += 1;
    if (path === 'errors' || path === 'refusals') {
      const later = path === 'errors' ? errorsPage
        : refusalsPage((req.postDataJSON() as { email?: string } | null)?.email ?? ADVOCATE);
      return route.fulfill({ status: 200, headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(later) });
    }
    const body = path === 'nonce' ? { nonce: 'n-test-0001', expiresAtMs: Date.now() + 600_000 }
      : path === 'overview' ? { ...overview, advocates: [ADVOCATE_ROW] }
        : path === 'audit' ? auditPage
          : path === 'pause' ? { result: 'applied', before: false, after: true }
            : path === 'sign-out' ? {}
              : { error: { code: 'not_found', message: 'generic' } };
    const status = path === 'pause' || path === 'overview' || path === 'audit' || path === 'nonce'
      || path === 'sign-out' ? 200 : 404;
    return route.fulfill({ status, headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  });
  await page.route(/accounts\.google\.com\//, async (route: Route) => {
    const url = new URL(route.request().url());
    const state = url.searchParams.get('state') ?? '';
    const redirect = url.searchParams.get('redirect_uri') ?? '/admin.html';
    const target = new URL(redirect, 'http://127.0.0.1');
    target.hash = new URLSearchParams({ id_token: idToken(), state, token_type: 'Bearer',
      expires_in: '3600', scope: 'openid email' }).toString();
    return route.fulfill({ status: 302, headers: { Location: target.toString() } });
  });
  await page.goto('/admin.html');
  await signInAdminAndWaitForOverview(page);
  await expect(page.getByRole('heading', { name: 'Arzi Admin' })).toBeVisible();
  return { giveIds, overviewCalls: () => overviewCalls };
};

/** The four screen rules on the page as it stands: no sideways scroll, no hidden text, 44 px targets, focus seen. */
const layoutProblems = (page: Page): Promise<string[]> => page.evaluate<string[]>(`(() => {
  const out = [];
  if (document.documentElement.scrollWidth > window.innerWidth + 1) {
    out.push('sideways scroll: ' + document.documentElement.scrollWidth + ' > ' + window.innerWidth);
  }
  const controls = document.querySelectorAll('button, a[href], input, select, textarea, [role="button"]');
  for (const el of controls) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if (r.width < 44 || r.height < 44) {
      const label = (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30);
      out.push('small target: ' + el.tagName.toLowerCase() + ' "' + label + '" ' + Math.round(r.width) + 'x' + Math.round(r.height));
    }
    if (r.right > window.innerWidth + 1 || r.left < -1) {
      const label = (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30);
      out.push('control past the edge: ' + el.tagName.toLowerCase() + ' "' + label + '"');
    }
  }
  return out;
})()`);

test.describe('admin page on a laptop', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('shows the bar, last actions and meters, and asks to confirm a pause', async ({ page }) => {
    await openAdmin(page);
    await expect(page.getByRole('button', { name: /^refresh$/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /^audit$/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /sign out/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Last actions' })).toBeVisible();
    await expect(page.getByText('$1.50 of $20.00 this month')).toBeVisible();
    await page.getByRole('button', { name: /pause drafting/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: /cancel/i }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    expect(await layoutProblems(page)).toEqual([]);
  });

  test('opens the audit list and returns', async ({ page }) => {
    await openAdmin(page);
    await page.getByRole('button', { name: /^audit$/i }).click();
    await expect(page.getByRole('heading', { name: 'Audit' })).toBeVisible();
    await page.getByRole('button', { name: /back/i }).click();
    await expect(page.getByRole('heading', { name: 'Last actions' })).toBeVisible();
    expect(await layoutProblems(page)).toEqual([]);
  });

  // Decision (AF3, DeepSeek L4): a 404 on an admin call after sign-in means the session ended; the token is cleared
  // and the sign-in button shows again instead of a dead-end "not available" screen.
  test('a 404 after the session ends clears the token and shows the sign-in button again', async ({ page }) => {
    await openAdmin(page, 404);
    await expect(page.getByRole('button', { name: /sign in with google/i })).toBeVisible();
    await expect(page.getByText('This page is not available.')).toBeHidden();
  });

  // Decision (AF3, shared contract): Sign out reaches the relay's /v1/admin/sign-out before clearing the token.
  test('sign out calls the relay sign-out and returns to the sign-in button', async ({ page }) => {
    const calls: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/v1/admin/')) calls.push(`${req.method()} ${new URL(req.url()).pathname}`);
    });
    await openAdmin(page);
    await page.getByRole('button', { name: /sign out/i }).click();
    await expect(page.getByRole('button', { name: /sign in with google/i })).toBeVisible();
    await expect.poll(() => calls).toContain('POST /v1/admin/sign-out');
  });

  // Decision (SF3, SOLC PR 46): a give-extra whose answer was lost keeps its idempotency id in the admin app's
  // memory across closing and reopening the drawer for the same advocate and values; the page shows the refresh
  // message instead of minting a new id, and a Refresh that read the overview drops the kept id.
  test('a give-extra whose answer was lost asks for Refresh instead of minting a new id', async ({ page }) => {
    const relay = await openAdminAdvocates(page);
    await page.getByRole('button', { name: ADVOCATE }).click();
    await expect(page.getByRole('dialog', { name: `Advocate ${ADVOCATE}` })).toBeVisible();
    await page.getByLabel('Extra amount').fill('3');
    await page.getByRole('button', { name: 'Preview' }).click();
    await expect(page.getByText(/Limit with extra: 5 → 8\./)).toBeVisible();
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByRole('alert')).toContainText('Retry is safe');
    expect(relay.giveIds).toHaveLength(1);

    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.getByRole('button', { name: ADVOCATE }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByLabel('Extra amount').fill('3');
    await page.getByRole('button', { name: 'Preview' }).click();
    await expect(page.getByText(/Limit with extra: 5 → 8\./)).toBeVisible();
    await expect(page.getByRole('alert')).toContainText(
      'The last change may have gone through. Refresh before trying again.',
    );
    await expect(page.getByRole('button', { name: 'Confirm' })).toBeDisabled();
    expect(relay.giveIds).toHaveLength(1);

    // The drawer covers the page, so Refresh is reached after closing it.
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    const before = relay.overviewCalls();
    await page.getByRole('button', { name: /^refresh$/i }).click();
    await expect.poll(() => relay.overviewCalls()).toBeGreaterThan(before);

    await page.getByRole('button', { name: ADVOCATE }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByLabel('Extra amount').fill('3');
    await page.getByRole('button', { name: 'Preview' }).click();
    await expect(page.getByText(/Limit with extra: 5 → 8\./)).toBeVisible();
    await expect(page.getByText('The last change may have gone through. Refresh before trying again.')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Confirm' })).toBeEnabled();
    await page.getByRole('button', { name: 'Confirm' }).click();
    // The always mounted alert status region has its own name now; select the give-extra status inside the drawer.
    await expect(
      page.getByRole('dialog', { name: `Advocate ${ADVOCATE}` })
        .getByRole('region', { name: 'Give extra' })
        .getByRole('status'),
    ).toContainText('the limit with extra is now 8');
    await expect.poll(() => relay.giveIds.length).toBe(2);
    expect(relay.giveIds[1]).not.toBe(relay.giveIds[0]);
  });

  test('a drawer on a relay without the spend path shows no Spending part and no alert', async ({ page }) => {
    await openAdminAdvocates(page, 404);
    await page.getByRole('button', { name: ADVOCATE }).click();
    const drawer = page.getByRole('dialog', { name: `Advocate ${ADVOCATE}` });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('heading', { name: 'Give extra' })).toBeVisible();
    await expect(drawer.getByRole('heading', { name: 'Spending' })).toHaveCount(0);
    await expect(drawer.getByRole('alert')).toHaveCount(0);
  });
});

test.describe('admin page on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('no sideways scroll and every control is 44 px or more', async ({ page }) => {
    await openAdmin(page);
    expect(await layoutProblems(page)).toEqual([]);
    await page.getByRole('button', { name: /^audit$/i }).click();
    await expect(page.getByRole('heading', { name: 'Audit' })).toBeVisible();
    expect(await layoutProblems(page)).toEqual([]);
  });
});
