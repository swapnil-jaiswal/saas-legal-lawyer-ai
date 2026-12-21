// E3A: the admin page's Spending section in a real browser: closed at first and silent until "Show", the two tables
// and the day chart with their figures, sorting by a column head, the server's drafting-only average beside the
// all-in drafts per allowance and "Too early to say" under five drafts, Refresh re-reading while open, a failed
// read kept inside the section and a 404 that never signs the admin out, the drawer's three lines, an answer with
// `unreadable` naming the advocate, the existing accessibility checks on the open section, and four screenshots at
// 1440 px and 390 px with nothing scrolling sideways and no word broken in the middle. Only the outside world is
// faked: the admin's Google redirect and the relay's /v1/admin/* answers, with invented numbers and placeholder
// emails. The page, its layout, its controls and its words are the real ones.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Locator, type Page, type Route } from '@playwright/test';

const EMAIL = ['owner', 'example.com'].join('@');
const ADVOCATE = ['advocate', 'example.com'].join('@');
const SECOND = ['second', 'example.com'].join('@');
const NOW = Date.UTC(2026, 11, 19, 10, 15);
// The invented allowance of the two advocates: $25.00, 100 drafts, 30 days.
const START_A = Date.UTC(2026, 11, 10, 5, 30); // 10 Dec 2026, 11:00 India time
const ENDS_A = Date.UTC(2027, 0, 9, 5, 30); // 9 Jan 2027, 11:00 India time
const START_B = Date.UTC(2026, 11, 14, 5, 30);
const ENDS_B = Date.UTC(2027, 0, 13, 5, 30);
const SHOTS = join(homedir(), 'arzi-build', 'r22', 'shots3a');

type Service = 'drafting' | 'ik' | 'dictation';
type PauseFlags = Readonly<Record<Service, boolean>>;

/** The shared-limit facts the relay sends on each overview meter (packages/core/src/apiAdminLimits.ts). */
interface LimitInfo {
  default: number; stored: number | null; min: number; max: number
  ownerAmount: number | null; microUsdPerRupee: number | null; perAccount: number | null
}
interface Meter { used: number; ceiling: number; limit: LimitInfo }
interface Counts { used: number; limit: number; bonus: number }
interface FakeAdvocate {
  email: string; bound: boolean
  counts: { drafts: Counts; summaryReview: Counts; ikMicroUsd: Counts; dictationSeconds: Counts }
  refusedBy: Readonly<Record<Service, null>>
}

const DRAFTING_INFO: LimitInfo = {
  default: 20_000_000, stored: null, min: 3_000_000, max: 100_000_000,
  ownerAmount: null, microUsdPerRupee: null, perAccount: null,
};
const IK_INFO: LimitInfo = {
  default: 20_000_000, stored: null, min: 1_500_000, max: 80_000_000,
  ownerAmount: 5_000_000, microUsdPerRupee: 12_000, perAccount: 5_000_000,
};
const DICTATION_INFO: LimitInfo = {
  default: 12_000, stored: null, min: 300, max: 48_000,
  ownerAmount: null, microUsdPerRupee: null, perAccount: 1_800,
};

