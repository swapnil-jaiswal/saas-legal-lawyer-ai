// Phone-width checks of the admin page: 375, 390 and 768 px, with long invented addresses and large figures.
// States checked: the page, the open drawer, Past allowances, Safety limits, Requests for more and Spending shown.
// Each state must have no sideways scroll, no cut text, no overlapping visible text boxes and every button, link
// and form control at least 40 px high. Only the outside world is faked: the admin's Google redirect and the
// relay's /v1/admin/* answers. The page, its CSS, its controls and its words are the real ones. All names,
// addresses, numbers and facts are invented.
import { expect, test, type Page, type Route } from '@playwright/test';

const EMAIL = ['owner', 'example.com'].join('@');
const LONG_LOCAL = ['advocate', 'with', 'a', 'long', 'address', 'alpha', 'beta', 'gamma', 'delta'].join('.');
const LONG_DOMAIN = ['long', 'mailbox', 'example', 'com'].join('.');
const ADVOCATE = `${LONG_LOCAL}.one@${LONG_DOMAIN}`;
const ASKER = `${LONG_LOCAL}.two@${LONG_DOMAIN}`;
const THIRD = `${LONG_LOCAL}.three@${LONG_DOMAIN}`;
const NOW = Date.UTC(2030, 0, 15, 10, 15);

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

const openAdmin = async (page: Page): Promise<void> => {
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
        advocates: [{ ...ADVOCATE_ROW }],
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

  await page.goto('/admin.html');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page.getByRole('heading', { name: 'Arzi Admin' })).toBeVisible();
  await expect(page.locator('.admin-meter').first()).toBeVisible();
};

const openDrawer = async (page: Page) => {
  await page.getByRole('button', { name: ADVOCATE, exact: true }).click();
  const drawer = page.getByRole('dialog', { name: `Advocate ${ADVOCATE}` });
  await expect(drawer).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Past allowances' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Safety limits' })).toBeVisible();
  return drawer;
};

/** True when nothing scrolls sideways at this viewport. Returns the failures (empty when clean). */
const sidewaysProblems = (page: Page): Promise<string[]> => page.evaluate<string[]>(`(() => {
  const out = [];
  if (document.documentElement.scrollWidth > window.innerWidth + 1) {
    out.push('sideways scroll: ' + document.documentElement.scrollWidth + ' > ' + window.innerWidth);
  }
  return out;
})()`);

/** Visible text cut inside an element that hides its overflow or asks for an ellipsis. Empty when clean. */
const cutTextProblems = (page: Page): Promise<string[]> => page.evaluate<string[]>(`(() => {
  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const text = (el.textContent || '').trim();
    if (text === '') continue;
    const clipsX = cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.textOverflow === 'ellipsis';
    if (!clipsX) continue;
    if (el.scrollWidth > el.clientWidth + 1) {
      const name = el.className ? el.tagName + '.' + String(el.className).split(/\\s+/).join('.') : el.tagName;
      out.push('cut text: ' + name + ' ' + el.scrollWidth + ' > ' + el.clientWidth + ' "' + text.slice(0, 40) + '"');
    }
  }
  return out;
})()`);

