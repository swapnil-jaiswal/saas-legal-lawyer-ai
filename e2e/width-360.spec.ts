// A 360 x 740 phone check of the admin page (its drawer, past allowances, safety limits, requests for more and
// Spending) and of the advocate's allowance banner (near the limit, over the limit and the Request more note box) in
// English and in Hindi. Each screen is measured for four faults: sideways scroll, text cut off inside its box, two
// text boxes drawn over each other in one section, and a button, link or form control shorter than 40 px. The checks
// are first proved to fail on a probe (a wide element, a cut word, two overlapping words and a 30 px button).
// Only the relay and Google are faked; the page, its CSS, its controls and its words are the real ones. Every name,
// address and figure is invented; addresses are assembled from parts, and the sample address is the only literal one.
import { expect, test, type Page, type Route } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';

const SAMPLE = ['advocate', 'example.com'].join('@');
const OWNER = ['owner', 'example.com'].join('@');
const LONG_ASKER = ['advocate', 'with', 'a', 'very', 'long', 'invented', 'name', 'for', 'the', 'narrow', 'screen']
  .join('.') + '@' + ['example', 'com'].join('.');
const NOW = Date.UTC(2030, 0, 15, 10, 15);
const VIEW = { width: 360, height: 740 };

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

// The invented figures are large on purpose: $1,234.50, 12,345 drafts and 987,654 calls on one allowance.
const PLAN: PeriodPlan = {
  microUsd: 1_234_500_000, drafts: 1_000, days: 365,
  perDocumentMicroUsd: 25_000_000, perHourMicroUsd: 20_000_000, perDayMicroUsd: 90_000_000, draftsPerDay: 120,
  autoRenew: false,
};

const PERIOD: PeriodView = {
  n: 7, startMs: Date.UTC(2030, 0, 1), endsMs: Date.UTC(2030, 0, 31), enforced: false, plan: PLAN,
  spentMicroUsd: 123_450_000, settledMicroUsd: 120_000_000, calls: 987_654, drafts: 12_345, usedDays: 27,
  endedMs: null, endedBy: null,
};

const PAST_A: PeriodView = {
  ...PERIOD, n: 6, startMs: Date.UTC(2029, 11, 15, 5, 30), endsMs: Date.UTC(2030, 0, 14, 5, 30),
  endedMs: Date.UTC(2030, 0, 14, 5, 30), endedBy: 'renewed', drafts: 41_234, spentMicroUsd: 987_654_000, usedDays: 17,
};
const PAST_B: PeriodView = {
  ...PERIOD, n: 5, startMs: Date.UTC(2029, 10, 1, 5, 30), endsMs: Date.UTC(2029, 10, 30, 5, 30),
  endedMs: Date.UTC(2029, 10, 30, 5, 30), endedBy: 'dollars', drafts: 123_456, spentMicroUsd: 1_234_560_000, usedDays: 29,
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
  email: SAMPLE,
  bound: true,
  counts: {
    drafts: { used: 3, limit: 5, bonus: 0 },
    summaryReview: { used: 1, limit: 4, bonus: 0 },
    ikMicroUsd: { used: 0, limit: 5_000_000, bonus: 0 },
    dictationSeconds: { used: 600, limit: 1800, bonus: 0 },
  },
  refusedBy: { drafting: null, ik: null, dictation: null },
};

const LONG_ROW = {
  email: LONG_ASKER,
  bound: true,
  counts: {
    drafts: { used: 123_456, limit: 999_999, bonus: 12_345 },
    summaryReview: { used: 1_234, limit: 9_999, bonus: 120 },
    ikMicroUsd: { used: 98_765_432, limit: 99_999_999, bonus: 5_000_000 },
    dictationSeconds: { used: 47_999, limit: 48_000, bonus: 1_800 },
  },
  refusedBy: { drafting: null, ik: null, dictation: null },
};

const REQUEST_NOTE = 'Please allow 12,345 more drafts for ' + LONG_ASKER + ' this month.';

const cors = (origin: string) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600',
  Vary: 'Origin',
});