const ADVOCATE_ROW: FakeAdvocate = {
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

/** The Spending answer's period types, copied from packages/core/src/period.ts (imported types do not reach e2e). */
interface PeriodPlan {
  microUsd: number; drafts: number; days: number; perDocumentMicroUsd: number; perHourMicroUsd: number
  perDayMicroUsd: number; draftsPerDay: number; autoRenew: boolean
}
interface PeriodView {
  n: number; startMs: number; endsMs: number; enforced: boolean; plan: PeriodPlan
  spentMicroUsd: number; settledMicroUsd: number; calls: number; drafts: number; usedDays: number
  endedMs: number | null; endedBy: string | null
}
interface AdvocatePeriod {
  email: string; period: PeriodView | null; outsideMicroUsd: number; averagePerDraftMicroUsd: number | null
  draftsPer25: { tooEarly: true; drafts: number } | { tooEarly: false; drafts: number; value: number }
  daysSince: number; papers: { paper: string; calls: number; microUsd: number; drafts: number }[]
}
interface AdvocateLimitHit {
  email: string; limit: string; count: number; lastMs: number; dry: boolean
}
interface AdminSpendResponse {
  month: string; fromMs: number | null
  byAdvocate: { email: string; calls: number; microUsd: number; ikMicroUsd: number }[]
  byPaper: { paper: string; calls: number; microUsd: number }[]
  notSplitMicroUsd: number
  days: { day: string; microUsd: number }[]
  periods: AdvocatePeriod[]
  limitHits?: AdvocateLimitHit[]
  ruleOn?: boolean
  unreadable: { emails: string[]; split: boolean }
}

const PLAN: PeriodPlan = {
  microUsd: 25_000_000, drafts: 100, days: 30,
  perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000, perDayMicroUsd: 6_000_000,
  draftsPerDay: 10, autoRenew: false,
};

// Advocate A: month $12.00, allowance settled $9.00, 6 drafts: the server's drafting-only average is $1.00 per
// draft (not $9.00 / 6), and 16.7 drafts per $25.00 uses all $9.00 settled.
const PERIOD_A: PeriodView = {
  n: 1, startMs: START_A, endsMs: ENDS_A, enforced: false, plan: PLAN,
  spentMicroUsd: 9_500_000, settledMicroUsd: 9_000_000, calls: 18, drafts: 6, usedDays: 2,
  endedMs: null, endedBy: null,
};
// Advocate B: month $4.00, allowance settled $4.00, 3 drafts, drafting-only average $1.20:
// "Too early to say (3 of 5 drafts).".
const PERIOD_B: PeriodView = {
  n: 1, startMs: START_B, endsMs: ENDS_B, enforced: false, plan: PLAN,
  spentMicroUsd: 4_000_000, settledMicroUsd: 4_000_000, calls: 3, drafts: 3, usedDays: 1,
  endedMs: null, endedBy: null,
};

const SPEND: AdminSpendResponse = {
  month: '2026-12',
  fromMs: Date.UTC(2026, 11, 1, 5, 30),
  byAdvocate: [
    { email: ADVOCATE, calls: 18, microUsd: 12_000_000, ikMicroUsd: 0 },
    { email: SECOND, calls: 3, microUsd: 4_000_000, ikMicroUsd: 0 },
  ],
  byPaper: [
    { paper: 'petition', calls: 12, microUsd: 7_000_000 },
    { paper: 'summary', calls: 6, microUsd: 5_000_000 },
  ],
  notSplitMicroUsd: 100_000,
  days: [{ day: '2026-12-17', microUsd: 5_000_000 }, { day: '2026-12-19', microUsd: 3_000_000 }],
  periods: [
    {
      email: ADVOCATE, period: PERIOD_A, outsideMicroUsd: 1_500_000, averagePerDraftMicroUsd: 1_000_000,
      draftsPer25: { tooEarly: false, drafts: 6, value: 16.7 }, daysSince: 5,
      papers: [
        { paper: 'petition', calls: 12, microUsd: 7_000_000, drafts: 4 },
        { paper: 'summary', calls: 6, microUsd: 5_000_000, drafts: 2 },
      ],
    },
    {
      email: SECOND, period: PERIOD_B, outsideMicroUsd: 0, averagePerDraftMicroUsd: 1_200_000,
      draftsPer25: { tooEarly: true, drafts: 3 }, daysSince: 2, papers: [],
    },
  ],
  unreadable: { emails: [], split: false },
};

const audit = [
  { id: '2026-12:1', atMs: NOW - 3_600_000, by: EMAIL, action: 'pause', outcome: 'applied', email: null,
    service: 'ik', kind: null, amount: null, paused: true },
];
const auditPage = { rows: audit, next: null };
const errorsPage = { days: [{ day: '2026-12-19', counts: { quota_exceeded: 2, not_allowed: 1 } }] };
const refusalsPage = (email: string) => ({ email, days: [], override: {}, base: { draftsPerMonth: 5 } });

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

const metersAtRest = (): Record<Service, Meter> => ({
  drafting: { used: 3_000_000, ceiling: 20_000_000, limit: { ...DRAFTING_INFO } },
  ik: { used: 1_500_000, ceiling: 20_000_000, limit: { ...IK_INFO } },
  dictation: { used: 300, ceiling: 12_000, limit: { ...DICTATION_INFO } },
});

interface FakeState {
  meters: Record<Service, Meter>;
  paused: PauseFlags;
  pausedAll: boolean;
  advocates: FakeAdvocate[];
  spend: AdminSpendResponse;
}

/** One queued answer for /v1/admin/spend: a status and body, or a dropped connection. */
type QueuedAnswer = { status: number; body: unknown } | { abort: true };

interface FakeOptions {
  /** Puts the one invented advocate in the overview's advocate list. */
  advocate?: boolean;
  /** The first answers to /v1/admin/spend; later reads get the fake's own spend answer. */
  spendQueue?: QueuedAnswer[];
}

interface Fake {
  state: FakeState;
  /** The number of POST /v1/admin/spend requests the page has sent. */
  spendCalls(): number;
  /** Replaces the answer the next spend read gives (the fake's own state follows). */
  setSpend(next: AdminSpendResponse): void;
  /** The number of POST /v1/admin/overview requests the page has sent. */
  overviewCalls(): number;
}

/** Fakes the relay's admin answers and Google's redirect, then signs in. */
const openAdmin = async (page: Page, options: FakeOptions = {}): Promise<Fake> => {
  const state: FakeState = {
    meters: metersAtRest(),
    paused: { drafting: false, ik: false, dictation: false },
    pausedAll: false,
    advocates: options.advocate === true ? [{ ...ADVOCATE_ROW }] : [],
    spend: SPEND,
  };
  const queue: QueuedAnswer[] = [...(options.spendQueue ?? [])];
  let spendCalls = 0;
  let overviewCalls = 0;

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
    if (path === 'spend') {
      spendCalls += 1;
      const queued = queue.shift();
      if (queued !== undefined) {
        if ('abort' in queued) return route.abort('failed');
        return answer(queued.status, queued.body);
      }
      return answer(200, state.spend);
    }
    if (path === 'overview') {
      overviewCalls += 1;
      return answer(200, {
        refreshedAtMs: NOW, meters: state.meters, paused: state.paused, pausedAll: state.pausedAll,
        audit, advocates: state.advocates,
      });
    }
    if (path === 'audit') return answer(200, auditPage);
    if (path === 'errors') return answer(200, errorsPage);
    if (path === 'refusals') return answer(200, refusalsPage(String(body['email'] ?? ADVOCATE)));
    if (path === 'sign-out') return answer(200, {});
    if (path === 'pause') return answer(200, { result: 'applied', before: false, after: true });
    return answer(404, { error: { code: 'not_found', message: 'generic' } });
  });
  await page.route(/accounts\.google\.com\//, async (route: Route) => {
    const url = new URL(route.request().url());
    const st = url.searchParams.get('state') ?? '';
    const redirect = url.searchParams.get('redirect_uri') ?? '/admin.html';
    const target = new URL(redirect, 'http://127.0.0.1');
    target.hash = new URLSearchParams({ id_token: idToken(), state: st, token_type: 'Bearer',
      expires_in: '3600', scope: 'openid email' }).toString();
    return route.fulfill({ status: 302, headers: { Location: target.toString() } });
  });
  await page.goto('/admin.html');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page.getByRole('heading', { name: 'Arzi Admin' })).toBeVisible();
  await expect(page.locator('.admin-meter').first()).toBeVisible();
  return {
    state,
    spendCalls: () => spendCalls,
    setSpend: (next: AdminSpendResponse) => { state.spend = next; },
    overviewCalls: () => overviewCalls,
  };
};