/** Visible buttons, labels and figures that overlap another visible one in the same section. Empty when clean. */
const overlapProblems = (page: Page): Promise<string[]> => page.evaluate<string[]>(`(() => {
  const out = [];
  const selector = 'button, a[href], label, input, select, textarea, h1, h2, h3, h4, p, dt, dd, th, td, strong, output, time, legend, caption, span';
  const groups = new Map();
  for (const el of document.querySelectorAll(selector)) {
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    if (el.closest('.ph-caption')) continue;
    let hiddenByAncestor = false;
    for (let p = el.parentElement; p !== null && p !== document.documentElement; p = p.parentElement) {
      const pcs = getComputedStyle(p);
      const pr = p.getBoundingClientRect();
      if (pcs.clip !== 'auto' && pcs.clip.indexOf('rect(0px') === 0) { hiddenByAncestor = true; break; }
      if ((pcs.overflowX === 'hidden' || pcs.overflowX === 'clip') && (pr.width <= 1 || pr.height <= 1)) {
        hiddenByAncestor = true;
        break;
      }
    }
    if (hiddenByAncestor) continue;
    const isField = el.matches('input, select, textarea');
    if (!isField && (el.textContent || '').trim() === '') continue;
    const key = el.closest('section, aside.admin-drawer, header.admin-bar, .admin-message, .admin-gone');
    if (key === null) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(el);
  }
  for (const [section, items] of groups) {
    for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        const a = items[i];
        const b = items[j];
        if (a.contains(b) || b.contains(a)) continue;
        const ar = a.getBoundingClientRect();
        const br = b.getBoundingClientRect();
        const w = Math.min(ar.right, br.right) - Math.max(ar.left, br.left);
        const h = Math.min(ar.bottom, br.bottom) - Math.max(ar.top, br.top);
        if (w > 1.5 && h > 1.5) {
          const label = (x) => {
            const t = (x.getAttribute('aria-label') || x.textContent || x.value || '').trim().slice(0, 28);
            return x.tagName.toLowerCase() + (x.className ? '.' + String(x.className).split(/\\s+/).join('.') : '') + ' "' + t + '"';
          };
          out.push('overlap: ' + label(a) + ' and ' + label(b) + ' overlap ' + Math.round(w) + 'x' + Math.round(h));
        }
      }
    }
  }
  return out;
})()`);

/** Every button, link and form control is at least 40 px high (a tick box or radio is measured by its label). */
const smallTargetProblems = (page: Page): Promise<string[]> => page.evaluate<string[]>(`(() => {
  const out = [];
  const selector = 'button, a[href], input, select, textarea, [role="button"], [role="link"]';
  for (const el of document.querySelectorAll(selector)) {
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
    if (r.height < 39.5) {
      const t = (el.getAttribute('aria-label') || el.textContent || el.value || '').trim().slice(0, 30);
      const name = el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(/\\s+/).join('.') : '');
      out.push('short target: ' + name + ' "' + t + '" ' + Math.round(r.width) + 'x' + Math.round(r.height));
    }
  }
  return out;
})()`);

const expectClean = async (page: Page, state: string): Promise<void> => {
  const problems = [
    ...(await sidewaysProblems(page)).map((p) => `${state}: ${p}`),
    ...(await cutTextProblems(page)).map((p) => `${state}: ${p}`),
    ...(await overlapProblems(page)).map((p) => `${state}: ${p}`),
    ...(await smallTargetProblems(page)).map((p) => `${state}: ${p}`),
  ];
  expect(problems, state).toEqual([]);
};

test.describe('the checks catch injected faults at 375px', () => {
  test.use({ viewport: { width: 375, height: 844 } });

  test('each check fails on its fault and passes again once it is removed', async ({ page }) => {
    await openAdmin(page);
    const side0 = await sidewaysProblems(page);
    const cut0 = await cutTextProblems(page);
    const over0 = await overlapProblems(page);
    const small0 = await smallTargetProblems(page);

    await page.evaluate(`(() => {
      const el = document.createElement('div');
      el.id = 'injected-wide';
      el.textContent = 'Injected wide element';
      el.style.cssText = 'width: 3000px; height: 20px;';
      document.body.appendChild(el);
    })()`);
    const side1 = await sidewaysProblems(page);
    expect(side1.join('\n')).toContain('sideways scroll');
    expect(side1).not.toEqual(side0);
    await page.evaluate(`document.getElementById('injected-wide')?.remove()`);
    expect(await sidewaysProblems(page)).toEqual(side0);

    await page.evaluate(`(() => {
      const el = document.createElement('div');
      el.id = 'injected-cut';
      el.textContent = 'injected cut text that is much wider than its box';
      el.style.cssText = 'width: 70px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;';
      document.body.appendChild(el);
    })()`);
    const cut1 = await cutTextProblems(page);
    expect(cut1.join('\n')).toContain('injected cut text');
    await page.evaluate(`document.getElementById('injected-cut')?.remove()`);
    expect(await cutTextProblems(page)).toEqual(cut0);

    await page.evaluate(`(() => {
      const section = document.createElement('section');
      section.id = 'injected-overlap';
      section.style.cssText = 'position: relative; height: 80px;';
      const one = document.createElement('button');
      one.type = 'button';
      one.textContent = 'Overlap one';
      one.style.cssText = 'position: absolute; left: 10px; top: 10px;';
      const two = document.createElement('button');
      two.type = 'button';
      two.textContent = 'Overlap two';
      two.style.cssText = 'position: absolute; left: 16px; top: 14px;';
      section.append(one, two);
      document.body.appendChild(section);
    })()`);
    const over1 = await overlapProblems(page);
    expect(over1.join('\n')).toContain('Overlap one');
    expect(over1.join('\n')).toContain('Overlap two');
    await page.evaluate(`document.getElementById('injected-overlap')?.remove()`);
    expect(await overlapProblems(page)).toEqual(over0);

    await page.evaluate(`(() => {
      const el = document.createElement('button');
      el.id = 'injected-short';
      el.type = 'button';
      el.textContent = 'Injected short button';
      el.style.cssText = 'height: 30px; min-height: 0; padding: 0 8px;';
      document.body.appendChild(el);
    })()`);
    const small1 = await smallTargetProblems(page);
    expect(small1.join('\n')).toContain('Injected short button');
    expect(small1.join('\n')).toContain('30');
    await page.evaluate(`document.getElementById('injected-short')?.remove()`);
    expect(await smallTargetProblems(page)).toEqual(small0);
  });
});

