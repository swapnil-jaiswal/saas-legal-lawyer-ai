// The advocate's drafting-allowance banner in a real browser: the near line at 75% and 80%, a stop that names the
// time the advocate can go on, a stop that names no time, Request more sent twice through POST /v1/me/request-more,
// the refusal of a sixth request on the same India day, no allowance in /v1/me leaving the page as it was, and the
// banner (with its note box open) fitting 1440, 390 and 360 px with nothing scrolling sideways. Only the outside
// world is faked: the Google sign-in script and the relay's /v1/auth/config, /v1/me and /v1/me/request-more answers,
// with invented numbers and the one sample address. The page, its layout, its controls and its words are real.
import { expect, test, type Page } from '@playwright/test';
import { EMAIL, expectNoHorizontalScroll, signIn } from './fixtures/flow';

// ---- the invented relay answers -------------------------------------------------------------------------------

type LimitKind = 'period_dollars' | 'period_drafts' | 'period_days' | 'paper_dollars' | 'hour_dollars' | 'day_dollars'
  | 'day_drafts';

interface LimitStop {
  limit: LimitKind;
  untilMs: number | null;
}

/** /v1/me `allowance` (packages/core/src/limits.ts AllowanceView): the stop list and the share used. */
interface Allowance {
  period: null;
  leftMicroUsd: number | null;
  stops: LimitStop[];
  pct: number;
}

/** 12:00 am IST on 16 May 2030 (18:30 UTC on 15 May 2030). */
const UNTIL_MIDNIGHT_IST = Date.UTC(2030, 4, 15, 18, 30);
/** 11:59 pm IST on 15 May 2030 (18:29 UTC on 15 May 2030). */
const UNTIL_LATE_IST = Date.UTC(2030, 4, 15, 18, 29);

const DAY_TEXT = "You have reached today's limit. You can go on at midnight on 16 May 2030.";
const HOUR_TEXT = 'You have reached the limit for one hour. You can go on at 11:59 pm.';
const ENDED_TEXT = 'Your drafting allowance is used up. You can still open, edit and download your drafts.';
const DOCUMENT_TEXT = 'This document has reached its safety limit. Ask for more if you need to go on.';
const NEAR_TEXT = 'You have used 80% of your drafting allowance.';
const SENT_TEXT = 'Your request was sent. You will be able to go on once it is approved.';
const FAILED_TEXT = 'The request could not be sent. Please try again.';
const NOTE_ONE = 'Please allow one more section for the invented draft.';
const NOTE_TWO = 'A second request for the same invented draft.';
const NOTE_SIX = 'A sixth request on the same day, for the invented draft.';

const allowance = (over: Partial<Allowance> = {}): Allowance => ({
  period: null,
  leftMicroUsd: null,
  stops: [],
  pct: 0,
  ...over,
});

const meBody = {
  email: EMAIL,
  month: '2026-12',
  usage: {
    month: '2026-12',
    drafts: { used: 2, limit: 10, remaining: 8 },
    summaryReview: { used: 0, limit: 15, remaining: 15 },
  },
  limits: { pagesPerDocument: 40, followUpsPerDocument: 10, followUpWarnRemaining: 3 },
};