/** The outer Spending section of the admin page (its Show button and whatever is opened under it). */
const spending = (page: Page): Locator => page.locator('section[aria-label="Spending"]');

/** Presses Show and waits for the advocate table to be on screen. */
const openSpend = async (page: Page): Promise<Locator> => {
  await spending(page).getByRole('button', { name: 'Show', exact: true }).click();
  const section = spending(page);
  await expect(section.locator('table.admin-spend__table--advocates')).toBeVisible();
  return section;
};

/** The text of each advocate row's cells (the email in the row head is left out). */
const cellsOf = (row: Locator): Promise<string[]> => row.locator('td').allTextContents();

/** The same screen rules a11y.spec.ts asks of other screens: nothing scrolls sideways. */
const sideways = (page: Page): Promise<number> => page.evaluate<number>(
  'document.documentElement.scrollWidth - window.innerWidth',
);

/** Problems that would show a word broken in the middle at a laptop width: a heading whose sort button allows a
 *  break inside a word, or an advocate's e-mail laid out over more than one line. Returns the failures. */
const wordBreakProblems = async (page: Page): Promise<string[]> => {
  const out = await page.evaluate<string[]>(`(() => {
    const problems = [];
    for (const button of document.querySelectorAll('.admin-spend__sort')) {
      const style = getComputedStyle(button);
      const wrap = style.overflowWrap || style.wordWrap;
      if (wrap !== 'normal' || style.wordBreak !== 'normal') {
        problems.push('heading ' + (button.textContent || '').trim() + ' can break: ' + wrap + ' / ' + style.wordBreak);
      }
    }
    for (const cell of document.querySelectorAll('.admin-spend__table--advocates tbody th[scope="row"]')) {
      const text = cell.firstChild;
      if (text === null || text.nodeType !== Node.TEXT_NODE) continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      const lines = new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.top)));
      if (lines.size > 1) problems.push('e-mail broken: ' + (cell.textContent || '').trim());
    }
    return problems;
  })()`);
  return out;
};

