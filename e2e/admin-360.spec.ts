// The admin page at 360 px wide, read in English and in Hindi, with long invented addresses and large figures.
// Checks: no sideways scroll on the main list, the open advocate drawer and the Spending section shown; every
// control in the drawer is reachable by Tab in DOM order with a visible focus ring (:focus-visible outline or box
// shadow); text controls are at least 44 px tall as touch targets (height is the measure, as admin-phone.spec.ts;
// the checkbox and radio are measured by their label). Only the admin's Google redirect and the relay's /v1/admin/*
// answers are faked; the page, its CSS, its controls and its words are the real ones. All names, addresses, numbers
// and facts are invented.
// Every action and wait is bounded and names its step and language; no test timeout is raised.
import { expect, test, type Page, type Route } from '@playwright/test';

type Lang = 'en' | 'hi';
const EMAIL = ['owner', 'example.com'].join('@');
const LONG_LOCAL = ['advocate', 'with', 'a', 'long', 'address', 'alpha', 'beta', 'gamma', 'delta'].join('.');
const LONG_DOMAIN = ['long', 'mailbox', 'example', 'com'].join('.');
const ADVOCATE = `${LONG_LOCAL}.one@${LONG_DOMAIN}`;
const ASKER = `${LONG_LOCAL}.two@${LONG_DOMAIN}`;
const THIRD = `${LONG_LOCAL}.three@${LONG_DOMAIN}`;
const NOW = Date.UTC(2030, 0, 15, 10, 15);

const WAIT = 10_000;
const ACT = 15_000;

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
  microUsd: 987_654_321_000, drafts: 1_000, days: 365,
  perDocumentMicroUsd: 12_345_678, perHourMicroUsd: 98_765_432, perDayMicroUsd: 876_543_210,
  draftsPerDay: 1_000, autoRenew: false,
};

const PERIOD: PeriodView = {
  n: 12, startMs: Date.UTC(2029, 11, 20), endsMs: Date.UTC(2030, 11, 20), enforced: false, plan: PLAN,
  spentMicroUsd: 876_543_210_000, settledMicroUsd: 765_432_100_000, calls: 123_456, drafts: 9_876, usedDays: 345,
  endedMs: null, endedBy: null,
};

const PAST_A: PeriodView = {
  ...PERIOD, n: 11, endedMs: Date.UTC(2029, 11, 19), endedBy: 'renewed', drafts: 111_222,
  spentMicroUsd: 987_654_321_000, settledMicroUsd: 876_543_210_000, calls: 987_654, usedDays: 364,
};
const PAST_B: PeriodView = {
  ...PERIOD, n: 10, endedMs: Date.UTC(2029, 10, 19), endedBy: 'dollars', drafts: 7_654_321,
  spentMicroUsd: 12_345_678_901_000, settledMicroUsd: 11_111_111_111_000, calls: 7_654_321, usedDays: 100,
};

const LIMIT_INFO = {
  default: 987_654_321_000, stored: null, min: 3_000_000, max: 9_876_543_210_000,
  ownerAmount: null, microUsdPerRupee: null, perAccount: null,
};
const DICTATION_INFO = {
  default: 98_765_432, stored: null, min: 300, max: 987_654_321,
  ownerAmount: null, microUsdPerRupee: null, perAccount: 123_456,
};
const IK_INFO = {
  default: 876_543_210_000, stored: null, min: 1_500_000, max: 9_876_543_210_000,
  ownerAmount: 5_000_000, microUsdPerRupee: 12_000, perAccount: 5_000_000,
};

