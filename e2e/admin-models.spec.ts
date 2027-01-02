// The admin page's AI models card in a real browser: read on mount, three rows in plain words with the answered
// model warning on the first, the settings line with the month, the other models part, rows as cards at 360 px
// with nothing scrolling sideways, a 404 that hides the card and never signs the admin out, and the message with
// Try again on a damaged answer, a 503 and a dropped connection. Only the outside world is faked: the admin's
// Google redirect and the relay's /v1/admin/* answers, with invented model names and numbers. The page, its
// layout and its words are the real ones.
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Locator, type Page, type Route } from '@playwright/test';

const EMAIL = ['owner', 'example.com'].join('@');
const ADVOCATE = ['advocate', 'example.com'].join('@');
const NOW = Date.UTC(2030, 0, 15, 10, 15);
const SHOTS = join(tmpdir(), 'admin-models');

interface AdminModelsRow {
  fn: string; task: string; model: string | null; level: string | null
  calls: number | null; microUsd: number | null; answeredModel: string | null
}
interface AdminModelsOther {
  fn: string; model: string; calls: number; microUsd: number; answeredModel: string | null
}
type ModelsSource = 'settings_file' | 'panel' | 'damaged' | (string & {});
interface AdminModelsSwitchFact {
  prices: { inputPerMillionUsd: number; outputPerMillionUsd: number
    cacheReadPerMillionUsd: number | null; cacheWritePerMillionUsd: number | null } | null;
  level: string | null;
  hasPrevious: boolean;
  rev: number;
}
interface AdminModelsResponse {
  month: string; source: ModelsSource; rows: AdminModelsRow[]; otherModels: AdminModelsOther[]
  switching?: Record<string, AdminModelsSwitchFact>
}

/** The group a function belongs to (the page's own rule, invented names). */
const fnGroup = (fn: string): string => {
  if (fn === 'extract') return 'facts';
  if ((fn.startsWith('section.') && fn.length > 'section.'.length)
    || (fn.startsWith('doc.') && fn.length > 'doc.'.length)) return 'draft';
  if (fn.startsWith('reading.') && fn.length > 'reading.'.length) return 'read';
  if (fn === 'revise' || fn === 'revise.changes') return 'change';
  if (fn === 'support_check') return 'support';
  return 'read';
};

const SWITCH_PRICES = { inputPerMillionUsd: 3, outputPerMillionUsd: 15, cacheReadPerMillionUsd: 0.3, cacheWritePerMillionUsd: 3.75 };
const switchFacts = (rev: number, hasPrevious: boolean): Record<string, AdminModelsSwitchFact> => ({
  draft: { prices: SWITCH_PRICES, level: 'high', hasPrevious, rev },
  facts: { prices: SWITCH_PRICES, level: 'high', hasPrevious, rev },
  change: { prices: SWITCH_PRICES, level: 'high', hasPrevious, rev },
  support: { prices: SWITCH_PRICES, level: 'high', hasPrevious, rev },
  read: { prices: SWITCH_PRICES, level: 'medium', hasPrevious, rev },
});

// Invented models for the switch walk: family words from the version id, nothing real.
const MODELS_SWITCH: AdminModelsResponse = {
  month: '2030-01',
  source: 'settings_file',
  rows: [
    { fn: 'extract', task: 'extract', model: 'model-sonnet-v1', level: 'high', calls: 2, microUsd: 300,
      answeredModel: null },
    { fn: 'section.grounds', task: 'draft_section', model: 'model-opus-v1', level: 'high', calls: 1, microUsd: 90,
      answeredModel: null },
    { fn: 'reading.summary', task: 'reading_summary', model: 'model-sonnet-v1', level: 'medium', calls: null,
      microUsd: null, answeredModel: null },
  ],
  otherModels: [],
  switching: switchFacts(1, false),
};
const SWITCH_OFFER = { id: 'model-sonnet-v2', displayName: 'Newer Sonnet Model', line: 'sonnet', createdAt: '2030-01-14T20:00:00Z' };