// ---- the four checks, run inside the page ----------------------------------------------------------------

interface Problems {
  sideways: string[];
  clipped: string[];
  overlap: string[];
  small: string[];
  missing?: boolean;
}

/** Measures the whole page (root null) or one part of it. Returns the problems, in four named lists. */
const problemsOf = async (page: Page, root: string | null = null): Promise<Problems> => {
  const raw = await page.evaluate<string>(`(() => {
    const root = ${root === null ? 'null' : `document.querySelector(${JSON.stringify(root)})`};
    // querySelector gives null for a selector that finds nothing: a part asked for and not found is reported,
    // never measured as the whole page.
    if (${root === null ? 'false' : 'root === null'}) return JSON.stringify({ missing: true, sideways: [], clipped: [], overlap: [], small: [] });
    const scope = root || document.body;
    const out = { sideways: [], clipped: [], overlap: [], small: [] };
    const shown = (el) => {
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1;
    };
    const name = (el) => {
      const cls = typeof el.className === 'string' && el.className.trim() !== ''
        ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '';
      const id = el.id !== '' ? '#' + el.id : '';
      return el.tagName.toLowerCase() + id + cls;
    };
    const words = (el) => (el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 70);
    const all = [...scope.querySelectorAll('*')];
    if (root === null && document.documentElement.scrollWidth > window.innerWidth + 1) {
      out.sideways.push('scrollWidth ' + document.documentElement.scrollWidth + ' > ' + window.innerWidth);
      const past = all.filter((el) => shown(el) && el.getBoundingClientRect().right > window.innerWidth + 1)
        .sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right).slice(0, 4);
      for (const el of past) {
        out.sideways.push('past the edge: ' + name(el) + ' right ' + Math.round(el.getBoundingClientRect().right));
      }
      for (const el of all) {
        if (!shown(el)) continue;
        const st = getComputedStyle(el);
        if (st.overflowX === 'visible' && el.scrollWidth > el.clientWidth + 1) {
          out.sideways.push('spills: ' + name(el) + ' ' + el.scrollWidth + ' > ' + el.clientWidth + ' "' + words(el).slice(0, 30) + '"');
        }
      }
    }
    // A box that scrolls sideways on its own (overflow auto or scroll) hides part of its content at this width, on
    // the whole page and inside a part alike; the part itself is checked too.
    for (const el of root === null ? all : [scope, ...all]) {
      if (!shown(el)) continue;
      const st = getComputedStyle(el);
      if ((st.overflowX === 'auto' || st.overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 1) {
        out.sideways.push('scrolls sideways inside: ' + name(el) + ' ' + el.scrollWidth + ' > ' + el.clientWidth);
      }
    }
    // Inside a part, anything shown past the part's own right edge or the screen's is sideways too.
    if (root !== null) {
      const edge = Math.min(scope.getBoundingClientRect().right, window.innerWidth) + 1;
      // Content held inside a box that cuts or scrolls is that box's fault, reported above, not its own.
      const heldInBox = (el) => {
        for (let up = el.parentElement; up !== null && up !== scope.parentElement; up = up.parentElement) {
          if (getComputedStyle(up).overflowX !== 'visible') return true;
        }
        return false;
      };
      const past = all.filter((el) => shown(el) && el.getBoundingClientRect().right > edge && !heldInBox(el))
        .sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right).slice(0, 4);
      for (const el of past) {
        out.sideways.push('past the part: ' + name(el) + ' right ' + Math.round(el.getBoundingClientRect().right));
      }
    }
    for (const el of all) {
      if (!shown(el) || (el.textContent || '').trim() === '') continue;
      const st = getComputedStyle(el);
      const cuts = st.overflowX === 'hidden' || st.overflowX === 'clip' || st.textOverflow === 'ellipsis';
      if (cuts && el.scrollWidth > el.clientWidth + 1) {
        out.clipped.push(name(el) + ' "' + words(el) + '" ' + el.scrollWidth + ' > ' + el.clientWidth);
      }
    }
    const leaves = all.filter((el) => {
      if (!shown(el)) return false;
      if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'OPTION'].includes(el.tagName)) return false;
      return [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() !== '');
    });
    const partOf = (el) => el.closest('section, [role="dialog"], main, header, nav, form') || scope;
    const groups = new Map();
    for (const el of leaves) {
      const part = partOf(el);
      if (!groups.has(part)) groups.set(part, []);
      groups.get(part).push(el);
    }
    for (const group of groups.values()) {
      for (let i = 0; i < group.length; i += 1) {
        for (let j = i + 1; j < group.length; j += 1) {
          const a = group[i];
          const b = group[j];
          if (a.contains(b) || b.contains(a)) continue;
          let hit = null;
          for (const ra of [...a.getClientRects()]) {
            for (const rb of [...b.getClientRects()]) {
              const ox = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
              const oy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
              if (ox > 3 && oy > 3) hit = Math.round(ox) + 'x' + Math.round(oy);
            }
          }
          if (hit !== null) {
            out.overlap.push(name(a) + ' "' + words(a) + '" over ' + name(b) + ' "' + words(b) + '" ' + hit);
          }
        }
      }
    }
    out.overlap = out.overlap.slice(0, 12);
    const controls = scope.querySelectorAll('button, a[href], select, textarea, [role="button"], input');
    for (const el of controls) {
      if (!shown(el)) continue;
      const type = (el.getAttribute('type') || '').toLowerCase();
      let target = el;
      if (el.tagName === 'INPUT' && (type === 'checkbox' || type === 'radio')) {
        // A tick box or a radio is small by design: the line the advocate can press is its label.
        target = el.closest('label')
          || (el.id !== '' ? document.querySelector('label[for="' + el.id + '"]') : null) || el;
      }
      const r = target.getBoundingClientRect();
      if (r.height < 39.5) {
        const text = words(el) || el.getAttribute('aria-label') || el.getAttribute('name') || '';
        out.small.push(name(el) + ' "' + text + '" ' + Math.round(r.height * 10) / 10 + 'px');
      }
    }
    return JSON.stringify(out);
  })()`);
  return JSON.parse(raw) as Problems;
};

