// PLAN3 3a: the admin page's drafting-allowance controls in a real browser: renew from the period card, change a
// cap, back to the default, reset a counter, renew from the requests list, and the phone widths (360 and 390 px)
// with the drawer open: nothing scrolls sideways. Only the relay and Google's redirect are faked; the page, its
// controls and its words are the real ones. All names, numbers and facts are invented.
import { expect, test, type Page, type Route } from '@playwright/test';

const EMAIL = ['owner', 'example.com'].join('@');
const ADVOCATE = ['advocate', 'example.com'].join('@');
const ASKER = ['asker', 'advocate'].join('-') + '@' + 'example.com';
const NOW = Date.UTC(2030, 0, 15, 10, 15);
const UUID = /^[0-9a-f-]{36}$/;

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

interface FakeState {
  plan: PeriodPlan;
  period: PeriodView;
  ownPlan: Partial<PeriodPlan>;
  override: Record<string, number>;
  requests: Array<{ email: string; askedMs: number; limit: null; note: string }>;
}

interface Fake {
  state: FakeState;
  callsOf(path: string): Array<Record<string, unknown>>;
}

/** Fakes the relay's admin answers and Google's redirect, then signs in. Invented numbers only. */
const openAdmin = async (page: Page): Promise<Fake> => {
  const state: FakeState = {
    plan: { ...PLAN },
    period: { ...PERIOD },
    ownPlan: {},
    override: {},
    requests: [{ email: ASKER, askedMs: NOW - 60_000, limit: null, note: 'Need more drafts this month' }],
  };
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
        advocates: [{ ...ADVOCATE_ROW }],
      });
    }
    if (path === 'audit') return answer(200, { rows: [], next: null });
    if (path === 'errors') return answer(200, { days: [], announcement: null });
    if (path === 'refusals') {
      return answer(200, {
        email: String(body['email'] ?? ADVOCATE), days: [], override: { ...state.override },
        base: { draftsPerMonth: 10 }, overrideMaxFactor: 4, overrideAccountsMax: 25,
      });
    }
    if (path === 'set-override') {
      const incoming = (body['override'] ?? {}) as Record<string, number>;
      const before = { ...state.override };
      state.override = { ...incoming };
      return answer(200, { result: 'applied', before, after: { ...state.override } });
    }
    if (path === 'spend') {
      return answer(200, {
        month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [],
        unreadable: { emails: [], split: false }, notSplitMicroUsd: 0, days: [], defaults: PLAN, ruleOn: false,
        periods: [{
          email: ADVOCATE, period: state.period, outsideMicroUsd: 0, averagePerDraftMicroUsd: 450_000,
          draftsPer25: { tooEarly: true, drafts: 2 }, daysSince: 7, papers: [], ownPlan: { ...state.ownPlan },
        }],
      });
    }
    if (path === 'period-history') {
      return answer(200, { email: String(body['email'] ?? ADVOCATE), periods: [PAST] });
    }
    if (path === 'more-requests') return answer(200, { rows: state.requests.map((row) => ({ ...row })) });
    if (path === 'renew-period') {
      const email = String(body['email'] ?? '');
      const before = state.period;
      state.period = { ...state.period, n: state.period.n + 1, startMs: Date.UTC(2030, 1, 1), spentMicroUsd: 0, drafts: 0 };
      state.requests = state.requests.filter((row) => row.email !== email);
      return answer(200, { result: 'applied', before, after: state.period });
    }
    if (path === 'set-advocate-plan') {
      const change = (body['change'] ?? {}) as Record<string, unknown>;
      const before = { ...state.plan };
      for (const [key, value] of Object.entries(change)) {
        if (!(key in state.plan)) continue;
        if (value === null) delete (state.ownPlan as Record<string, unknown>)[key];
        else (state.ownPlan as Record<string, unknown>)[key] = value;
        (state.plan as unknown as Record<string, unknown>)[key] = value;
      }
      state.period = { ...state.period, plan: { ...state.plan } };
      return answer(200, { result: 'applied', before, after: { ...state.ownPlan } });
    }
    if (path === 'reset-counter') {
      return answer(200, { result: 'applied', before: 3, after: 0 });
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

  await page.goto('/admin.html');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page.getByRole('heading', { name: 'Arzi Admin' })).toBeVisible();
  await expect(page.locator('.admin-meter').first()).toBeVisible();
  return {
    state,
    callsOf: (path: string) => calls.filter((call) => call.path === path).map((call) => call.body),
  };
};