// The example answer of the relay notes, invented.
const MODELS: AdminModelsResponse = {
  month: '2030-01',
  source: 'settings_file',
  rows: [
    { fn: 'extract', task: 'extract', model: 'model-b', level: 'low', calls: 2, microUsd: 300,
      answeredModel: 'model-answered-a' },
    { fn: 'reading.summary', task: 'reading_summary', model: 'model-t', level: 'medium', calls: null, microUsd: null,
      answeredModel: null },
    { fn: 'section.grounds', task: 'draft_section', model: 'model-a', level: 'high', calls: 3, microUsd: 90,
      answeredModel: null },
  ],
  otherModels: [
    { fn: 'extract', model: 'model-old', calls: 1, microUsd: 50, answeredModel: null },
    { fn: 'ghost.fn', model: 'model-a', calls: 4, microUsd: 70, answeredModel: 'model-answered-b' },
  ],
};

const audit = [
  { id: '2030-01:1', atMs: NOW - 3_600_000, by: EMAIL, action: 'pause', outcome: 'applied', email: null,
    service: 'ik', kind: null, amount: null, paused: true },
];
const auditPage = { rows: audit, next: null };
const errorsPage = { days: [{ day: '2030-01-15', counts: { quota_exceeded: 2 } }] };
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

const overview = (): unknown => ({
  refreshedAtMs: NOW,
  meters: {
    drafting: { used: 3_000_000, ceiling: 20_000_000 },
    ik: { used: 1_500_000, ceiling: 20_000_000 },
    dictation: { used: 300, ceiling: 12_000 },
  },
  paused: { drafting: false, ik: false, dictation: false },
  pausedAll: false,
  audit,
  advocates: [],
});

/** One queued answer for /v1/admin/models: a status and body, or a dropped connection. */
type QueuedAnswer = { status: number; body: unknown } | { abort: true };

// M3c: /v1/admin/models-list answers, invented.
interface AdminVersionNews {
  offered: { id: string; displayName: string; line: string; createdAt: string }[];
  warnings: { model: string; kind: 'stops_on' | 'date_passed' | 'stopped' | 'not_listed'; date: string | null }[];
}
interface AdminModelsListAnswer {
  lastGoodAtMs: number | null;
  failed: boolean;
  news: AdminVersionNews;
}
const OFFER = { id: 'model-new-1', displayName: 'Newer Draft Model', line: 'line-a', createdAt: '2030-01-14T20:00:00Z' };

interface FakeOptions {
  /** The first answers to /v1/admin/models; later reads get the fake's own models answer. */
  modelsQueue?: QueuedAnswer[];
  /** The models answer the fake gives once the queue is empty. */
  models?: AdminModelsResponse;
  /** The answers to /v1/admin/models-list; without one the path answers 404, as an older relay does. */
  news?: AdminModelsListAnswer;
  /** The first answers to /v1/admin/models-list; later reads get the fake's own news answer. */
  newsQueue?: QueuedAnswer[];
}

interface Fake {
  /** The number of POST /v1/admin/models requests the page has sent. */
  modelsCalls(): number;
  /** Replaces the answer the next models read gives. */
  setModels(next: AdminModelsResponse): void;
  /** The number of POST /v1/admin/models-list requests the page has sent. */
  newsCalls(): number;
  /** The bodies sent to /v1/admin/models-list, in order. */
  newsBodies(): unknown[];
  /** The bodies sent to /v1/admin/models/switch, in order. */
  switchBodies(): unknown[];
}