/** Every check is clean: no sideways scroll, no cut text, no overlapping text, no control under 40 px. */
const expectClean = async (page: Page, label: string, root: string | null = null): Promise<void> => {
  const found = await problemsOf(page, root);
  expect(found.missing, `${label}: the part measured is on screen`).toBeUndefined();
  expect({ sideways: found.sideways, clipped: found.clipped, overlap: found.overlap, small: found.small },
    `${label}: width faults`).toEqual({ sideways: [], clipped: [], overlap: [], small: [] });
};

/** Puts one fault of each kind in the page and takes them out again. */
const injectProbe = async (page: Page): Promise<void> => {
  await page.evaluate(`(() => {
    const box = document.createElement('div');
    box.id = 'l2-width-probe';
    box.style.position = 'relative';
    box.innerHTML = [
      '<div id="probe-wide" style="width:2400px;height:4px"></div>',
      '<span id="probe-clip" style="display:inline-block;width:60px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">An invented line of words far too long for its box</span>',
      '<div style="position:relative;height:30px">',
      '<span id="probe-a" style="position:absolute;left:0;top:0">Probe words one</span>',
      '<span id="probe-b" style="position:absolute;left:4px;top:2px">Probe words two</span>',
      '</div>',
      '<button id="probe-small" type="button" style="height:30px;padding:0 8px">Small probe</button>',
      '<div id="probe-scroll" style="width:260px;overflow-x:auto"><div style="width:900px;height:4px"></div></div>',
    ].join('');
    document.body.appendChild(box);
  })()`);
};

const removeProbe = async (page: Page): Promise<void> => {
  await page.evaluate("document.getElementById('l2-width-probe')?.remove()");
};

// ---- the admin page's faked answers -----------------------------------------------------------------------

const b64url = (o: object): string => Buffer.from(JSON.stringify(o)).toString('base64url');