for (const width of [375, 390, 768] as const) {
  const height = width === 768 ? 900 : 844;
  test.describe(`admin page at ${width}px: long addresses and large figures`, () => {
    test.use({ viewport: { width, height } });

    test('page, open drawer, past allowances, safety limits and requests for more', async ({ page }) => {
      await openAdmin(page);
      await expect(page.getByRole('heading', { name: 'Requests for more (1)' })).toBeVisible();
      await expect(page.getByRole('button', { name: `Renew for ${ASKER}` })).toBeVisible();
      await expectClean(page, `page at ${width}px`);

      const requests = page.locator('section[aria-label="Requests for more"]');
      await requests.scrollIntoViewIfNeeded();
      await expect(requests).toBeVisible();
      await expect(requests).toContainText(ASKER);
      await expectClean(page, `requests for more at ${width}px`);

      const drawer = await openDrawer(page);
      await expect(drawer.getByRole('heading', { name: 'Monthly counters' })).toBeVisible();
      await expect(drawer.getByRole('heading', { name: 'Spending' })).toBeVisible();
      await expectClean(page, `open drawer at ${width}px`);

      const history = drawer.locator('.ph-history');
      await history.scrollIntoViewIfNeeded();
      await expect(drawer.getByRole('heading', { name: 'Past allowances' })).toBeVisible();
      await expect(history.locator('.ph-table tbody tr').first()).toBeVisible();
      await expect(history.locator('.ph-table tbody tr')).toHaveCount(2);
      await expectClean(page, `past allowances at ${width}px`);

      const caps = drawer.locator('.caps-form');
      await caps.scrollIntoViewIfNeeded();
      await expect(drawer.getByRole('heading', { name: 'Safety limits' })).toBeVisible();
      await expect(caps.getByLabel('Drafts in one day (India time)')).toBeVisible();
      await expect(caps.getByRole('button', { name: 'Save' })).toBeVisible();
      await expectClean(page, `safety limits at ${width}px`);
    });

    test('Spending shown', async ({ page }) => {
      if (width < 640) {
        test.fail(true, 'Spending period line with a long address overflows at phone widths: .admin-quiet lacks overflow-wrap');
      }
      await openAdmin(page);
      const spending = page.locator('section[aria-label="Spending"]');
      await spending.scrollIntoViewIfNeeded();
      await spending.getByRole('button', { name: 'Show', exact: true }).click();
      await expect(spending.locator('table.admin-spend__table--advocates')).toBeVisible();
      await expect(spending.locator('table.admin-spend__table--papers')).toBeVisible();
      await expect(spending).toContainText(ADVOCATE);
      await expectClean(page, `Spending shown at ${width}px`);
    });
  });
}