/** Fakes the relay's admin answers and Google's redirect, then signs in. */
const openAdmin = async (page: Page, options: FakeOptions = {}): Promise<Fake> => {
  let models = options.models ?? MODELS;
  let previousModels: AdminModelsResponse | null = null;
  const queue: QueuedAnswer[] = [...(options.modelsQueue ?? [])];
  let modelsCalls = 0;
  const news = options.news;
  const newsQueue: QueuedAnswer[] = [...(options.newsQueue ?? [])];
  let newsCalls = 0;
  const newsBodies: unknown[] = [];
  const switchBodies: unknown[] = [];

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
    if (path === 'models') {
      modelsCalls += 1;
      const queued = queue.shift();
      if (queued !== undefined) {
        if ('abort' in queued) return route.abort('failed');
        return answer(queued.status, queued.body);
      }
      return answer(200, models);
    }
    if (path === 'models-list') {
      newsCalls += 1;
      newsBodies.push(body);
      const queued = newsQueue.shift();
      if (queued !== undefined) {
        if ('abort' in queued) return route.abort('failed');
        return answer(queued.status, queued.body);
      }
      if (news !== undefined) return answer(200, news);
      return answer(404, { error: { code: 'not_found', message: 'generic' } });
    }
    if (path === 'models/test') {
      let inputUsd = 0;
      let outputUsd = 0;
      try {
        const prices = body['prices'] as { inputPerMillionUsd?: number; outputPerMillionUsd?: number } | undefined;
        inputUsd = Number(prices?.inputPerMillionUsd ?? 0);
        outputUsd = Number(prices?.outputPerMillionUsd ?? 0);
      } catch { /* invented fallback below */ }
      const cost = 3 * (inputUsd * 2000 + outputUsd * 500) / 1_000_000;
      return answer(200, { passed: true, reason: null, costUsd: Math.round(cost * 1_000_000) / 1_000_000, testedAtMs: NOW });
    }
    if (path === 'models/switch' || path === 'models/back') {
      if (path === 'models/switch') switchBodies.push(body);
      const nextRev = Number(body['rev'] ?? 0) + 1;
      const group = String(body['group'] ?? '');
      const switching = { ...(models.switching ?? {}) };
      const old = switching[group];
      if (path === 'models/switch') {
        previousModels = models;
        switching[group] = {
          prices: (body['prices'] as AdminModelsSwitchFact['prices']) ?? null,
          level: (body['level'] as string | null) ?? null, hasPrevious: true, rev: nextRev,
        };
        models = {
          ...models,
          rows: models.rows.map((r) => (fnGroup(r.fn) === group
            ? { ...r, model: String(body['model'] ?? r.model), level: (body['level'] as string | null) ?? r.level }
            : r)),
          switching,
        };
      } else {
        switching[group] = { prices: old?.prices ?? null, level: old?.level ?? null, hasPrevious: false, rev: nextRev };
        models = { ...(previousModels ?? models), switching };
      }
      return answer(200, { applied: true, rev: nextRev });
    }
    if (path === 'overview') return answer(200, overview());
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
    modelsCalls: () => modelsCalls,
    setModels: (next: AdminModelsResponse) => { models = next; },
    newsCalls: () => newsCalls,
    newsBodies: () => newsBodies,
    switchBodies: () => switchBodies,
  };
};

/** The AI models section of the admin page, or null when it is not shown. */
const modelsSection = (page: Page): Locator => page.locator('section[aria-label="AI models"]');

/** Nothing scrolls sideways. */
const sideways = (page: Page): Promise<number> => page.evaluate<number>(
  'document.documentElement.scrollWidth - window.innerWidth',
);

/** The first (models) table of the card. */
const mainTable = (page: Page): Locator => modelsSection(page).locator('table.admin-models__table').first();

const bodyRows = (page: Page): Locator => mainTable(page).locator('tbody tr');

