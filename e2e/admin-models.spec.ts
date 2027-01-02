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
interface AdminModelsResponse {
  month: string; source: 'settings_file'; rows: AdminModelsRow[]; otherModels: AdminModelsOther[]
}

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

interface FakeOptions {
  /** The first answers to /v1/admin/models; later reads get the fake's own models answer. */
  modelsQueue?: QueuedAnswer[];
  /** The models answer the fake gives once the queue is empty. */
  models?: AdminModelsResponse;
}

interface Fake {
  /** The number of POST /v1/admin/models requests the page has sent. */
  modelsCalls(): number;
  /** Replaces the answer the next models read gives. */
  setModels(next: AdminModelsResponse): void;
}

/** Fakes the relay's admin answers and Google's redirect, then signs in. */
const openAdmin = async (page: Page, options: FakeOptions = {}): Promise<Fake> => {
  let models = options.models ?? MODELS;
  const queue: QueuedAnswer[] = [...(options.modelsQueue ?? [])];
  let modelsCalls = 0;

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

  test('a damaged answer and a 503 show the message; Try again works and the rest of the page works', async ({ page }) => {
    const fake = await openAdmin(page, {
      modelsQueue: [
        { status: 503, body: { error: { code: 'upstream_unavailable', message: 'x' } } },
        { status: 200, body: { ...MODELS, source: 'elsewhere' } },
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

test.describe('admin page: AI models card at 360x800', () => {
  test.use({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2 });

  test('shows the rows as cards with no sideways scroll and takes the 360 screenshot', async ({ page }) => {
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
    await page.screenshot({ path: `${SHOTS}/admin-models-360.png`, fullPage: true });
  });
});