// The fake relay echoes the page's origin, as the real relay does for ALLOWED_ORIGINS.
const cors = (origin: string) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600',
  Vary: 'Origin',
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
          b64url({ email: ${JSON.stringify(EMAIL)}, email_verified: true, sub: 'sub-e2e-allowance-0001', exp }), 'sig'].join('.');
        cb && cb({ credential: jwt });
      };
      el.appendChild(b);
    },
    prompt: () => {},
    disableAutoSelect: () => {},
  } } };
})();
`;

/** One POST /v1/me/request-more that reached the fake relay, with the status it was answered with. */
interface MorePost {
  path: string;
  body: Record<string, unknown>;
  authorization: string | null;
  status: number;
}

interface AllowanceWorld {
  /** Every POST /v1/me/request-more that reached the fake relay, in order. */
  posts: MorePost[];
  /** How many times /v1/me was read. */
  meCalls: () => number;
  /** Every off-origin request that was not one of the fakes; each one was refused. */
  escaped: string[];
  /** Changes what the next /v1/me answers carry as `allowance` (undefined: the field is left out). */
  setAllowance(next: Allowance | undefined): void;
}

interface AllowanceOptions {
  /** The `allowance` block /v1/me carries. Omitted: no allowance field at all. */
  allowance?: Allowance;
  /** Requests accepted on one India day before the relay answers 429 rate_limited (the relay's own limit is 5). */
  maxPerDay?: number;
}

/** The India day 'YYYY-MM-DD', as the relay counts its day for the five requests. */
const indiaDay = (ms: number): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(ms));

/** Fakes Google and the relay: /v1/auth/config, /v1/me (with the allowance block) and /v1/me/request-more. */
const fakeAllowanceRelay = async (page: Page, options: AllowanceOptions = {}): Promise<AllowanceWorld> => {
  const posts: MorePost[] = [];
  const escaped: string[] = [];
  const maxPerDay = options.maxPerDay ?? 5;
  let allowanceNow = options.allowance;
  let meCalls = 0;
  let day = indiaDay(Date.now());
  let sentToday = 0;

  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return route.fallback();
    escaped.push(`${url.origin}${url.pathname}`);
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
    // The older button: these tests are about the allowance banner, not about the way in.
    if (path === '/v1/auth/config' && req.method() === 'GET') {
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ oneSignIn: false }) });
    }
    if (path === '/v1/me' && req.method() === 'GET') {
      meCalls += 1;
      const body = allowanceNow === undefined ? meBody : { ...meBody, allowance: allowanceNow };
      return route.fulfill({ status: 200, headers, body: JSON.stringify(body) });
    }
    if (path === '/v1/me/request-more') {
      const raw = req.postData() ?? '';
      let body: Record<string, unknown> = {};
      try {
        const parsed: unknown = raw === '' ? {} : JSON.parse(raw);
        if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
          body = parsed as Record<string, unknown>;
        }
      } catch {
        // A body that is not JSON is recorded empty and answered 400 below.
      }
      const authorization = await req.headerValue('authorization');
      const today = indiaDay(Date.now());
      if (today !== day) {
        day = today;
        sentToday = 0;
      }
      // The relay's fifth request of an India day is the last; the sixth is refused with 429 rate_limited.
      if (req.method() !== 'POST') {
        posts.push({ path, body, authorization, status: 405 });
        return route.fulfill({
          status: 405, headers, body: JSON.stringify({ error: { code: 'method_not_allowed', message: 'x' } }),
        });
      }
      if (sentToday >= maxPerDay) {
        posts.push({ path, body, authorization, status: 429 });
        return route.fulfill({
          status: 429, headers,
          body: JSON.stringify({ error: { code: 'rate_limited', message: 'Too many requests today.' } }),
        });
      }
      sentToday += 1;
      posts.push({ path, body, authorization, status: 200 });
      return route.fulfill({
        status: 200, headers, body: JSON.stringify({ state: 'open', askedMs: Date.now() }),
      });
    }
    return route.fulfill({ status: 404, headers, body: JSON.stringify({ error: { code: 'not_found', message: 'x' } }) });
  });
  return {
    posts,
    meCalls: () => meCalls,
    escaped,
    setAllowance: (next) => { allowanceNow = next; },
  };
};

// ---- steps taken from the real screens ------------------------------------------------------------------------

const banner = (page: Page) => page.getByRole('region', { name: 'Drafting allowance' });

/** Signs in again after a reload (the older button, as the fake /v1/auth/config asks for). */
const reloadAndSignIn = async (page: Page): Promise<void> => {
  await page.reload();
  await signIn(page);
};

/** Opens the note box from Request more, types the note and presses Send request. */
const sendMore = async (page: Page, note: string): Promise<void> => {
  await page.getByRole('button', { name: 'Request more' }).click();
  const box = page.getByLabel('Note');
  await expect(box).toBeVisible();
  await box.fill(note);
  await page.getByRole('button', { name: 'Send request' }).click();
};

/** The banner shows no sum of money and no count of drafts: its words carry a percent or a time only. */
const expectNoFigures = async (page: Page): Promise<void> => {
  const text = await banner(page).innerText();
  expect(text).not.toMatch(/\$|₹|\bdollars\b|\bUSD\b|\b\d+\s+drafts?\b/);
};

// ---- the tests ------------------------------------------------------------------------------------------------

test('the near line appears at 80%, not at 75%, with the percent and no money or draft count', async ({ page }) => {
  const world = await fakeAllowanceRelay(page, { allowance: allowance({ pct: 75 }) });
  await page.goto('/');
  await signIn(page);
  expect(world.meCalls()).toBeGreaterThan(0);

  // 75% is below the line: no banner and no near words anywhere on the page.
  await expect(banner(page)).toHaveCount(0);
  await expect(page.getByText(/of your drafting allowance/)).toHaveCount(0);

  // 80% is the line: the near line shows the percent used and offers no Request more.
  world.setAllowance(allowance({ pct: 80 }));
  await reloadAndSignIn(page);
  await expect(banner(page)).toContainText(NEAR_TEXT);
  await expectNoFigures(page);
  await expect(page.getByRole('button', { name: 'Request more' })).toHaveCount(0);
  expect(world.escaped, 'nothing left the browser').toEqual([]);
});

test('a stop with a time names the hour or the next Indian midnight, and the hour offers no Request more', async ({ page }) => {
  const world = await fakeAllowanceRelay(page, {
    allowance: allowance({ pct: 100, stops: [{ limit: 'hour_dollars', untilMs: UNTIL_LATE_IST }] }),
  });
  await page.goto('/');
  await signIn(page);

  // One hour: 11:59 pm IST; a wait that ends by itself offers no Request more.
  await expect(banner(page)).toContainText(HOUR_TEXT);
  await expectNoFigures(page);
  await expect(page.getByRole('button', { name: 'Request more' })).toHaveCount(0);

  // Today: 12:00 am on the next Indian day, and the day stop does offer Request more.
  world.setAllowance(allowance({ pct: 100, stops: [{ limit: 'day_dollars', untilMs: UNTIL_MIDNIGHT_IST }] }));
  await reloadAndSignIn(page);
  await expect(banner(page)).toContainText(DAY_TEXT);
  await expectNoFigures(page);
  await expect(page.getByRole('button', { name: 'Request more' })).toBeVisible();
  expect(world.escaped, 'nothing left the browser').toEqual([]);
});

test('a stop without a time shows the ended or document words, no time, and offers Request more', async ({ page }) => {
  const world = await fakeAllowanceRelay(page, {
    allowance: allowance({ pct: 100, stops: [{ limit: 'period_dollars', untilMs: null }] }),
  });
  await page.goto('/');
  await signIn(page);

  // The period is used up: the administrator has to renew it, so no time is given.
  await expect(banner(page)).toContainText(ENDED_TEXT);
  await expect(banner(page)).not.toContainText(/go on at/);
  await expectNoFigures(page);
  await expect(page.getByRole('button', { name: 'Request more' })).toBeVisible();

  // One document: its own safety limit, again with no time, and Request more is offered.
  world.setAllowance(allowance({ pct: 100, stops: [{ limit: 'paper_dollars', untilMs: null }] }));
  await reloadAndSignIn(page);
  await expect(banner(page)).toContainText(DOCUMENT_TEXT);
  await expect(banner(page)).not.toContainText(/go on at/);
  await expect(page.getByRole('button', { name: 'Request more' })).toBeVisible();
  expect(world.escaped, 'nothing left the browser').toEqual([]);
});

test('Request more sends the limit and note twice, and the sixth request of the day is refused', async ({ page }) => {
  test.setTimeout(120_000);
  const world = await fakeAllowanceRelay(page, {
    allowance: allowance({ pct: 100, stops: [{ limit: 'paper_dollars', untilMs: null }] }),
  });
  await page.goto('/');
  await signIn(page);
  await expect(banner(page)).toContainText(DOCUMENT_TEXT);

  // Cancel closes the note box without sending anything, and nothing reached the relay.
  await page.getByRole('button', { name: 'Request more' }).click();
  await page.getByLabel('Note').fill('A cancelled note for the invented draft.');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByLabel('Note')).toHaveCount(0);
  expect(world.posts).toHaveLength(0);
  await expect(page.getByRole('button', { name: 'Request more' })).toBeVisible();

  // First request: the limit of the stop and the note go to the relay's own path, with the sign-in token.
  await sendMore(page, NOTE_ONE);
  await expect(banner(page)).toContainText(SENT_TEXT);
  expect(world.posts).toHaveLength(1);
  expect(world.posts[0]?.path).toBe('/v1/me/request-more');
  expect(world.posts[0]?.body).toEqual({ limit: 'paper_dollars', note: NOTE_ONE });
  expect(world.posts[0]?.status).toBe(200);
  expect(world.posts[0]?.authorization ?? '').toMatch(/^Bearer .+$/);
  await expect(page.getByRole('button', { name: 'Request more' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Send request' })).toHaveCount(0);

  // A second visit sends a second request, with its own note and the same limit.
  await reloadAndSignIn(page);
  await expect(banner(page)).toContainText(DOCUMENT_TEXT);
  await sendMore(page, NOTE_TWO);
  await expect(banner(page)).toContainText(SENT_TEXT);
  expect(world.posts).toHaveLength(2);
  expect(world.posts[1]?.body).toEqual({ limit: 'paper_dollars', note: NOTE_TWO });
  expect(world.posts[1]?.status).toBe(200);

  // Three more requests: the fifth of the India day is the last one the relay accepts.
  for (let i = 3; i <= 5; i += 1) {
    await reloadAndSignIn(page);
    await expect(banner(page)).toContainText(DOCUMENT_TEXT);
    await sendMore(page, `Request number ${i} for the invented draft.`);
    await expect(banner(page)).toContainText(SENT_TEXT);
  }
  expect(world.posts).toHaveLength(5);
  expect(world.posts.map((post) => post.status)).toEqual([200, 200, 200, 200, 200]);
  for (const post of world.posts) expect(Object.keys(post.body).sort()).toEqual(['limit', 'note']);

  // The sixth request of the day is refused by the relay's 429: the banner says it could not be sent and keeps the
  // typed note for another try; nothing is shown as sent.
  await reloadAndSignIn(page);
  await expect(banner(page)).toContainText(DOCUMENT_TEXT);
  await sendMore(page, NOTE_SIX);
  await expect(page.getByRole('alert')).toHaveText(FAILED_TEXT);
  await expect(banner(page)).not.toContainText(SENT_TEXT);
  await expect(page.getByLabel('Note')).toHaveValue(NOTE_SIX);
  await expect(page.getByRole('button', { name: 'Send request' })).toBeEnabled();
  expect(world.posts).toHaveLength(6);
  expect(world.posts[5]?.status).toBe(429);
  expect(world.posts[5]?.body).toEqual({ limit: 'paper_dollars', note: NOTE_SIX });
  expect(world.escaped, 'nothing left the browser').toEqual([]);
});

test('no allowance in /v1/me leaves the page as it was, with no banner and no request path', async ({ page }) => {
  const world = await fakeAllowanceRelay(page);
  await page.goto('/');
  await signIn(page);
  expect(world.meCalls()).toBeGreaterThan(0);

  await expect(banner(page)).toHaveCount(0);
  await expect(page.getByText(/of your drafting allowance/)).toHaveCount(0);
  await expect(page.getByText(/reached today's limit|reached the limit for one hour/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Request more' })).toHaveCount(0);
  expect(world.posts).toHaveLength(0);
  expect(world.escaped, 'nothing left the browser').toEqual([]);
});

test('the banner and its open note box scroll sideways at no width: 1440, 390 and 360 px', async ({ page }) => {
  test.setTimeout(120_000);
  const world = await fakeAllowanceRelay(page, {
    allowance: allowance({ pct: 100, stops: [{ limit: 'day_dollars', untilMs: UNTIL_MIDNIGHT_IST }] }),
  });
  for (const width of [1440, 390, 360]) {
    await page.setViewportSize({ width, height: 900 });
    world.setAllowance(allowance({ pct: 100, stops: [{ limit: 'day_dollars', untilMs: UNTIL_MIDNIGHT_IST }] }));
    await page.goto('/');
    await signIn(page);
    await expect(banner(page)).toContainText(DAY_TEXT);
    await expectNoHorizontalScroll(page, width, `allowance stop at ${width} px`);

    // The widest state: Request more pressed and the note box open with a long unbroken note.
    await page.getByRole('button', { name: 'Request more' }).click();
    await page.getByLabel('Note').fill('x'.repeat(200));
    const send = page.getByRole('button', { name: 'Send request' });
    await expect(send).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
    const sendWidth = (await send.boundingBox())?.width ?? 0;
    // On a laptop Send request keeps its natural width; on a phone it fills the banner.
    if (width >= 640) expect(sendWidth).toBeLessThan(300);
    else expect(sendWidth).toBeGreaterThan(250);
    await expectNoHorizontalScroll(page, width, `allowance note box at ${width} px`);

    // The near line at the same width.
    world.setAllowance(allowance({ pct: 80 }));
    await reloadAndSignIn(page);
    await expect(banner(page)).toContainText(NEAR_TEXT);
    await expectNoHorizontalScroll(page, width, `allowance near line at ${width} px`);
  }
  expect(world.escaped, 'nothing left the browser').toEqual([]);
});

test('an allowance with no stops and share 0 shows no banner', async ({ page }) => {
  const world = await fakeAllowanceRelay(page, { allowance: allowance({ pct: 0, stops: [] }) });
  await page.goto('/');
  await signIn(page);
  expect(world.meCalls()).toBeGreaterThan(0);

  await expect(banner(page)).toHaveCount(0);
  await expect(page.getByText(/drafting allowance/i)).toHaveCount(0);
  expect(world.escaped, 'nothing left the browser').toEqual([]);
});

test('the banner and its note form follow the Hindi interface at 360 px, with 44 px buttons', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 900 });
  await page.addInitScript("try { localStorage.setItem('arzi.uiLang', 'hi'); } catch {}");
  const world = await fakeAllowanceRelay(page, {
    allowance: allowance({ pct: 100, stops: [{ limit: 'day_dollars', untilMs: UNTIL_MIDNIGHT_IST }] }),
  });
  await page.goto('/');
  // The sign-in helper waits for the English navigation; in Hindi the Main navigation is मुख्य.
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
  await expect(page.getByRole('navigation', { name: 'मुख्य' })).toBeVisible();

  const hiBanner = page.getByRole('region', { name: 'मसौदों की सीमा' });
  await expect(hiBanner).toContainText(
    'आप आज की सीमा तक पहुँच गए हैं। आप 16 मई 2030 को आधी रात आगे बढ़ सकते हैं।',
  );
  await expect(hiBanner).not.toContainText(/\b(?:am|pm)\b/i);
  await expect(page.getByText(/reached today's limit/)).toHaveCount(0);
  const request = page.getByRole('button', { name: 'और माँगें' });
  await expect(request).toBeVisible();
  expect((await request.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await expectNoHorizontalScroll(page, 360, 'Hindi allowance stop at 360 px');

  await request.click();
  const box = page.getByLabel('टिप्पणी');
  await expect(box).toBeVisible();
  await expect(page.getByText('200 में से 0')).toBeVisible();
  await expect(page.getByText('मुवक्किल के नाम या मामले का विवरण न लिखें।')).toBeVisible();
  await box.fill('x'.repeat(200));
  const send = page.getByRole('button', { name: 'अनुरोध भेजें' });
  await expect(send).toBeVisible();
  expect((await send.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await expectNoHorizontalScroll(page, 360, 'Hindi allowance note box at 360 px');
  await send.click();
  await expect(hiBanner).toContainText('आपका अनुरोध भेज दिया गया है। मंज़ूरी मिलने पर आप आगे बढ़ सकेंगे।');
  await expectNoHorizontalScroll(page, 360, 'Hindi allowance sent at 360 px');
  expect(world.posts).toHaveLength(1);
  expect(world.posts[0]?.body).toEqual({ limit: 'day_dollars', note: 'x'.repeat(200) });
  expect(world.escaped, 'nothing left the browser').toEqual([]);
});