test.describe('admin page: AI models card', () => {
  test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });

  test('shows three rows, two other models and the warning on the first row, read-only, at 1280 px', async ({ page }) => {
    mkdirSync(SHOTS, { recursive: true });
    const fake = await openAdmin(page);
    const section = modelsSection(page);
    await expect(section).toBeVisible();
    await expect(fake.modelsCalls()).toBeGreaterThanOrEqual(1);
    await expect(bodyRows(page)).toHaveCount(3);
    const first = bodyRows(page).first();
    await expect(first).toContainText('Find facts in papers');
    await expect(first).toContainText('model-b');
    await expect(first).toContainText('The last answer came from model-answered-a, not from the version set here.');
    await expect(bodyRows(page).nth(1)).toContainText('Draft sections and other papers');
    await expect(bodyRows(page).nth(2)).toContainText('Read a document');
    await expect(bodyRows(page).nth(2)).toContainText('Not counted yet');
    await expect(section.getByText("These settings come from the server's settings file.")).toBeVisible();
    await expect(section.getByText(/2030-01/)).toBeVisible();
    await expect(section.getByText('Used this month with another model')).toBeVisible();
    await expect(section.locator('table.admin-models__table--others tbody tr')).toHaveCount(2);
    // Read only: no control inside the card.
    await expect(section.getByRole('button')).toHaveCount(0);
    expect(await sideways(page)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `${SHOTS}/admin-models-1280.png`, fullPage: true });
  });

  test('shows every row as not counted yet when no counts came, with no other models part', async ({ page }) => {
    await openAdmin(page, {
      models: {
        ...MODELS,
        rows: MODELS.rows.map((row) => ({ ...row, calls: null, microUsd: null, answeredModel: null })),
        otherModels: [],
      },
    });
    const section = modelsSection(page);
    await expect(bodyRows(page)).toHaveCount(3);
    for (let i = 0; i < 3; i += 1) {
      await expect(bodyRows(page).nth(i)).toContainText('Not counted yet');
    }
    await expect(section.getByText('Used this month with another model')).toHaveCount(0);
  });

  test('makes two rows for a group when one member has another model', async ({ page }) => {
    await openAdmin(page, {
      models: {
        month: '2030-01', source: 'settings_file',
        rows: [
          { fn: 'section.one', task: 'draft_section', model: 'model-a', level: 'high', calls: 2, microUsd: 10_000_000,
            answeredModel: null },
          { fn: 'section.two', task: 'draft_section', model: 'model-b', level: 'low', calls: 1, microUsd: 5_000_000,
            answeredModel: null },
        ],
        otherModels: [],
      },
    });
    await expect(bodyRows(page)).toHaveCount(2);
    await expect(bodyRows(page).nth(0)).toContainText('Draft sections and other papers');
    await expect(bodyRows(page).nth(0)).toContainText('model-a');
    await expect(bodyRows(page).nth(1)).toContainText('Draft sections and other papers');
    await expect(bodyRows(page).nth(1)).toContainText('model-b');
  });

  test('a 404 for the models read hides the card and never signs the admin out', async ({ page }) => {
    await openAdmin(page, { modelsQueue: [{ status: 404, body: { error: { code: 'not_found', message: 'generic' } } }] });
    await expect(page.getByRole('heading', { name: 'Arzi Admin' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Refresh' })).toBeVisible();
    await expect(modelsSection(page)).toHaveCount(0);
    await expect(page.getByText('This page is not available.')).toHaveCount(0);
  });

  test('shows the panel words when the settings come from this panel', async ({ page }) => {
    await openAdmin(page, { models: { ...MODELS, source: 'panel' } });
    const section = modelsSection(page);
    await expect(section.getByText('These settings come from this panel.')).toBeVisible();
    await expect(section.getByText("These settings come from the server's settings file.")).toHaveCount(0);
    await expect(section.getByRole('button')).toHaveCount(0);
    expect(await sideways(page)).toBeLessThanOrEqual(1);
  });

  test('shows the red damaged line when the saved settings cannot be read', async ({ page }) => {
    await openAdmin(page, { models: { ...MODELS, source: 'damaged' } });
    const section = modelsSection(page);
    const line = section.getByText("The saved settings can't be read. Arzi uses the server's settings file.");
    await expect(line).toBeVisible();
    await expect(line).toHaveClass(/admin-models__note--damaged/);
    await expect(section.getByRole('button')).toHaveCount(0);
    expect(await sideways(page)).toBeLessThanOrEqual(1);
  });

  test('a damaged answer and a 503 show the message; Try again works and the rest of the page works', async ({ page }) => {
    const fake = await openAdmin(page, {
      modelsQueue: [
        { status: 503, body: { error: { code: 'upstream_unavailable', message: 'x' } } },
        { status: 200, body: { ...MODELS, rows: 'x' } },
      ],
    });
    const section = modelsSection(page);
    await expect(section.getByText('The AI models could not be read.')).toBeVisible();
    await section.getByRole('button', { name: 'Try again' }).click();
    await expect(section.getByText('The AI models could not be read.')).toBeVisible();
    await expect.poll(() => fake.modelsCalls()).toBe(2);
    // The page still works while the card failed: the meters are there and Refresh answers.
    await expect(page.locator('.admin-meter').first()).toBeVisible();
    await section.getByRole('button', { name: 'Try again' }).click();
    await expect(bodyRows(page)).toHaveCount(3);
    await expect(section.getByText('The AI models could not be read.')).toHaveCount(0);
    await expect.poll(() => fake.modelsCalls()).toBe(3);
  });

  test('a dropped connection shows the same message and Try again works', async ({ page }) => {
    const fake = await openAdmin(page, { modelsQueue: [{ abort: true }] });
    const section = modelsSection(page);
    await expect(section.getByText('The AI models could not be read.')).toBeVisible();
    await section.getByRole('button', { name: 'Try again' }).click();
    await expect(bodyRows(page)).toHaveCount(3);
    await expect.poll(() => fake.modelsCalls()).toBe(2);
  });
});

test.describe('admin page: AI models card at 375x800', () => {
  test.use({ viewport: { width: 375, height: 800 }, deviceScaleFactor: 2 });

  test('shows the rows as cards with no sideways scroll and takes the 375 screenshot', async ({ page }) => {
    mkdirSync(SHOTS, { recursive: true });
    await openAdmin(page);
    const section = modelsSection(page);
    await expect(section).toBeVisible();
    await expect(bodyRows(page)).toHaveCount(3);
    const headShown = await page.evaluate<string>(
      'getComputedStyle(document.querySelector(\'section[aria-label="AI models"] table.admin-models__table thead\')).display',
    );
    expect(headShown).toBe('none');
    await expect(section).toContainText('Find facts in papers');
    await expect(section).toContainText('Used this month with another model');
    expect(await sideways(page)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `${SHOTS}/admin-models-375.png`, fullPage: true });
  });
});