const idToken = (): string => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return [
    b64url({ alg: 'RS256', typ: 'JWT' }),
    b64url({ email: OWNER, email_verified: true, sub: ['sub', 'admin', '0001'].join('-'), exp }),
    'sig',
  ].join('.');
};

const openAdmin = async (page: Page): Promise<void> => {
  // No request leaves the machine: the routes added below are tried first, and anything else not local is refused.
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return route.fallback();
    return route.abort('blockedbyclient');
  });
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
          drafting: { used: 15_000_000, ceiling: 20_000_000, limit: { ...LIMIT_INFO } },
          ik: { used: 1_500_000, ceiling: 20_000_000, limit: { ...IK_INFO } },
          dictation: { used: 300, ceiling: 12_000, limit: { ...DICTATION_INFO } },
        },
        paused: { drafting: false, ik: false, dictation: false },
        pausedAll: false,
        audit: [],
        advocates: [{ ...ADVOCATE_ROW }, { ...LONG_ROW }],
      });
    }
    if (path === 'audit') return answer(200, { rows: [], next: null });
    if (path === 'errors') return answer(200, { days: [], announcement: null });
    if (path === 'refusals') {
      return answer(200, {
        email: String(body['email'] ?? SAMPLE), days: [], override: {}, base: { draftsPerMonth: 5 },
        overrideMaxFactor: 4, overrideAccountsMax: 25,
      });
    }
    if (path === 'spend') {
      return answer(200, {
        month: '2030-01', fromMs: Date.UTC(2029, 11, 31, 18, 30),
        byAdvocate: [
          { email: LONG_ASKER, calls: 987_654, microUsd: 1_234_560_000, ikMicroUsd: 98_765_432 },
          { email: SAMPLE, calls: 18, microUsd: 12_000_000, ikMicroUsd: 0 },
        ],
        byPaper: [
          { paper: 'petition', calls: 987_654, microUsd: 1_111_110_000 },
          { paper: 'summary', calls: 123_456, microUsd: 123_450_000 },
        ],
        unreadable: { emails: [], split: false }, notSplitMicroUsd: 100_000,
        days: [
          { day: '2030-01-03', microUsd: 123_450_000 },
          { day: '2030-01-05', microUsd: 987_654_000 },
        ],
        defaults: PLAN,
        ruleOn: true,
        limitHits: [{ email: LONG_ASKER, limit: 'period_dollars', count: 12_345, lastMs: NOW - 3_600_000, dry: false }],
        periods: [
          {
            email: SAMPLE, period: PERIOD, averagePerDraftMicroUsd: 450_000,
            draftsPer25: { tooEarly: true, drafts: 2 }, daysSince: 27, papers: [], ownPlan: {},
            outsideMicroUsd: 1_234_000,
          },
          {
            email: LONG_ASKER, period: PERIOD, outsideMicroUsd: 12_345_000, averagePerDraftMicroUsd: 1_234_567,
            draftsPer25: { tooEarly: false, drafts: 12_345, value: 1234.5 }, daysSince: 412,
            papers: [
              { paper: 'petition', calls: 980_000, microUsd: 1_200_000_000, drafts: 12_000 },
              { paper: 'summary', calls: 7_654, microUsd: 34_560_000, drafts: 345 },
            ],
            ownPlan: {},
          },
        ],
      });
    }
    if (path === 'period-history') return answer(200, { email: String(body['email'] ?? SAMPLE), periods: [PAST_A, PAST_B] });
    if (path === 'more-requests') {
      return answer(200, { rows: [{ email: LONG_ASKER, askedMs: NOW - 60_000, limit: null, note: REQUEST_NOTE }] });
    }
    if (path === 'renew-period') return answer(200, { result: 'applied', before: PERIOD, after: PERIOD });
    if (path === 'close-request') return answer(200, { result: 'applied', before: 'open', after: 'done' });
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
  await expect(page.getByRole('heading', { name: 'Requests for more (1)' })).toBeVisible();
};