/** The existing accessibility checks on the open section: every visible button is named, the chart image is named,
 *  both tables carry their captions, and the first sort head shows a visible focus ring. Returns the failures. */
const sectionA11yProblems = async (page: Page): Promise<string[]> => {
  const out: string[] = [];
  const buttons = spending(page).getByRole('button');
  const count = await buttons.count();
  for (let i = 0; i < count; i += 1) {
    const button = buttons.nth(i);
    if (!(await button.isVisible())) continue;
    const name = ((await button.getAttribute('aria-label')) ?? (await button.textContent()) ?? '').trim();
    if (name === '') out.push(`unnamed button at index ${String(i)}`);
  }
  const chartImage = spending(page).getByRole('img');
  await expect(chartImage).toHaveAccessibleName(/\S/);
  await expect(page.locator('table.admin-spend__table--advocates caption')).toHaveText('By advocate');
  await expect(page.locator('table.admin-spend__table--papers caption')).toHaveText('By paper');

  // Keyboard focus on a sort head shows a ring: focus is moved by Tab, as a keyboard user moves it.
  await spending(page).getByRole('button', { name: 'Hide', exact: true }).focus();
  let foundSort = false;
  for (let step = 0; step < 25 && !foundSort; step += 1) {
    await page.keyboard.press('Tab');
    const focus = await page.evaluate<{ inSpend: boolean; sort: boolean; outline: string; shadow: string }>(`(() => {
      const el = document.activeElement;
      if (el === null || !(el instanceof Element)) return { inSpend: false, sort: false, outline: '', shadow: '' };
      const style = getComputedStyle(el);
      return {
        inSpend: el.closest('section[aria-label="Spending"]') !== null,
        sort: el.classList.contains('admin-spend__sort'),
        outline: style.outlineStyle + ' ' + style.outlineWidth,
        shadow: style.boxShadow,
      };
    })()`);
    if (!focus.inSpend) break;
    if (!focus.sort) continue;
    foundSort = true;
    const hasOutline = !focus.outline.startsWith('none') && !/\b0px\b/.test(focus.outline);
    if (!hasOutline && focus.shadow === 'none') out.push('no visible focus on a sort head');
  }
  if (!foundSort) out.push('Tab never reached a sort head');
  return out;
};