test.describe('admin page: AI models news (M3c)', () => {
  test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });

  test('one offered version, one request {check: false} on opening, Last checked, no sideways scroll', async ({ page }) => {
    const fake = await openAdmin(page, {
      news: { lastGoodAtMs: NOW, failed: false, news: { offered: [OFFER], warnings: [] } },
    });
    const section = modelsSection(page);
    await expect(section.getByText('New version available: Newer Draft Model (model-new-1), since 15 Jan 2030.'))
      .toBeVisible();
    await expect(section.getByText('Last checked: 15 Jan 2030, 3:45 PM')).toBeVisible();
    await expect(section.getByRole('status')).toContainText('Last checked: 15 Jan 2030, 3:45 PM');
    await expect.poll(() => fake.newsCalls()).toBe(1);
    expect(fake.newsBodies()).toEqual([{ check: false }]);
    expect(await sideways(page)).toBeLessThanOrEqual(1);
  });

  test('one warning line, and nothing offered keeps no "No new version" line', async ({ page }) => {
    await openAdmin(page, {
      news: {
        lastGoodAtMs: NOW, failed: false,
        news: { offered: [], warnings: [{ model: 'model-b', kind: 'stops_on', date: '1 Feb 2030' }] },
      },
    });
    const section = modelsSection(page);
    await expect(section.getByText('model-b: this version stops on 1 Feb 2030.')).toBeVisible();
    await expect(section.getByText('No new version. Nothing stops soon.')).toHaveCount(0);
    await expect(section.getByText('Last checked: 15 Jan 2030, 3:45 PM')).toBeVisible();
    expect(await sideways(page)).toBeLessThanOrEqual(1);
  });

  test('Check now sends {check: true} and shows the new answer', async ({ page }) => {
    const fake = await openAdmin(page, {
      newsQueue: [
        { status: 200, body: { lastGoodAtMs: NOW, failed: false, news: { offered: [], warnings: [] } } },
        { status: 200, body: { lastGoodAtMs: NOW, failed: false, news: { offered: [OFFER], warnings: [] } } },
      ],
    });
    const section = modelsSection(page);
    await expect(section.getByText('No new version. Nothing stops soon.')).toBeVisible();
    await section.getByRole('button', { name: 'Check now' }).click();
    await expect(section.getByText('New version available: Newer Draft Model (model-new-1), since 15 Jan 2030.'))
      .toBeVisible();
    await expect.poll(() => fake.newsCalls()).toBe(2);
    expect(fake.newsBodies()).toEqual([{ check: false }, { check: true }]);
    await expect(section.getByRole('button', { name: 'Check now' })).toBeEnabled();
    expect(await sideways(page)).toBeLessThanOrEqual(1);
  });

  test('a failed check shows the failure line and keeps the older news with its time', async ({ page }) => {
    const fake = await openAdmin(page, {
      newsQueue: [
        { status: 200, body: { lastGoodAtMs: NOW, failed: false, news: { offered: [OFFER], warnings: [] } } },
        { status: 200, body: { lastGoodAtMs: NOW, failed: true, news: { offered: [OFFER], warnings: [] } } },
      ],
    });
    const section = modelsSection(page);
    await expect(section.getByText('New version available: Newer Draft Model (model-new-1), since 15 Jan 2030.'))
      .toBeVisible();
    await section.getByRole('button', { name: 'Check now' }).click();
    await expect(section.getByText('The check failed. Nothing was changed.')).toBeVisible();
    await expect(section.getByText('New version available: Newer Draft Model (model-new-1), since 15 Jan 2030.'))
      .toBeVisible();
    await expect(section.getByText('Last checked: 15 Jan 2030, 3:45 PM')).toBeVisible();
    await expect.poll(() => fake.newsCalls()).toBe(2);
  });
});