const openDrawer = async (page: Page): Promise<ReturnType<Page['getByRole']>> => {
  await page.getByRole('button', { name: ADVOCATE, exact: true }).click();
  const drawer = page.getByRole('dialog', { name: `Advocate ${ADVOCATE}` });
  await expect(drawer).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Drafting allowance' })).toBeVisible();
  return drawer;
};

/** True when nothing scrolls sideways at this viewport. Returns the failures (empty when clean). */
const sidewaysProblems = (page: Page): Promise<string[]> => page.evaluate<string[]>(`(() => {
  const out = [];
  if (document.documentElement.scrollWidth > window.innerWidth + 1) {
    out.push('sideways scroll: ' + document.documentElement.scrollWidth + ' > ' + window.innerWidth);
  }
  for (const el of document.querySelectorAll('.admin-drawer *, .admin-section *')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if (r.right > window.innerWidth + 1 || r.left < -1) {
      out.push('past the edge: ' + el.tagName + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
      break;
    }
  }
  return out;
})()`);

test.describe('admin page: drafting allowance wiring', () => {
  test('changes a cap, goes back to the default and resets a counter', async ({ page }) => {
    const fake = await openAdmin(page);
    await openDrawer(page);

    const caps = page.locator('.caps-form');
    const drafts = caps.getByLabel('Drafts in one day (India time)');
    await drafts.fill('7');
    await caps.getByRole('button', { name: 'Save' }).click();
    const confirm = page.getByRole('dialog', { name: 'Confirm safety limits' });
    await expect(confirm).toContainText('Save these changes for advocate@example.com?');
    await confirm.getByRole('button', { name: 'Yes, save these changes' }).click();
    await expect.poll(() => fake.callsOf('set-advocate-plan').length).toBe(1);
    expect(fake.callsOf('set-advocate-plan')[0]).toEqual({
      email: ADVOCATE, change: { draftsPerDay: 7 }, idempotencyId: expect.stringMatching(UUID),
    });

    // The saved cap is this advocate's own (its `after` names draftsPerDay), so Back to the default shows on it.
    const back = caps.locator('.caps-field').filter({ hasText: 'Drafts in one day (India time)' })
      .getByRole('button', { name: 'Back to the default' });
    await expect(back).toBeVisible();
    await back.click();
    await expect.poll(() => fake.callsOf('set-advocate-plan').length).toBe(2);
    expect(fake.callsOf('set-advocate-plan')[1]).toEqual({
      email: ADVOCATE, change: { draftsPerDay: null }, idempotencyId: expect.stringMatching(UUID),
    });

    const reset = page.locator('.reset-counter');
    await reset.getByRole('radio', { name: /^Drafts in one day/ }).check();
    await reset.getByRole('button', { name: 'Reset counter' }).click();
    const resetDialog = page.getByRole('dialog', { name: 'Confirm reset counter' });
    await expect(resetDialog).toContainText(`Set Drafts in one day of ${ADVOCATE} back to zero?`);
    await resetDialog.getByRole('button', { name: 'Yes, reset' }).click();
    await expect.poll(() => fake.callsOf('reset-counter').length).toBe(1);
    expect(fake.callsOf('reset-counter')[0]).toEqual({
      email: ADVOCATE, counter: 'day_drafts', idempotencyId: expect.stringMatching(UUID),
    });
    await expect(reset.getByText('Drafts in one day is back to zero.')).toBeVisible();
  });

  test('saves 0 as no limit after asking once in plain words naming the limit', async ({ page }) => {
    const fake = await openAdmin(page);
    await openDrawer(page);
    const caps = page.locator('.caps-form');
    const hour = caps.getByLabel('Dollars in one hour');
    await hour.fill('0');
    await expect(caps.locator('.caps-nolimit')).toHaveText('No limit');
    await caps.getByRole('button', { name: 'Save' }).click();
    const confirm = page.getByRole('dialog', { name: 'Confirm safety limits' });
    await expect(confirm).toContainText('Dollars in one hour will have no limit.');
    await confirm.getByRole('button', { name: 'Yes, save these changes' }).click();
    await expect.poll(() => fake.callsOf('set-advocate-plan').length).toBe(1);
    expect(fake.callsOf('set-advocate-plan')[0]).toEqual({
      email: ADVOCATE, change: { perHourMicroUsd: 0 }, idempotencyId: expect.stringMatching(UUID),
    });
  });

  test('renews from the period card without saving the values', async ({ page }) => {
    const fake = await openAdmin(page);
    await openDrawer(page);
    const card = page.locator('.period-card');
    await card.getByRole('button', { name: 'Renew', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Confirm renewal' });
    await expect(dialog).toContainText(`Start a new allowance for ${ADVOCATE} with their saved limits? The current one has 100 drafts`);
    await dialog.getByRole('button', { name: 'Renew', exact: true }).click();

    await expect.poll(() => fake.callsOf('renew-period').length).toBe(1);
    const body = fake.callsOf('renew-period')[0] as Record<string, unknown>;
    // Plain Renew sends no explicit plan, so the relay keeps the advocate's own saved caps.
    expect(body).toEqual({
      email: ADVOCATE,
      idempotencyId: expect.stringMatching(UUID),
      seenN: 1,
    });
    expect(body).not.toHaveProperty('plan');
    expect(body).not.toHaveProperty('save');
  });

  test('Escape closes an open question but not the drawer, and a 404 renewal says nothing was changed', async ({ page }) => {
    await openAdmin(page);
    await openDrawer(page);
    const reset = page.locator('.reset-counter');
    await reset.getByRole('radio', { name: /^Drafts in one day/ }).check();
    const ask = reset.getByRole('button', { name: 'Reset counter' });
    await ask.click();
    const resetDialog = page.getByRole('dialog', { name: 'Confirm reset counter' });
    await expect(resetDialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(resetDialog).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: `Advocate ${ADVOCATE}` })).toBeVisible();
    await expect(ask).toBeFocused();

    await page.route('**/v1/admin/renew-period', (route: Route) => route.fulfill({
      status: 404,
      headers: { ...cors(new URL(page.url()).origin), 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: { code: 'not_found', message: 'generic' } }),
    }));
    const card = page.locator('.period-card');
    await card.getByRole('button', { name: 'Renew', exact: true }).click();
    await page.getByRole('dialog', { name: 'Confirm renewal' })
      .getByRole('button', { name: 'Renew', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'This page is not available. Nothing was changed.' }))
      .toBeVisible();
    await expect(card).toBeVisible();
  });

  test('renews from the requests list and the row is gone', async ({ page }) => {
    const fake = await openAdmin(page);
    await expect(page.getByRole('heading', { name: 'Requests for more (1)' })).toBeVisible();
    await page.getByRole('button', { name: `Renew for ${ASKER}` }).click();
    const dialog = page.getByRole('dialog', { name: `Confirm renew for ${ASKER}` });
    await expect(dialog).toContainText(
      `Start a new allowance for ${ASKER} with their saved limits? The current one ends now.`,
    );
    await dialog.getByRole('button', { name: 'Yes, renew' }).click();

    await expect.poll(() => fake.callsOf('renew-period').length).toBe(1);
    expect(fake.callsOf('renew-period')[0]).toEqual({
      email: ASKER, idempotencyId: expect.stringMatching(UUID), seenN: 0,
    });
    await expect(page.getByRole('heading', { name: /Requests for more/ })).toHaveCount(0);
  });

  test('shows the honest monthly line and one raise button, confirms and raises the monthly limit', async ({ page }) => {
    const fake = await openAdmin(page);
    await openDrawer(page);
    await expect(page.getByText('Only counted for now. This limit stops nobody. New drafts stop at the monthly limit, which is 10.'))
      .toBeVisible();
    await page.getByLabel('Drafts in one day (India time)').fill('40');
    await page.getByRole('button', { name: 'Raise the monthly limit to 40' }).click();
    const dialog = page.getByRole('dialog', { name: 'Confirm monthly limit' });
    await expect(dialog).toContainText('Drafts a month: 10 → 40');
    await expect(dialog).toContainText('The monthly limit stays at 40 every month until you change it.');
    await dialog.getByRole('button', { name: 'Yes, raise it' }).click();
    await expect.poll(() => fake.callsOf('set-override').length).toBe(1);
    expect(fake.callsOf('set-override')[0]).toEqual({
      email: ADVOCATE, override: { draftsPerMonth: 40 }, idempotencyId: expect.stringMatching(UUID),
    });
    await expect(page.getByText('Only counted for now. This limit stops nobody. New drafts stop at the monthly limit, which is 40.'))
      .toBeVisible();
    await expect(page.getByRole('button', { name: 'Raise the monthly limit to 40' })).toHaveCount(0);
  });
});

for (const width of [360, 390]) {
  test.describe(`admin page with the drawer open at ${width}px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test('nothing scrolls sideways', async ({ page }) => {
      await openAdmin(page);
      await openDrawer(page);
      await page.getByLabel('Drafts in one day (India time)').fill('40');
      await expect(page.getByRole('button', { name: 'Raise the monthly limit to 40' })).toBeVisible();
      expect(await sidewaysProblems(page)).toEqual([]);
    });
  });
}