const ADVOCATE_ROW = {
  email: ADVOCATE,
  bound: true,
  counts: {
    drafts: { used: 12_345, limit: 543_210, bonus: 1_234 },
    summaryReview: { used: 9_876, limit: 12_345, bonus: 0 },
    ikMicroUsd: { used: 987_654_321, limit: 9_876_543_210, bonus: 0 },
    dictationSeconds: { used: 45_678, limit: 98_765, bonus: 0 },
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

const spendPeriod = (email: string, period: PeriodView) => ({
  email, period, outsideMicroUsd: 765_432_100_000, averagePerDraftMicroUsd: 12_345_678,
  draftsPer25: { tooEarly: false, drafts: 98_765, value: 16.7 }, daysSince: 345,
  papers: [
    { paper: 'petition', calls: 123_456, microUsd: 765_432_100_000, drafts: 6_543 },
    { paper: 'summary', calls: 98_765, microUsd: 111_111_110_000, drafts: 3_333 },
  ],
  ownPlan: {},
});

/** Fakes the relay's admin answers and Google's redirect, sets the interface language, then signs in. */
const openAdmin = async (page: Page, lang: Lang): Promise<void> => {
  await page.addInitScript(`try { localStorage.setItem('arzi.uiLang', ${JSON.stringify(lang)}); } catch {}`);
  await page.route(/\/v1\/admin\//, async (route: Route) => {
    const req = route.request();
    const headers = cors(new URL(page.url()).origin);
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const path = new URL(req.url()).pathname.replace('/v1/admin/', '');
    const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
    const answer = (status: number, value: unknown): Promise<void> => route.fulfill({
      status, headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(value),
    });

    if (path === 'nonce') return answer(200, { nonce: 'n-test-0001', expiresAtMs: Date.now() + 600_000 });
    if (path === 'overview') {
      return answer(200, {
        refreshedAtMs: NOW,
        meters: {
          drafting: { used: 876_543_210, ceiling: 987_654_321_000, limit: { ...LIMIT_INFO } },
          ik: { used: 765_432_100, ceiling: 876_543_210_000, limit: { ...IK_INFO } },
          dictation: { used: 45_678, ceiling: 98_765_432, limit: { ...DICTATION_INFO } },
        },
        paused: { drafting: false, ik: false, dictation: false },
        pausedAll: false,
        audit: [],
        advocates: [
          { ...ADVOCATE_ROW },
          { ...ADVOCATE_ROW, email: ASKER, counts: { ...ADVOCATE_ROW.counts, drafts: { used: 1, limit: 5, bonus: 0 } } },
        ],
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
      return answer(200, {
        month: '2030-01', fromMs: null,
        byAdvocate: [
          { email: ADVOCATE, calls: 123_456, microUsd: 876_543_210_000, ikMicroUsd: 98_765_432_100 },
          { email: THIRD, calls: 98_765, microUsd: 765_432_100_000, ikMicroUsd: 0 },
        ],
        byPaper: [
          { paper: 'petition', calls: 123_456, microUsd: 765_432_100_000 },
          { paper: 'summary', calls: 98_765, microUsd: 111_111_110_000 },
        ],
        unreadable: { emails: [], split: false }, notSplitMicroUsd: 98_765_432,
        days: [
          { day: '2030-01-14', microUsd: 98_765_432_100 },
          { day: '2030-01-15', microUsd: 87_654_321_100 },
        ],
        defaults: PLAN,
        periods: [
          spendPeriod(ADVOCATE, PERIOD),
          spendPeriod(ASKER, { ...PERIOD, n: 3, drafts: 4_321 }),
          spendPeriod(THIRD, { ...PERIOD, n: 2, drafts: 2_109 }),
        ],
        ruleOn: true,
        limitHits: [
          { email: ADVOCATE, limit: 'period_dollars', count: 12_345, lastMs: NOW - 60_000, dry: false },
        ],
      });
    }
    if (path === 'period-history') {
      return answer(200, { email: String(body['email'] ?? ADVOCATE), periods: [PAST_A, PAST_B] });
    }
    if (path === 'more-requests') {
      return answer(200, {
        rows: [{
          email: ASKER, askedMs: NOW - 60_000, limit: null,
          note: 'Please allow more drafts for an invented matter with twelve hearings this month',
        }],
      });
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

  await page.goto('/admin.html', { timeout: ACT });
  const signIn = page.getByRole('button', { name: /sign in/i });
  await expect(signIn, `${lang} / sign in button shown`).toBeVisible({ timeout: WAIT });
  await signIn.click({ timeout: ACT });
  await expect(page.getByRole('heading', { name: 'Arzi Admin' }), `${lang} / admin heading shown`)
    .toBeVisible({ timeout: WAIT });
  await expect(page.locator('.admin-meter').first(), `${lang} / first meter shown`).toBeVisible({ timeout: WAIT });
};

/** Problems with sideways scroll on the document at the current state. Empty when clean. */
const sidewaysProblems = (page: Page): Promise<string[]> => page.evaluate<string[]>(`(() => {
  const out = [];
  const d = document.documentElement;
  if (d.scrollWidth > d.clientWidth) {
    out.push('sideways scroll: scrollWidth ' + d.scrollWidth + ' > clientWidth ' + d.clientWidth);
  }
  return out;
})()`);

/** Opens the advocate's drawer by click and waits until its sections have loaded. */
const openDrawer = async (page: Page, lang: Lang) => {
  const row = page.getByRole('button', { name: ADVOCATE, exact: true });
  await expect(row, `${lang} / advocate row shown`).toBeVisible({ timeout: WAIT });
  await row.click({ timeout: ACT });
  const drawer = page.getByRole('dialog', { name: `Advocate ${ADVOCATE}` });
  await expect(drawer, `${lang} / advocate drawer open`).toBeVisible({ timeout: WAIT });
  for (const heading of ['Monthly counters', 'Spending', 'Drafting allowance', 'Past allowances',
    "Safety limits", 'Reset a counter', 'Advocate note', 'Give extra', 'Remove access', "This advocate's own limits"]) {
    await expect(drawer.getByRole('heading', { name: heading, exact: true }),
      `${lang} / drawer heading "${heading}" shown`).toBeVisible({ timeout: WAIT });
  }
  return drawer;
};

/** Enumerates the drawer's tabbable elements in DOM order and describes the focused one. Browser string code. */
const FOCUSABLE_JS = `((root) => {
  const els = [...root.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')];
  const radios = new Map();
  const out = [];
  for (const el of els) {
    if (el.disabled) continue;
    if (el.tagName === 'INPUT' && el.type === 'hidden') continue;
    if (el.getAttribute('tabindex') === '-1') continue;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (cs.display === 'none' || cs.visibility === 'hidden' || r.width <= 0 || r.height <= 0) continue;
    if (el.matches('input[type="radio"]')) {
      const group = el.name || '__one';
      if (!radios.has(group)) radios.set(group, []);
      radios.get(group).push(el);
      continue;
    }
    out.push(el);
  }
  for (const group of radios.values()) {
    const pick = group.find((e) => e.checked) || group[0];
    if (pick !== undefined) out.push(pick);
  }
  out.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) ? -1 : 1);
  return out;
})`;

interface FocusStop {
  inDrawer: boolean;
  index: number;
  total: number;
  tag: string;
  name: string;
  focusVisible: boolean;
  ring: boolean;
  onScreen: boolean;
}

/** Reads the current focus: its index among the drawer's tabbable elements, its ring and whether it is on screen. */
const readFocus = (page: Page): Promise<FocusStop> => page.evaluate<FocusStop>(`(() => {
  const root = document.querySelector('.admin-drawer');
  const active = document.activeElement;
  const base = { inDrawer: false, index: -1, total: 0, tag: '', name: '', focusVisible: false, ring: false, onScreen: false };
  if (root === null || active === null) return base;
  const list = ${FOCUSABLE_JS}(root);
  const index = list.indexOf(active);
  const css = getComputedStyle(active);
  const r = active.getBoundingClientRect();
  const labelIds = (active.getAttribute('aria-labelledby') || '').trim();
  const labelledBy = labelIds === '' ? '' : labelIds.split(' ').filter((id) => id !== '').map((id) => {
    const node = document.getElementById(id);
    return node === null ? '' : (node.textContent || '');
  }).join(' ');
  const labelFor = active.id === '' ? null : document.querySelector('label[for="' + CSS.escape(active.id) + '"]');
  const wrapLabel = active.closest('label');
  const name = (active.getAttribute('aria-label') || labelledBy
    || (labelFor === null ? '' : (labelFor.textContent || ''))
    || (wrapLabel === null ? '' : (wrapLabel.textContent || '')) || active.textContent || '').trim().slice(0, 50);
  const outline = css.outlineStyle !== 'none' && css.outlineWidth !== '0px' && css.outlineWidth !== '';
  const ring = outline || (css.boxShadow !== '' && css.boxShadow !== 'none');
  const onScreen = r.top >= -1 && r.left >= -1 && r.bottom <= window.innerHeight + 1 && r.right <= window.innerWidth + 1;
  return {
    inDrawer: index !== -1, index: index, total: list.length,
    tag: active.tagName.toLowerCase(), name: name,
    focusVisible: active.matches(':focus-visible'), ring: ring, onScreen: onScreen,
  };
})()`);

/** Text and other touch controls inside the drawer that are less than 44 px tall (checkbox/radio by their label). */
const smallTargetProblems = (page: Page): Promise<string[]> => page.evaluate<string[]>(`(() => {
  const out = [];
  const root = document.querySelector('.admin-drawer');
  if (root === null) return ['no open drawer'];
  const selector = 'button, a[href], input, select, textarea, [role="button"], [role="link"]';
  for (const el of root.querySelectorAll(selector)) {
    if (el.matches('input[type="hidden"]')) continue;
    const r0 = el.getBoundingClientRect();
    if (r0.width <= 0 && r0.height <= 0) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    let measured = el;
    if (el.matches('input[type="checkbox"], input[type="radio"]')) {
      measured = el.closest('label') || el.parentElement || el;
    }
    const r = measured.getBoundingClientRect();
    if (r.width <= 0 && r.height <= 0) continue;
    // Height alone decides: a control that is wide but shorter than 44 px is still a short touch target.
    if (r.height < 43.5) {
      const t = (el.getAttribute('aria-label') || el.textContent || el.value || '').trim().slice(0, 30);
      const name = el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(/\\s+/).join('.') : '');
      out.push('short target: ' + name + ' "' + t + '" ' + Math.round(r.width) + 'x' + Math.round(r.height));
    }
  }
  return out;
})()`);

/** Opens the drawer and checks sideways scroll and touch-target size. */
const checkDrawerLayout = async (page: Page, lang: Lang, state: string): Promise<void> => {
  const problems = [
    ...(await sidewaysProblems(page)).map((p) => `${state}: ${p}`),
    ...(await smallTargetProblems(page)).map((p) => `${state}: ${p}`),
  ];
  expect(problems, `${lang} / ${state}`).toEqual([]);
};

for (const lang of ['en', 'hi'] as const) {
  test.describe(`admin page at 360px (${lang})`, () => {
    test.use({ viewport: { width: 360, height: 800 } });

    test('main list, drawer and Spending have no sideways scroll; drawer targets are 44 px tall', async ({ page }) => {
      await openAdmin(page, lang);

      // Main list: the advocate table and the tools above it.
      await expect(page.getByRole('region', { name: 'Advocates', exact: true }),
        `${lang} / advocates section shown`).toBeVisible({ timeout: WAIT });
      expect(await sidewaysProblems(page), `${lang} / main list at 360px`).toEqual([]);

      // The open advocate drawer.
      const drawer = await openDrawer(page, lang);
      expect(await sidewaysProblems(page), `${lang} / open drawer at 360px`).toEqual([]);
      await checkDrawerLayout(page, lang, 'drawer at 360px');

      // The drawer's Spending part, past allowances and safety limits.
      const history = drawer.locator('.ph-history');
      await history.scrollIntoViewIfNeeded({ timeout: ACT });
      await expect(history.locator('.ph-table tbody tr').first(),
        `${lang} / past allowance row shown`).toBeVisible({ timeout: WAIT });
      expect(await sidewaysProblems(page), `${lang} / past allowances at 360px`).toEqual([]);

      const caps = drawer.locator('.caps-form');
      await caps.scrollIntoViewIfNeeded({ timeout: ACT });
      await expect(caps.getByLabel('Drafts in one day (India time)'),
        `${lang} / safety limits draft field shown`).toBeVisible({ timeout: WAIT });
      expect(await sidewaysProblems(page), `${lang} / safety limits at 360px`).toEqual([]);

      // Close the drawer before the Spending section on the main page.
      await drawer.getByRole('button', { name: 'Close' }).click({ timeout: ACT });
      await expect(drawer, `${lang} / drawer closed`).toHaveCount(0, { timeout: WAIT });

      // The Spending section shown on the main list.
      const spending = page.locator('section[aria-label="Spending"]');
      await spending.scrollIntoViewIfNeeded({ timeout: ACT });
      await spending.getByRole('button', { name: 'Show', exact: true }).click({ timeout: ACT });
      await expect(spending.locator('table.admin-spend__table--advocates'),
        `${lang} / Spending advocates table shown`).toBeVisible({ timeout: WAIT });
      await expect(spending.locator('table.admin-spend__table--papers'),
        `${lang} / Spending papers table shown`).toBeVisible({ timeout: WAIT });
      expect(await sidewaysProblems(page), `${lang} / Spending shown at 360px`).toEqual([]);
    });

    test('every drawer control is reachable by Tab in order with a visible focus outline', async ({ page }) => {
      await openAdmin(page, lang);
      await openDrawer(page, lang);
      // Opening the drawer moves focus to its Close button at once (decision in AdvocateDrawer.tsx): no Tab press is
      // needed to enter, so index 0 is the drawer's first control.
      const opened = await readFocus(page);
      expect(opened.inDrawer, `${lang} / focus is inside the open drawer as soon as it opens`).toBe(true);
      expect(opened.index, `${lang} / first drawer Tab stop is its Close button`).toBe(0);
      // The row was opened by a click, so the script focus on Close is not :focus-visible yet: one Tab and Shift+Tab
      // put the keyboard back on Close, where its focus ring shows as for every other Tab stop.
      await page.keyboard.press('Tab');
      await page.keyboard.press('Shift+Tab');
      const start = await readFocus(page);
      expect(start.index, `${lang} / keyboard focus is back on the Close button`).toBe(0);
      expect(start.total, `${lang} / drawer has tabbable controls`).toBeGreaterThan(0);
      const startStop = start;

      // Check the close button itself as the starting stop, then Tab through every control in DOM order.
      const problems: string[] = [];
      if (!startStop.focusVisible) problems.push('close button: focus not :focus-visible');
      if (!startStop.ring) problems.push('close button: no visible outline or box shadow');
      if (!startStop.onScreen) problems.push('close button: focus is outside the viewport');
      // Every control is visited in DOM order; the last stop is the last control in the drawer.
      let expected = startStop.index + 1;
      for (let step = 1; step < startStop.total; step += 1) {
        await page.keyboard.press('Tab');
        const f = await readFocus(page);
        const what = `${f.tag} "${f.name}"`;
        if (!f.inDrawer) {
          problems.push(`Tab stop ${step}: focus left the drawer (${what})`);
          break;
        }
        if (f.index !== expected) {
          problems.push(`Tab stop ${step}: expected control ${expected + 1} of ${f.total}, got ${f.index + 1} (${what})`);
        }
        if (!f.focusVisible) problems.push(`Tab stop ${step} (${what}): focus is not :focus-visible`);
        if (!f.ring) problems.push(`Tab stop ${step} (${what}): outline and box shadow are none`);
        if (!f.onScreen) problems.push(`Tab stop ${step} (${what}): focus is outside the viewport`);
        expected += 1;
      }
      expect(problems, `${lang} / drawer Tab order and focus at 360px`).toEqual([]);
      const last = await readFocus(page);
      expect(last.index, `${lang} / the last Tab stop is the last drawer control`)
        .toBe(startStop.total - 1);
    });

    test('Tab stays inside the open drawer after its last control', async ({ page }) => {
      // The drawer is a modal dialog with aria-modal and a Tab trap (decision in AdvocateDrawer.tsx): from the
      // last control, Tab wraps back to the first control inside the drawer instead of reaching the page behind it.
      await openAdmin(page, lang);
      const drawer = await openDrawer(page, lang);
      await expect(drawer, `${lang} / the drawer is marked aria-modal`).toHaveAttribute('aria-modal', 'true');
      // Opening the drawer moves focus to its Close button at once: no Tab press is needed to enter.
      const firstStop = await readFocus(page);
      expect(firstStop.inDrawer, `${lang} / focus is inside the open drawer as soon as it opens`).toBe(true);
      expect(firstStop.index, `${lang} / first drawer Tab stop is its Close button`).toBe(0);
      expect(firstStop.total, `${lang} / drawer has tabbable controls`).toBeGreaterThan(0);
      // Move to the last control in the drawer, then one more Tab must return to the first control.
      for (let step = 1; step < firstStop.total; step += 1) {
        await page.keyboard.press('Tab');
      }
      const last = await readFocus(page);
      expect(last.inDrawer, `${lang} / last Tab stop is inside the drawer`).toBe(true);
      expect(last.index, `${lang} / the last Tab stop is the last drawer control`)
        .toBe(firstStop.total - 1);
      await page.keyboard.press('Tab');
      const after = await readFocus(page);
      expect(after.inDrawer, `${lang} / focus stays inside the open drawer after its last control`).toBe(true);
      expect(after.index, `${lang} / Tab from the last control returns to the first control inside the drawer`)
        .toBe(0);
      await page.keyboard.press('Shift+Tab');
      const back = await readFocus(page);
      expect(back.inDrawer, `${lang} / Shift+Tab from the first control stays inside the drawer`).toBe(true);
      expect(back.index, `${lang} / Shift+Tab from the first control returns to the last control inside the drawer`)
        .toBe(firstStop.total - 1);
      // Escape closes the drawer and gives the keyboard back to the row button that opened it.
      await page.keyboard.press('Escape');
      await expect(drawer, `${lang} / Escape closes the drawer`).toBeHidden({ timeout: WAIT });
      await expect(page.getByRole('button', { name: ADVOCATE, exact: true }),
        `${lang} / Escape returns focus to the row that opened the drawer`).toBeFocused({ timeout: WAIT });
    });
  });
}