const SWITCH_ON = (process.env.VITE_MODELS_SWITCH ?? '').trim() === 'on';

/** One switch walk with the mouse: open, type prices, test, reason, switch, see the new version, go back. */
const switchWalk = async (page: Page): Promise<void> => {
  const fake = await openAdmin(page, {
    models: MODELS_SWITCH,
    news: { lastGoodAtMs: NOW, failed: false, news: { offered: [SWITCH_OFFER], warnings: [] } },
  });
  const facts = bodyRows(page).filter({ hasText: 'Find facts in papers' });
  await expect(facts.getByRole('button', { name: 'Try it' })).toBeVisible();
  await expect(facts.getByRole('button', { name: 'Go back' })).toHaveCount(0);
  await facts.getByRole('button', { name: 'Try it' }).click();
  await facts.getByLabel('Input price per million tokens (USD)').fill('4');
  await facts.getByLabel('Output price per million tokens (USD)').fill('16');
  await facts.getByRole('button', { name: 'Run the test' }).click();
  await expect(facts.getByText(/Passed\. Cost: \$/)).toBeVisible();
  await facts.getByLabel('Why do you switch without a comparison?')
    .fill('A newer version is cheaper and faster here.');
  await facts.getByRole('button', { name: 'Switch' }).click();
  await expect.poll(() => fake.switchBodies().length).toBe(1);
  expect(fake.switchBodies()[0]).toMatchObject({
    group: 'facts', model: 'model-sonnet-v2', rev: 1,
    reason: 'A newer version is cheaper and faster here.',
    prices: { inputPerMillionUsd: 4, outputPerMillionUsd: 16 },
  });
  await expect(facts).toContainText('model-sonnet-v2');
  await expect(facts.getByRole('button', { name: 'Go back' })).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(1);
  await facts.getByRole('button', { name: 'Go back' }).click();
  await expect(facts).toContainText('model-sonnet-v1');
  await expect(facts.getByRole('button', { name: 'Go back' })).toHaveCount(0);
  expect(await sideways(page)).toBeLessThanOrEqual(1);
};

/** The focused element as Tag|label|text, for a keyboard-only walk. */
const activeName = (page: Page): Promise<string> => page.evaluate<string>(`(() => {
  const a = document.activeElement;
  if (!(a instanceof HTMLElement)) return '';
  const label = a.getAttribute('aria-label') ?? ((a.labels && a.labels[0]) ? a.labels[0].textContent : '') ?? '';
  return [a.tagName, label, a.textContent || ''].join('|');
})()`);