test.describe('admin page: Spending', () => {
  test('is closed at first, sends no spend request until Show, and Refresh reads it again only while open', async ({ page }) => {
    const fake = await openAdmin(page);
    const section = spending(page);
    await expect(section.getByRole('heading', { name: 'Spending' })).toBeVisible();
    await expect(section.getByRole('button', { name: 'Show', exact: true })).toHaveAttribute('aria-expanded', 'false');
    expect(fake.spendCalls()).toBe(0);

    // Refresh with the section closed reads the overview again and never the spend figures.
    const before = fake.overviewCalls();
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    await expect.poll(() => fake.overviewCalls()).toBe(before + 1);
    expect(fake.spendCalls()).toBe(0);

    await openSpend(page);
    expect(fake.spendCalls()).toBe(1);
    await expect(section.getByRole('button', { name: 'Hide', exact: true })).toHaveAttribute('aria-expanded', 'true');

    // Hide, then Refresh: still no new spend read.
    await section.getByRole('button', { name: 'Hide', exact: true }).click();
    await expect(section.locator('.admin-spend__body')).toHaveCount(0);
    const overviews = fake.overviewCalls();
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    await expect.poll(() => fake.overviewCalls()).toBe(overviews + 1);
    expect(fake.spendCalls()).toBe(1);

    // Open again, then a changed figure: Refresh re-reads the figures while open.
    await openSpend(page);
    expect(fake.spendCalls()).toBe(2);
    const moved: AdminSpendResponse = {
      ...SPEND,
      byAdvocate: [
        { email: ADVOCATE, calls: 19, microUsd: 13_000_000, ikMicroUsd: 0 },
        { email: SECOND, calls: 3, microUsd: 4_000_000, ikMicroUsd: 0 },
      ],
    };
    fake.setSpend(moved);
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    await expect.poll(() => fake.spendCalls()).toBe(3);
    await expect(section.locator('table.admin-spend__table--advocates tbody tr').first())
      .toContainText('$13.00');
  });

  test('shows the two tables and the day chart with their figures', async ({ page }) => {
    await openAdmin(page);
    const section = await openSpend(page);

    const advocateTable = section.locator('table.admin-spend__table--advocates');
    const advocateRows = advocateTable.locator('tbody tr');
    await expect(advocateRows).toHaveCount(2);
    // Default order: largest spend first.
    await expect(advocateRows.nth(0).locator('th')).toHaveText(ADVOCATE);
    expect(await cellsOf(advocateRows.nth(0))).toEqual([
      '$12.00', '18', '6', '$1.00', '16.7 drafts per $25.00, based on 6 drafts.',
      '5 days since the period began, used on 2 days.', '—',
    ]);
    await expect(advocateRows.nth(1).locator('th')).toHaveText(SECOND);
    expect(await cellsOf(advocateRows.nth(1))).toEqual([
      '$4.00', '3', '3', '$1.20', 'Too early to say (3 of 5 drafts).',
      '2 days since the period began, used on 1 day.', '—',
    ]);
    const total = advocateTable.locator('tfoot tr');
    await expect(total.locator('th')).toHaveText('All advocates');
    // The total average is the draft-weighted mean of the rows that have one: (6 * $1.00 + 3 * $1.20) / 9 = $1.07.
    expect(await cellsOf(total)).toEqual([
      '$16.00', '21', '9', '$1.07', '17.3 drafts per $25.00, based on 9 drafts.', '—', '—',
    ]);
    await expect(section.locator('.admin-spend__note').first()).toContainText(
      'The average counts drafting only. Drafts per allowance counts everything the advocate used, also reading, summaries and reviews.',
    );

    const paperTable = section.locator('table.admin-spend__table--papers');
    const paperRows = paperTable.locator('tbody tr');
    await expect(paperRows).toHaveCount(2);
    await expect(paperRows.nth(0).locator('th')).toHaveText('Writ petition');
    expect(await cellsOf(paperRows.nth(0))).toEqual(['12', '$7.00', '$1.75']);
    await expect(paperRows.nth(1).locator('th')).toHaveText('Summary');
    // A summary paper never shows a Per draft figure, even when the answer carries drafts for it.
    expect(await cellsOf(paperRows.nth(1))).toEqual(['6', '$5.00', '—']);

    // The chart: three India days (the 18th has no spend and counts as zero), total $8.00, highest $5.00 on the 17th.
    const chart = section.locator('.spend-chart');
    await expect(chart.getByRole('heading', { name: 'Spent per day (India time)' })).toBeVisible();
    await expect(chart.getByRole('img')).toHaveAccessibleName(
      'Spent $8.00 over 3 days, and the highest day was $5.00 on 17 Dec 2026.',
    );
    await expect(chart.locator('.spend-chart__top-amount')).toHaveText('$5.00');
    expect(await chart.locator('.spend-chart__date').allTextContents()).toEqual([
      '17 Dec 2026', '18 Dec 2026', '19 Dec 2026',
    ]);
    await expect(chart.locator('rect.spend-chart__bar')).toHaveCount(3);
    await expect(chart.locator('.spend-chart__not-by-day')).toHaveText('Not counted by day: $0.10.');

    // The same figures as a table, and back to the chart.
    await chart.getByRole('button', { name: 'Show as a table' }).click();
    const dayRows = chart.locator('table tbody tr');
    await expect(dayRows).toHaveCount(3);
    await expect(dayRows.nth(0).locator('th')).toHaveText('17 Dec 2026');
    expect(await cellsOf(dayRows.nth(0))).toEqual(['$5.00']);
    await expect(dayRows.nth(1).locator('th')).toHaveText('18 Dec 2026');
    expect(await cellsOf(dayRows.nth(1))).toEqual(['$0.00']);
    await expect(dayRows.nth(2).locator('th')).toHaveText('19 Dec 2026');
    expect(await cellsOf(dayRows.nth(2))).toEqual(['$3.00']);
    await chart.getByRole('button', { name: 'Show as a chart' }).click();
    await expect(chart.getByRole('img')).toBeVisible();
  });

  test('sorting by a column head reorders the advocate table and marks the head with aria-sort', async ({ page }) => {
    await openAdmin(page);
    const section = await openSpend(page);
    const table = section.locator('table.admin-spend__table--advocates');
    const firstEmail = (): Promise<string | null> => table.locator('tbody tr').first().locator('th').textContent();
    // The column heads in order: Advocate, Spent this month, Calls, Drafts, Average per draft, Drafts per $X, Days,
    // Limit reached. A sorted head carries its arrow in its own text, so the head is found by its place.
    const headCell = (index: number): Locator => table.locator('thead th').nth(index);
    const head = (index: number): Locator => headCell(index).getByRole('button');
    const ADVOCATE_COL = 0;
    const SPENT_COL = 1;
    const DRAFTS_COL = 3;
    const AVERAGE_COL = 4;

    // Default: largest spend first.
    await expect(headCell(SPENT_COL)).toHaveAttribute('aria-sort', 'descending');
    expect(await firstEmail()).toBe(ADVOCATE);

    // Pressing the sorted head flips it: smallest spend first.
    await head(SPENT_COL).click();
    await expect(headCell(SPENT_COL)).toHaveAttribute('aria-sort', 'ascending');
    await expect(table.locator('tbody tr').first().locator('th')).toHaveText(SECOND);

    // A new head starts ascending: 3 drafts before 6, then a second press makes it descending.
    await head(DRAFTS_COL).click();
    await expect(headCell(DRAFTS_COL)).toHaveAttribute('aria-sort', 'ascending');
    await expect(headCell(SPENT_COL)).not.toHaveAttribute('aria-sort', 'descending');
    await expect(table.locator('tbody tr').first().locator('th')).toHaveText(SECOND);
    await head(DRAFTS_COL).click();
    await expect(headCell(DRAFTS_COL)).toHaveAttribute('aria-sort', 'descending');
    await expect(table.locator('tbody tr').first().locator('th')).toHaveText(ADVOCATE);

    // Average per draft sorts by the server's drafting-only figure ($1.00 before $1.20), not settled money / drafts
    // ($1.50 before $1.33, which would put SECOND first).
    await head(AVERAGE_COL).click();
    await expect(headCell(AVERAGE_COL)).toHaveAttribute('aria-sort', 'ascending');
    await expect(table.locator('tbody tr').first().locator('th')).toHaveText(ADVOCATE);
    await head(AVERAGE_COL).click();
    await expect(headCell(AVERAGE_COL)).toHaveAttribute('aria-sort', 'descending');
    await expect(table.locator('tbody tr').first().locator('th')).toHaveText(SECOND);

    // By email A to Z.
    await head(ADVOCATE_COL).click();
    await expect(headCell(ADVOCATE_COL)).toHaveAttribute('aria-sort', 'ascending');
    await expect(table.locator('tbody tr').first().locator('th')).toHaveText(ADVOCATE);
  });

  test('a failed read stays in the section with Try again and the rest of the page keeps working', async ({ page }) => {
    const fake = await openAdmin(page, { spendQueue: [{ abort: true }] });
    const section = spending(page);
    await section.getByRole('button', { name: 'Show', exact: true }).click();

    const failure = section.locator('.admin-failure');
    await expect(failure).toContainText('Could not reach the relay. Try again.');
    await expect(failure.getByRole('button', { name: 'Try again' })).toBeVisible();
    // The rest of the page is still there and still works: the action log opens and closes while the section stays
    // on its failure, and the failure costs no other read.
    await expect(page.getByRole('heading', { name: 'Arzi Admin' })).toBeVisible();
    await expect(page.getByTestId('meter-drafting')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pause all AI' })).toBeVisible();
    const overviews = fake.overviewCalls();
    await page.getByRole('button', { name: 'Audit', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Audit' })).toBeVisible();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByTestId('meter-drafting')).toBeVisible();
    expect(fake.overviewCalls()).toBe(overviews);
    expect(fake.spendCalls()).toBe(1);
    await expect(failure).toBeVisible();

    // Try again reads once more and the figures appear.
    await failure.getByRole('button', { name: 'Try again' }).click();
    await expect(section.locator('table.admin-spend__table--advocates')).toBeVisible();
    await expect(section.locator('.admin-failure')).toHaveCount(0);
    expect(fake.spendCalls()).toBe(2);
  });

  test('a 404 answer for the spend read never signs the admin out', async ({ page }) => {
    const fake = await openAdmin(page, {
      spendQueue: [{ status: 404, body: { error: { code: 'not_found', message: 'generic' } } }],
    });
    const section = spending(page);
    await section.getByRole('button', { name: 'Show', exact: true }).click();

    await expect(section.locator('.admin-failure')).toContainText(
      'The spending figures could not be read. Try again.',
    );
    // Not the signed-out screen: the heading and the rest of the page stay, and another read with the same sign-in
    // still works (the action log opens), so the session was not ended.
    await expect(page.getByText('This page is not available.')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Arzi Admin' })).toBeVisible();
    await page.getByRole('button', { name: 'Audit', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Audit' })).toBeVisible();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByTestId('meter-drafting')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Arzi Admin' })).toBeVisible();
    await expect(page.getByText('This page is not available.')).toHaveCount(0);
    expect(fake.spendCalls()).toBe(1);

    // Try again after the 404 gets the figures.
    await section.getByRole('button', { name: 'Try again' }).click();
    await expect(section.locator('table.admin-spend__table--advocates')).toBeVisible();
    expect(fake.spendCalls()).toBe(2);
  });

  test('the drawer\'s three Spending lines: days, the counting window and the money outside it', async ({ page }) => {
    const fake = await openAdmin(page, { advocate: true });
    await page.getByRole('button', { name: ADVOCATE, exact: true }).click();
    const drawer = page.getByRole('dialog', { name: `Advocate ${ADVOCATE}` });
    await expect(drawer).toBeVisible();

    const lines = drawer.locator('.admin-drawer__spend-lines p');
    await expect(lines).toHaveCount(3);
    expect(await lines.allTextContents()).toEqual([
      '5 days since the period began, used on 2 days.',
      'Counting since 10 Dec 2026. This allowance would end on 9 Jan 2027, at $25.00 or at 100 drafts, whichever comes first.',
      'Outside the current allowance: $1.50.',
    ]);
    expect(fake.spendCalls()).toBe(1);
  });

  test('an answer with unreadable names the advocate', async ({ page }) => {
    const fake = await openAdmin(page);
    fake.setSpend({ ...SPEND, unreadable: { emails: [SECOND], split: false } });
    const section = await openSpend(page);
    await expect(section.getByRole('status')).toHaveText(
      `Could not be read and shown as zero: ${SECOND}.`,
    );
    // The figures still show beside the line.
    await expect(section.locator('table.admin-spend__table--advocates tbody tr')).toHaveCount(2);
  });

  test('shows Limits reached: under the rule on a stop, under the off a would-have-stopped, and one plain line when empty', async ({ page }) => {
    const fake = await openAdmin(page);
    const ON: AdminSpendResponse = {
      ...SPEND,
      ruleOn: true,
      limitHits: [
        { email: ADVOCATE, limit: 'period_dollars', count: 2, lastMs: Date.UTC(2026, 11, 14, 10, 0), dry: false },
      ],
    };
    fake.setSpend(ON);
    await openSpend(page);
    const hits = spending(page).locator('.admin-limit-hits');
    await expect(hits.getByRole('heading', { name: 'Limits reached' })).toBeVisible();
    const table = hits.locator('table.admin-limit-hits__table');
    await expect(table.locator('tbody tr')).toHaveCount(1);
    expect(await cellsOf(table.locator('tbody tr').first())).toEqual([
      'Dollars of the allowance', '2', '14 Dec 2026, 3:30 pm', 'Stopped',
    ]);
    await expect(hits.locator('.admin-limit-hits__note')).toHaveCount(0);
    await expect(hits.locator('.admin-limit-hits__empty')).toHaveCount(0);

    // Hide, then Show again: the relay now answers with the rule off and a dry hit.
    await spending(page).getByRole('button', { name: 'Hide', exact: true }).click();
    fake.setSpend({
      ...SPEND,
      ruleOn: false,
      limitHits: [
        { email: SECOND, limit: 'day_drafts', count: 4, lastMs: Date.UTC(2026, 11, 19, 10, 15), dry: true },
      ],
    });
    await openSpend(page);
    await expect(hits.locator('.admin-limit-hits__note')).toHaveText('Only a trial count: nobody was stopped.');
    await expect(hits.locator('table.admin-limit-hits__table tbody tr')).toHaveCount(1);
    expect(await cellsOf(hits.locator('table.admin-limit-hits__table tbody tr').first())).toEqual([
      'Drafts in one day', '4', '19 Dec 2026, 3:45 pm', 'Would have stopped',
    ]);

    // No hits at all: one plain line and no table.
    await spending(page).getByRole('button', { name: 'Hide', exact: true }).click();
    fake.setSpend({ ...SPEND, ruleOn: true, limitHits: [] });
    await openSpend(page);
    await expect(hits.locator('.admin-limit-hits__empty')).toHaveText('No limit has been reached.');
    await expect(hits.locator('table.admin-limit-hits__table')).toHaveCount(0);
  });

  test('shows the period number and carries renewed by only when the answer has it', async ({ page }) => {
    const fake = await openAdmin(page);
    await openSpend(page);
    const section = spending(page);
    // The plain answer has only the period number.
    await expect(section.locator('p.admin-quiet').filter({ hasText: 'Period 1.' })).toHaveCount(2);
    await expect(section.getByText(/Renewed by:/)).toHaveCount(0);
    await expect(section.getByText(/Past periods:/)).toHaveCount(0);

    // An answer with the optional renewedBy shows it (the spend parser refuses unknown period keys, so no
    // historyCount is sent: parsePeriodView rebuilds only its known fields).
    await section.getByRole('button', { name: 'Hide', exact: true }).click();
    fake.setSpend({
      ...SPEND,
      periods: [{
        ...SPEND.periods[0]!,
        period: { ...PERIOD_A, renewedBy: 'admin' } as PeriodView & { renewedBy: string },
      }],
    });
    await openSpend(page);
    await expect(section.getByText(/Renewed by: admin\./)).toBeVisible();
  });

  test('the existing accessibility checks pass on the open section', async ({ page }) => {
    await openAdmin(page);
    await openSpend(page);
    expect(await sectionA11yProblems(page)).toEqual([]);
  });
});

test.describe('admin page: Spending at 1440x900', () => {
  test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

  test('shows Limits reached under the rule off with no sideways scroll and takes a screenshot', async ({ page }) => {
    mkdirSync(SHOTS, { recursive: true });
    const fake = await openAdmin(page);
    fake.setSpend({
      ...SPEND,
      ruleOn: false,
      limitHits: [{ email: ADVOCATE, limit: 'hour_dollars', count: 3, lastMs: Date.UTC(2026, 11, 14, 10, 0), dry: true }],
    });
    await openSpend(page);
    await expect(spending(page).locator('.admin-limit-hits__table')).toBeVisible();
    expect(await sideways(page)).toBeLessThanOrEqual(1);
    expect(await wordBreakProblems(page)).toEqual([]);
    await page.screenshot({ path: join(SHOTS, 'admin-spend-laptop-1440-limit-hits.png'), fullPage: true });
  });

  test('takes screenshots of the open section and the open drawer, with no sideways scroll and no word broken', async ({ page }) => {
    mkdirSync(SHOTS, { recursive: true });
    await openAdmin(page, { advocate: true });
    await openSpend(page);
    expect(await sideways(page)).toBeLessThanOrEqual(1);
    expect(await wordBreakProblems(page)).toEqual([]);
    await page.screenshot({ path: join(SHOTS, 'admin-spend-laptop-1440-open.png'), fullPage: true });

    await page.getByRole('button', { name: ADVOCATE, exact: true }).click();
    const drawer = page.getByRole('dialog', { name: `Advocate ${ADVOCATE}` });
    await expect(drawer.locator('.admin-drawer__spend-lines p')).toHaveCount(3);
    await page.screenshot({ path: join(SHOTS, 'admin-spend-laptop-1440-drawer.png'), fullPage: true });
  });
});

test.describe('admin page: Spending at 1280x800', () => {
  test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });

  test('nothing scrolls sideways and the headings and e-mails stay whole at 1280', async ({ page }) => {
    await openAdmin(page, { advocate: true });
    await openSpend(page);
    expect(await sideways(page)).toBeLessThanOrEqual(1);
    expect(await wordBreakProblems(page)).toEqual([]);
  });
});

test.describe('admin page: Spending at 390x844', () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

  test('shows Limits reached as cards in both states with no sideways scroll and takes a screenshot', async ({ page }) => {
    mkdirSync(SHOTS, { recursive: true });
    const fake = await openAdmin(page);
    fake.setSpend({
      ...SPEND,
      ruleOn: true,
      limitHits: [{ email: ADVOCATE, limit: 'period_dollar' + 's', count: 2, lastMs: Date.UTC(2026, 11, 14, 10, 0), dry: false }],
    });
    await openSpend(page);
    const hits = spending(page).locator('.admin-limit-hits');
    await expect(hits.locator('table.admin-limit-hits__table')).toBeVisible();
    await expect(hits.getByText('Dollars of the allowance')).toBeVisible();
    await expect(hits.getByText('Stopped')).toBeVisible();
    expect(await sideways(page)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: join(SHOTS, 'admin-spend-phone-390-limit-hits.png'), fullPage: true });
  });

  test('nothing scrolls sideways with the section open or the drawer open, and takes phone screenshots', async ({ page }) => {
    mkdirSync(SHOTS, { recursive: true });
    await openAdmin(page, { advocate: true });
    await openSpend(page);
    expect(await sideways(page)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: join(SHOTS, 'admin-spend-phone-390-open.png'), fullPage: true });

    await page.getByRole('button', { name: ADVOCATE, exact: true }).click();
    const drawer = page.getByRole('dialog', { name: `Advocate ${ADVOCATE}` });
    await expect(drawer.locator('.admin-drawer__spend-lines p')).toHaveCount(3);
    expect(await sideways(page)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: join(SHOTS, 'admin-spend-phone-390-drawer.png'), fullPage: true });
  });
});