const openDrawer = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: SAMPLE, exact: true }).click();
  const drawer = page.getByRole('dialog', { name: `Advocate ${SAMPLE}` });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole('heading', { name: 'Past allowances' })).toBeVisible();
  await expect(drawer.getByRole('heading', { name: 'Safety limits' })).toBeVisible();
  await expect(drawer.locator('.ph-table tbody tr')).toHaveCount(2);
  await expect(drawer.locator('.admin-drawer__spend-lines p')).toHaveCount(3);
};

// ---- the advocate's faked relay answers -------------------------------------------------------------------

interface LimitStop { limit: string; untilMs: number | null }
interface Allowance {
  period: null;
  leftMicroUsd: number | null;
  stops: LimitStop[];
  pct: number;
}

/** The near line: 80% used. */
const NEAR: Allowance = { period: null, leftMicroUsd: null, stops: [], pct: 80 };
/** Over the limit: today's dollars stop, with a time, so Request more is offered. */
const STOPPED: Allowance = {
  period: null, leftMicroUsd: null, stops: [{ limit: 'day_dollars', untilMs: Date.UTC(2030, 4, 15, 18, 30) }], pct: 100,
};

const meBody = (allowance: Allowance) => ({
  email: SAMPLE,
  month: '2030-05',
  usage: {
    month: '2030-05',
    drafts: { used: 9, limit: 10, remaining: 1 },
    summaryReview: { used: 0, limit: 15, remaining: 15 },
  },
  limits: { pagesPerDocument: 40, followUpsPerDocument: 10, followUpWarnRemaining: 3 },
  allowance,
});

const fakeGisScript = `
(() => {
  const b64url = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\\+/g, '-').replace(/\\//g, '_');
  let cb = null;
  window.google = { accounts: { id: {
    initialize: (cfg) => { cb = cfg.callback; },
    renderButton: (el) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = 'Sign in with Google (test)';
      b.onclick = () => {
        const exp = Math.floor(Date.now() / 1000) + 3600;
        const jwt = [b64url({ alg: 'RS256', typ: 'JWT' }),
          b64url({ email: ${JSON.stringify(SAMPLE)}, email_verified: true, sub: 'sub-e2e-width-360-0001', exp }), 'sig'].join('.');
        cb && cb({ credential: jwt });
      };
      el.appendChild(b);
    },
    prompt: () => {},
    disableAutoSelect: () => {},
  } } };
})();
`;

let allowanceNow: Allowance = NEAR;

/** Fakes Google and the relay for the advocate's app: /v1/auth/config, /v1/me and /v1/me/request-more. */
const fakeAdvocateRelay = async (page: Page): Promise<void> => {
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return route.fallback();
    return route.abort('blockedbyclient');
  });
  await page.route('https://accounts.google.com/gsi/client**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: fakeGisScript }),
  );
  await page.route('**/v1/**', async (route) => {
    const req = route.request();
    const origin = (await req.headerValue('origin')) ?? new URL(page.url()).origin;
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors(origin) });
    const path = new URL(req.url()).pathname;
    const headers = { ...cors(origin), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    if (path === '/v1/auth/config' && req.method() === 'GET') {
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ oneSignIn: false }) });
    }
    if (path === '/v1/me' && req.method() === 'GET') {
      return route.fulfill({ status: 200, headers, body: JSON.stringify(meBody(allowanceNow)) });
    }
    if (path === '/v1/me/request-more') {
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ state: 'open', askedMs: Date.now() }) });
    }
    return route.fulfill({ status: 404, headers, body: JSON.stringify({ error: { code: 'not_found', message: 'x' } }) });
  });
};

const signInToApp = async (page: Page, lang: 'en' | 'hi'): Promise<void> => {
  if (lang === 'hi') await page.addInitScript("try { localStorage.setItem('arzi.uiLang', 'hi'); } catch {}");
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
  const nav = translate(lang, 'workspace.nav.main');
  await expect(page.getByRole('navigation', { name: nav })).toBeVisible();
};

// ---- the tests, all at 360 x 740 --------------------------------------------------------------------------