/** Press Tab until the focused element's label or text matches. */
const tabTo = async (page: Page, text: string | RegExp): Promise<void> => {
  for (let i = 0; i < 400; i += 1) {
    await page.keyboard.press('Tab');
    const name = await activeName(page);
    if (typeof text === 'string' ? name.includes(text) : text.test(name)) return;
  }
  throw new Error(`no keyboard focus on ${String(text)}`);
};

test.describe('admin page: AI version switch (VITE_MODELS_SWITCH=on)', () => {
  test.skip(!SWITCH_ON, 'Run with VITE_MODELS_SWITCH=on: the switch part is read when the dev server starts.');
  test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });

  test('1280 px: open, type prices, Test, passed with its cost, reason, Switch, new version, Go back, no sideways scroll', async ({ page }) => {
    await switchWalk(page);
  });

  test('375 px: the same walk with no sideways scroll', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await switchWalk(page);
  });

  test('keyboard only: Tab and Enter through Try it, the prices, the test, the reason, Switch and Go back', async ({ page }) => {
    await openAdmin(page, {
      models: MODELS_SWITCH,
      news: { lastGoodAtMs: NOW, failed: false, news: { offered: [SWITCH_OFFER], warnings: [] } },
    });
    const facts = bodyRows(page).filter({ hasText: 'Find facts in papers' });
    await tabTo(page, 'Try it');
    await page.keyboard.press('Enter');
    await tabTo(page, 'Input price per million tokens');
    await page.keyboard.press('Control+A');
    await page.keyboard.type('4');
    await tabTo(page, 'Output price per million tokens');
    await page.keyboard.press('Control+A');
    await page.keyboard.type('16');
    await tabTo(page, 'Run the test');
    await page.keyboard.press('Enter');
    await expect(facts.getByText(/Passed\. Cost: \$/)).toBeVisible();
    await tabTo(page, 'Why do you switch without a comparison');
    await page.keyboard.type('A newer version is cheaper and faster here.');
    await tabTo(page, 'Switch');
    await page.keyboard.press('Enter');
    await expect(facts).toContainText('model-sonnet-v2');
    await expect(facts.getByRole('button', { name: 'Go back' })).toBeVisible();
    await tabTo(page, 'Go back');
    await page.keyboard.press('Enter');
    await expect(facts).toContainText('model-sonnet-v1');
    expect(await sideways(page)).toBeLessThanOrEqual(1);
  });
});

test.describe('admin page: AI models news at 375x800', () => {
  test.use({ viewport: { width: 375, height: 800 }, deviceScaleFactor: 2 });

  test('a long offered name and a long warning wrap with no sideways scroll', async ({ page }) => {
    mkdirSync(SHOTS, { recursive: true });
    await openAdmin(page, {
      news: {
        lastGoodAtMs: NOW, failed: false,
        news: {
          offered: [{
            id: 'model-new-with-a-very-long-invented-identifier-0001',
            displayName: 'A Very Long Invented Drafting Model Display Name That Must Wrap Inside The Card',
            line: 'line-a', createdAt: '2030-01-14T20:00:00Z',
          }],
          warnings: [{
            model: 'model-in-use-with-a-very-long-invented-identifier-0002',
            kind: 'not_listed', date: null,
          }],
        },
      },
    });
    const section = modelsSection(page);
    await expect(section.getByText(/New version available: A Very Long Invented Drafting Model Display Name/))
      .toBeVisible();
    await expect(section.getByText('model-in-use-with-a-very-long-invented-identifier-0002: this version isn\'t in the list any more. Please check.'))
      .toBeVisible();
    await expect(section.getByRole('button', { name: 'Check now' })).toBeVisible();
    await expect(section.getByRole('status')).toContainText('Last checked: 15 Jan 2030, 3:45 PM');
    expect(await sideways(page)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `${SHOTS}/admin-models-news-375.png`, fullPage: true });
  });
});