test.describe('width 360 x 740', () => {
  test.use({ viewport: VIEW });

  test('the four checks each catch a planted fault and are clean once it is removed', async ({ page }) => {
    await openAdmin(page);
    await injectProbe(page);

    const bad = await problemsOf(page);
    expect(bad.sideways.join('\n'), 'the wide element is caught by name').toContain('probe-wide');
    expect(bad.sideways.join('\n'), 'the box that scrolls sideways is caught').toContain('probe-scroll');
    expect(bad.clipped.join('\n'), 'the cut word is caught').toContain('probe-clip');
    expect(bad.overlap.join('\n'), 'the overlapping words are caught').toContain('Probe words one');
    expect(bad.small.join('\n'), 'the 30 px button is caught').toContain('Small probe');

    // Scoped to the probe's own box, the three checks that look inside a part catch the same faults.
    const scoped = await problemsOf(page, '#l2-width-probe');
    expect(scoped.missing, 'the probe box is found').toBeUndefined();
    expect(scoped.clipped.join('\n'), 'scoped: the cut word is caught').toContain('probe-clip');
    expect(scoped.overlap.join('\n'), 'scoped: the overlapping words are caught').toContain('Probe words one');
    expect(scoped.small.join('\n'), 'scoped: the 30 px button is caught').toContain('Small probe');
    expect(scoped.sideways.join('\n'), 'scoped: the wide element is caught').toContain('probe-wide');
    expect(scoped.sideways.join('\n'), 'scoped: the box that scrolls sideways is caught').toContain('probe-scroll');

    // Scoped to the 260 px box alone: its 900 px of content scrolls sideways inside it, and that is a fault.
    const inner = await problemsOf(page, '#probe-scroll');
    expect(inner.missing, 'the scrolling box is found').toBeUndefined();
    expect(inner.sideways.join('\n'), 'scoped to the box: its own sideways scroll is caught').toContain('probe-scroll');

    // A part that is not on the page is reported as missing, not measured as the whole page.
    const nowhere = await problemsOf(page, '#l2-no-such-part');
    expect(nowhere.missing, 'a selector that finds nothing is reported').toBe(true);

    await removeProbe(page);
    await expectClean(page, 'admin page after the probe is removed');
    expect((await problemsOf(page, '#l2-width-probe')).missing, 'the removed probe box is reported missing').toBe(true);
  });

  test('admin page: requests for more and the advocates table', async ({ page }) => {
    await openAdmin(page);
    const requests = page.locator('section[aria-label="Requests for more"]');
    await expect(requests).toContainText(LONG_ASKER);
    await expect(requests).toContainText(REQUEST_NOTE);
    await expect(page.locator('table').filter({ hasText: LONG_ASKER }).first()).toBeVisible();
    await expectClean(page, 'admin page');
    await expectClean(page, 'Requests for more', 'section[aria-label="Requests for more"]');
  });

  test('admin drawer: monthly counters, past allowances, safety limits and its spending lines', async ({ page }) => {
    await openAdmin(page);
    const drawer = page.getByRole('dialog', { name: `Advocate ${SAMPLE}` });
    await openDrawer(page);
    await expect(drawer.locator('.caps-form')).toBeVisible();
    await expectClean(page, 'admin drawer', '.admin-drawer');
    await expectClean(page, 'Past allowances', '.admin-drawer .ph-history');
    await expectClean(page, 'Safety limits', '.admin-drawer .caps-form');
    await expect(drawer.locator('.ph-history')).toContainText('Renewed early');
    await expectClean(page, 'whole admin page with the drawer open');
  });

  test('Spending: the open section with its tables, chart and limits reached', async ({ page }) => {
    await openAdmin(page);
    const section = page.locator('section[aria-label="Spending"]');
    await section.getByRole('button', { name: 'Show', exact: true }).click();
    await expect(section.locator('table.admin-spend__table--advocates')).toBeVisible();
    await expect(section.locator('table.admin-spend__table--advocates')).toContainText(LONG_ASKER);
    await expectClean(page, 'Spending open', 'section[aria-label="Spending"]');
    const chart = section.locator('.spend-chart');
    await chart.getByRole('button', { name: 'Show as a table' }).click();
    await expect(chart.locator('table tbody tr').first()).toBeVisible();
    await expectClean(page, 'Spending chart as a table', 'section[aria-label="Spending"]');
  });

  // At 360 px a long advocate address in the period notes below the tables (p.admin-quiet, from periodNoteLines)
  // breaks inside its line instead of pushing the whole page sideways.
  test('Spending: a long advocate address in the period notes does not widen the page', async ({ page }) => {
    await openAdmin(page);
    const section = page.locator('section[aria-label="Spending"]');
    await section.getByRole('button', { name: 'Show', exact: true }).click();
    await expect(section.locator('table.admin-spend__table--advocates')).toBeVisible();
    await expect(section.locator('p.admin-quiet').filter({ hasText: LONG_ASKER })).toBeVisible();
    await expectClean(page, 'whole admin page with Spending open');
  });

  test('advocate near the limit at 80%', async ({ page }) => {
    allowanceNow = NEAR;
    await fakeAdvocateRelay(page);
    await signInToApp(page, 'en');
    const banner = page.locator('section.allowance-banner');
    await expect(banner).toContainText('80%');
    await expectClean(page, 'allowance banner near the limit', 'section.allowance-banner');
    await expectClean(page, 'whole page near the limit');
  });

  test('advocate over the limit with the Request more note box open', async ({ page }) => {
    allowanceNow = STOPPED;
    await fakeAdvocateRelay(page);
    await signInToApp(page, 'en');
    const banner = page.locator('section.allowance-banner');
    await expect(banner).toContainText(translate('en', 'allowance.day_closed', { date: '16 May 2030' }));
    await expect(banner.getByRole('button', { name: 'Request more' })).toBeVisible();
    await expectClean(page, 'allowance banner over the limit', 'section.allowance-banner');

    await banner.getByRole('button', { name: 'Request more' }).click();
    const box = banner.getByLabel('Note');
    await expect(box).toBeVisible();
    await box.fill('Request 12,345 more drafts for ' + LONG_ASKER + '.');
    await expect(banner.getByRole('button', { name: 'Send request' })).toBeVisible();
    await expectClean(page, 'Request more note box', 'section.allowance-banner');
    await expectClean(page, 'whole page with the note box open');
  });

  test('Hindi: near the limit', async ({ page }) => {
    allowanceNow = NEAR;
    await fakeAdvocateRelay(page);
    await signInToApp(page, 'hi');
    const banner = page.locator('section.allowance-banner');
    await expect(banner).toContainText(translate('hi', 'allowance.near', { percent: 80 }));
    await expect(banner).toContainText('80');
    await expectClean(page, 'Hindi allowance banner near the limit', 'section.allowance-banner');
    await expectClean(page, 'whole Hindi page near the limit');
  });

  test('Hindi: over the limit with the Request more note box open', async ({ page }) => {
    allowanceNow = STOPPED;
    await fakeAdvocateRelay(page);
    await signInToApp(page, 'hi');
    const banner = page.locator('section.allowance-banner');
    await expect(banner).toContainText(translate('hi', 'allowance.day_closed', { date: '16 मई 2030' }));
    await expect(banner.getByRole('button', { name: translate('hi', 'allowance.request_more') })).toBeVisible();
    await expectClean(page, 'Hindi allowance banner over the limit', 'section.allowance-banner');

    await banner.getByRole('button', { name: translate('hi', 'allowance.request_more') }).click();
    const box = banner.getByLabel(translate('hi', 'allowance.note_label'));
    await expect(box).toBeVisible();
    await box.fill('12,345 और मसौदों के लिए अनुरोध।');
    await expect(banner.getByRole('button', { name: translate('hi', 'allowance.send_request') })).toBeVisible();
    await expectClean(page, 'Hindi Request more note box', 'section.allowance-banner');
    await expectClean(page, 'whole Hindi page with the note box open');
  });
});
