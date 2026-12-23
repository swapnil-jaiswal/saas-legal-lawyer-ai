// PLAN3 3c: the allowance rule is on. The real advocate page meets a relay that answers /v1/me and
// POST /v1/me/request-more slowly (10 s), with 500, 503, 429, a network failure, an empty body, invalid JSON, a JSON
// body of the wrong shape, with an allowance block whose fields are missing, null, NaN-like strings, negative or huge,
// and then once the right way.
// Every screen must keep the typed draft, bring back every button that waited, show no blank banner, no NaN, undefined,
// null, Infinity or [object and no allowance words that do not belong, in English and in Hindi. Only the outside world
// is faked: the Google sign-in script and the relay. All names and texts are invented; the one address is assembled
// from parts in e2e/fixtures/flow.ts, as the other specs do.
import { expect, test, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import type { UiLang } from '../packages/core/src/signaturesNext';
import { EMAIL } from './fixtures/flow';

// ---- the invented relay answers -------------------------------------------------------------------------------

type LimitKind = 'period_dollars' | 'period_drafts' | 'period_days' | 'paper_dollars' | 'hour_dollars' | 'day_dollars'
  | 'day_drafts';
interface LimitStop { limit: LimitKind; untilMs: number | null }
interface Allowance { period: null; leftMicroUsd: number | null; stops: LimitStop[]; pct: number }

/** The rule on answer with one document stopped: the banner says a document reached its safety limit. */
const RULE_ON: Allowance = {
  period: null,
  leftMicroUsd: 5_000_000,
  stops: [{ limit: 'paper_dollars', untilMs: null }],
  pct: 100,
};

const ACCOUNT_SUB = 'sub-e2e-allowance-slow-0001';

const usageOf = (remaining: number) => ({
  month: '2026-12',
  drafts: { used: 2, limit: 10, remaining },
  summaryReview: { used: 0, limit: 15, remaining: 15 },
});

const meBody = (allowance: unknown, remaining = 8) => ({
  email: EMAIL,
  month: '2026-12',
  usage: usageOf(remaining),
  limits: { pagesPerDocument: 150, followUpsPerDocument: 10, followUpWarnRemaining: 3 },
  ...(allowance === undefined ? {} : { allowance }),
});

/** One answer of the fake relay: a JSON body, a raw body, an aborted connection or a JSON body after a delay. */
interface Reply {
  status?: number;
  json?: unknown;
  raw?: string;
  abort?: boolean;
  delayMs?: number;
}

const MORE_OK: Reply = { status: 200, json: { state: 'open', askedMs: 1_800_000_000_000 } };

interface World {
  setMe(reply: Reply): void;
  setMore(reply: Reply): void;
  meCalls(): number;
  meInFlight(): number;
  meAnswered(): number;
  morePosts: { body: Record<string, unknown>; status: number; authorization: string | null }[];
  moreInFlight(): number;
  escaped: string[];
}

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
  const b64url = (o) => btoa(JSON.stringify(o)).split('=').join('').split('+').join('-').split('/').join('_');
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
          b64url({ email: ${JSON.stringify(EMAIL)}, email_verified: true, sub: ${JSON.stringify(ACCOUNT_SUB)}, exp }), 'sig'].join('.');
        cb && cb({ credential: jwt });
      };
      el.appendChild(b);
    },
    prompt: () => {},
    disableAutoSelect: () => {},
  } } };
})();
`;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Fakes Google and the relay: /v1/auth/config, adjustable /v1/me and POST /v1/me/request-more answers. */
const fakeRelay = async (page: Page): Promise<World> => {
  const escaped: string[] = [];
  const morePosts: World['morePosts'] = [];
  let meReply: Reply = { status: 200, json: meBody(RULE_ON) };
  let moreReply: Reply = MORE_OK;
  let meCalls = 0;
  let meInFlight = 0;
  let meAnswered = 0;
  let moreInFlight = 0;

  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return route.fallback();
    escaped.push(`${url.origin}${url.pathname}`);
    return route.abort('blockedbyclient');
  });
  await page.route('https://accounts.google.com/gsi/client**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: fakeGisScript }),
  );

  const send = async (route: Parameters<Parameters<Page['route']>[1]>[0], reply: Reply, headers: Record<string, string>) => {
    if (reply.delayMs !== undefined && reply.delayMs > 0) await sleep(reply.delayMs);
    if (reply.abort === true) return route.abort('failed');
    const body = reply.raw !== undefined ? reply.raw : JSON.stringify(reply.json ?? {});
    return route.fulfill({ status: reply.status ?? 200, headers, body });
  };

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
      meCalls += 1;
      meInFlight += 1;
      const reply = meReply;
      try {
        return await send(route, reply, headers);
      } finally {
        meInFlight -= 1;
        meAnswered += 1;
      }
    }
    if (path === '/v1/me/request-more' && req.method() === 'POST') {
      let body: Record<string, unknown> = {};
      try {
        const parsed: unknown = JSON.parse(req.postData() ?? '{}');
        if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
          body = parsed as Record<string, unknown>;
        }
      } catch {
        body = {};
      }
      const authorization = await req.headerValue('authorization');
      const reply = moreReply;
      morePosts.push({ body, status: reply.abort === true ? 0 : (reply.status ?? 200), authorization });
      moreInFlight += 1;
      try {
        return await send(route, reply, headers);
      } finally {
        moreInFlight -= 1;
      }
    }
    return route.fulfill({ status: 404, headers, body: JSON.stringify({ error: { code: 'not_found', message: 'x' } }) });
  });

  return {
    setMe: (reply) => { meReply = reply; },
    setMore: (reply) => { moreReply = reply; },
    meCalls: () => meCalls,
    meInFlight: () => meInFlight,
    meAnswered: () => meAnswered,
    morePosts,
    moreInFlight: () => moreInFlight,
    escaped,
  };
};

// ---- catalogue words of the allowance banner ------------------------------------------------------------------

const t = (lang: UiLang, key: string, params?: Record<string, string | number>): string => translate(lang, key, params);

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A catalogue sentence as a pattern: its placeholders match anything, so a changed word is still read. */
const patternOf = (lang: UiLang, key: string): RegExp => {
  const parts = t(lang, key).split(/\{[^}]+\}/).map(escapeRe);
  return new RegExp(parts.join('[\\s\\S]*?'));
};

/** Every catalogue sentence of the allowance banner: the open and the closed wording of each state. */
const BANNER_KEYS = [
  'allowance.near',
  'allowance.ended',
  'allowance.document',
  'allowance.document_closed',
  'allowance.hour',
  'allowance.hour_closed',
  'allowance.day',
  'allowance.day_closed',
  'allowance.cost_too_much',
  'allowance.cost_about',
] as const;

/** The banner keys whose state offers Request more (AllowanceBanner allowsRequest). */
const REQUEST_MORE_KEYS: readonly string[] = [
  'allowance.ended',
  'allowance.document',
  'allowance.document_closed',
  'allowance.day',
  'allowance.day_closed',
];

const normal = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** The allowance catalogue keys whose sentence is visible in this text. */
const hitsIn = (text: string, lang: UiLang): string[] => {
  const shown = normal(text);
  return BANNER_KEYS.filter((key) => patternOf(lang, key).test(shown));
};

/** Words that must never reach the screen: a damaged number, an absent value or a stringified object. */
const BAD_WORDS = /\bNaN\b|\bundefined\b|\bnull\b|\bInfinity\b|\[object|Invalid Date/g;

const badWordsIn = (text: string): string[] => Array.from(text.matchAll(BAD_WORDS), (m) => m[0]);

/** The text of every banner element that is on screen now. */
const bannerTexts = (page: Page): Promise<string[]> =>
  bounded('reading the banner text',
    page.evaluate(`Array.from(document.querySelectorAll('.allowance-banner, .app-banner')).filter(el => el.getClientRects().length > 0).map(el => (el.innerText || '').trim())`) as Promise<string[]>);

/** Every button or note box inside the allowance banner that is on screen and disabled right now. */
const disabledBannerControls = (page: Page): Promise<string[]> =>
  bounded('reading the disabled banner controls',
    page.evaluate(
      `Array.from(document.querySelectorAll('.allowance-banner button, .allowance-banner textarea')).filter(el => el.getClientRects().length > 0 && el.disabled).map(el => (el.innerText || el.getAttribute('aria-label') || el.tagName).trim())`,
    ) as Promise<string[]>);

interface ScreenExpect {
  /** The catalogue key of the one allowance banner on the page now, or null for no banner at all. */
  banner: string | null;
  /** Whether the Request more button must be on screen; by default the banner state decides. */
  requestMore?: boolean;
  /** True while the banner is still waiting for an answer: its controls may be disabled for now. */
  waiting?: boolean;
}

/**
 * Everything wrong with the allowance screen right now. Empty means: no NaN, undefined, null, Infinity or [object;
 * only the allowance words of the expected banner state, none when no banner is due; no blank banner; the Request more
 * button only where the state offers it, and no button left disabled.
 */
const screenProblems = async (page: Page, lang: UiLang, want: ScreenExpect): Promise<string[]> => {
  const problems: string[] = [];
  const text = await page.locator('body').innerText({ timeout: ACTION_MS });
  const bad = badWordsIn(text);
  if (bad.length > 0) problems.push(`bad words on screen: ${bad.join(', ')}`);

  const wantRequest = want.requestMore ?? (want.banner !== null && REQUEST_MORE_KEYS.includes(want.banner));
  const hits = hitsIn(text, lang);
  const expected = want.banner === null ? [] : [want.banner];
  if (hits.join(',') !== expected.join(',')) {
    problems.push(`allowance words: saw [${hits.join(', ')}], expected [${expected.join(', ')}]`);
  }
  if (want.banner === null && text.includes(t(lang, 'allowance.title'))) {
    problems.push('the allowance title is named while no banner is due');
  }

  const region = page.getByRole('region', { name: t(lang, 'allowance.title') });
  const shown = await region.count();
  if (want.banner === null && shown !== 0) problems.push(`an allowance banner is on screen though none is due (${shown})`);
  if (want.banner !== null) {
    if (shown !== 1) problems.push(`the allowance banner is on screen ${shown} times, expected once`);
    else if (normal(await region.innerText({ timeout: ACTION_MS })) === '') problems.push('the allowance banner is blank');
  }
  const blanks = (await bannerTexts(page)).filter((s) => s === '');
  if (blanks.length > 0) problems.push(`blank banner on screen (${blanks.length})`);

  const requestButton = await page.getByRole('button', { name: t(lang, 'allowance.request_more'), exact: true }).count();
  if (wantRequest && requestButton === 0) problems.push('Request more is missing where the banner offers it');
  if (!wantRequest && requestButton > 0) problems.push('Request more is offered where it is not needed');

  // Controls inside the allowance banner may wait (sending, loading) but never stay disabled once the answer is in.
  if (want.waiting !== true) {
    const bannerWaiting = await disabledBannerControls(page);
    if (bannerWaiting.length > 0) problems.push(`allowance controls left disabled: ${bannerWaiting.join(' | ')}`);
  }
  return problems;
};

// ---- steps taken from the real screens ------------------------------------------------------------------------

// Playwright's test runner leaves actions without a bound: a click or fill whose element never appears waits until
// the test's own limit (240 s here) and the report says nothing about the step. Every action and page read below is
// bounded instead, so a missing element fails in seconds with the step and the language in the message.
const ACTION_MS = 10_000;
const STEP_MS = 15_000;

/** A page read with a bound: a busy or frozen page fails the step instead of waiting for the test's limit. */
const bounded = <T>(what: string, work: Promise<T>, ms = STEP_MS): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { reject(new Error(`${what}: the page did not answer within ${ms} ms`)); }, ms);
  });
  return Promise.race([work, limit]).finally(() => { if (timer !== undefined) clearTimeout(timer); });
};

const signInLocalized = async (page: Page, lang: UiLang): Promise<void> => {
  if (lang === 'hi') await page.addInitScript("try { localStorage.setItem('arzi.uiLang', 'hi'); } catch {}");
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click({ timeout: ACTION_MS });
  await expect(page.getByRole('navigation', { name: t(lang, 'workspace.nav.main') }), `main navigation after sign-in (${lang})`)
    .toBeVisible();
  await expect(page.getByRole('main').getByRole('heading', { level: 1 }).first(), `first heading after sign-in (${lang})`)
    .toBeVisible();
};

/**
 * Reloads the page and signs in again: the session lives in memory only, the approval and the drafts stay.
 * The address names the open draft (#/draft/<id>/<tab>): once the list is in, the app reopens that draft. Wait for
 * that restore to finish before returning, so no step races it: a row the restored draft has hidden cannot be clicked
 * and, with no action timeout, used to wait for the test's 240 s limit (the Hindi run hung there).
 */
const reloadAndSignIn = async (page: Page, lang: UiLang, title: string): Promise<void> => {
  await page.reload();
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click({ timeout: ACTION_MS });
  await expect(page.getByRole('navigation', { name: t(lang, 'workspace.nav.main') }), `main navigation after reload (${lang})`)
    .toBeVisible();
  await expect(page.getByRole('main').getByRole('heading', { level: 1 }).first(), `first heading after reload (${lang})`)
    .toBeVisible();
  if (/#\/draft\//.test(page.url())) {
    await expect(
      page.getByRole('heading', { level: 1, name: title, exact: true }),
      `the draft named in the address opens after the reload (${lang})`,
    ).toBeVisible({ timeout: STEP_MS });
  }
};

const openNav = async (page: Page, lang: UiLang, key: string): Promise<void> => {
  const menu = page.getByRole('button', { name: t(lang, 'frame.layout.menu') });
  if (await menu.isVisible()) await menu.click({ timeout: ACTION_MS });
  await page.getByRole('navigation', { name: t(lang, 'workspace.nav.main') })
    .getByRole('button', { name: t(lang, key), exact: true }).click({ timeout: ACTION_MS });
  await expect(page.getByRole('heading', { level: 1, name: t(lang, key), exact: true }), `the ${key} heading (${lang})`)
    .toBeVisible();
};

const openNewDraftLocalized = async (page: Page, lang: UiLang, title: string): Promise<void> => {
  await openNav(page, lang, 'nav.drafts');
  await page.getByRole('textbox', { name: t(lang, 'polish_due_drafts.form.case_title') })
    .fill(title, { timeout: ACTION_MS });
  await page.getByRole('button', { name: t(lang, 'stagesix_home.form.create') }).click({ timeout: ACTION_MS });
  await expect(page.getByRole('tab', { name: t(lang, 'workspace.tab.entry'), exact: true }),
    `the new draft shows the entry tab (${lang})`).toHaveAttribute('aria-selected', 'true');
  const overview = t(lang, 'stagesix_brief.step.overview');
  await expect(page.getByRole('heading', { name: new RegExp(`^\\s*${escapeRe(overview)}`) }).first(),
    `the overview heading of the new draft (${lang})`).toBeVisible({ timeout: 10_000 });
};

const reopenDraftLocalized = async (page: Page, lang: UiLang, title: string): Promise<void> => {
  await openNav(page, lang, 'nav.drafts');
  const row = page.getByRole('button', { name: title });
  await expect(row, `the drafts list shows "${title}" (${lang})`).toBeVisible({ timeout: STEP_MS });
  await row.click({ timeout: ACTION_MS });
  await expect(page.getByRole('tab', { name: t(lang, 'workspace.tab.entry'), exact: true }),
    `the reopened draft shows the entry tab (${lang})`).toHaveAttribute('aria-selected', 'true');
  const overview = t(lang, 'stagesix_brief.step.overview');
  await expect(page.getByRole('heading', { name: new RegExp(`^\\s*${escapeRe(overview)}`) }).first(),
    `the overview heading of the reopened draft (${lang})`).toBeVisible({ timeout: 10_000 });
};

const openOrderStep = async (page: Page, lang: UiLang): Promise<void> => {
  const name = t(lang, 'stagesix_entry.heading');
  const prefix = new RegExp(`^\\s*${escapeRe(name)}`);
  const rail = page.getByRole('navigation', { name: t(lang, 'stagesix_brief.rail_label') });
  const fold = page.getByRole('button', { name: prefix }).and(page.locator('button[aria-expanded]')).first();
  await expect(rail.or(fold).first(), `the brief rail or the order fold (${lang})`).toBeVisible({ timeout: 5000 });
  if (await rail.isVisible()) {
    await rail.getByRole('button', { name: prefix }).click({ timeout: ACTION_MS });
  } else if ((await fold.getAttribute('aria-expanded')) !== 'true') {
    await fold.click({ timeout: ACTION_MS });
  }
  await expect(page.getByRole('heading', { name: prefix }).first(), `the order step heading (${lang})`).toBeVisible();
  await expect(page.getByLabel(t(lang, 'facts.bare_facts')), `the bare facts box (${lang})`)
    .toBeVisible({ timeout: 10_000 });
};

/** True when the drafts database of the account already stores a record whose text carries this words. */
const storedHas = (page: Page, text: string): Promise<boolean> => bounded('reading the draft store',
  page.evaluate(
    `new Promise((resolve) => {
    const req = indexedDB.open(${JSON.stringify(`arzi-${ACCOUNT_SUB}`)});
    req.onerror = () => resolve(false);
    req.onsuccess = () => {
      const db = req.result;
      try {
        const all = db.transaction('drafts', 'readonly').objectStore('drafts').getAll();
        all.onsuccess = () => resolve(JSON.stringify(all.result || []).includes(${JSON.stringify(text)}));
        all.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    };
  })`,
  ) as Promise<boolean>);

/** Waits for the real stored state of the draft: its record in the browser database holds the typed words. */
const expectStored = async (page: Page, text: string): Promise<void> => {
  await expect.poll(() => storedHas(page, text), { timeout: 15_000 }).toBe(true);
};

/** The banner words on the plain drafts list (no draft open). */
const BANNER_CLOSED = 'allowance.document_closed';
/** The banner words on an open draft: the document state says the finished parts are saved. */
const BANNER_OPEN = 'allowance.document';

// ---- proving the screen check can fail ------------------------------------------------------------------------

const expectScreenClean = async (page: Page, lang: UiLang, want: ScreenExpect, label: string): Promise<void> => {
  expect(await screenProblems(page, lang, want), label).toEqual([]);
};

test('the screen check can fail: injected bad words, a blank banner and a wrong banner are all caught', async ({ page }) => {
  test.setTimeout(120_000);
  const world = await fakeRelay(page);
  for (const lang of ['en', 'hi'] as const) {
    await signInLocalized(page, lang);
    // The right rule on answer shows the closed document banner on the drafts list.
    await expect(page.getByRole('region', { name: t(lang, 'allowance.title') })).toBeVisible();
    await expectScreenClean(page, lang, { banner: BANNER_CLOSED }, `good answer (${lang})`);

    // A wrong expectation is caught: the ended words are not on the screen.
    const wrong = await screenProblems(page, lang, { banner: 'allowance.ended' });
    expect(wrong.join(' '), `a wrong banner key is caught (${lang})`).toContain('allowance words');

    // An injected NaN, undefined and [object are caught by the word scan.
    await page.evaluate(`(() => {
      const p = document.createElement('p');
      p.id = 'injected-bad-words';
      p.textContent = 'Value NaN undefined null Infinity [object Object]';
      document.body.appendChild(p);
    })()`);
    const withBad = await screenProblems(page, lang, { banner: BANNER_CLOSED });
    expect(withBad.join(' '), `bad words are caught (${lang})`).toContain('bad words on screen');
    await page.evaluate("document.getElementById('injected-bad-words')?.remove()");

    // An injected blank banner is caught.
    await page.evaluate(`(() => {
      const d = document.createElement('div');
      d.id = 'injected-blank-banner';
      d.className = 'allowance-banner';
      document.body.appendChild(d);
    })()`);
    const withBlank = await screenProblems(page, lang, { banner: BANNER_CLOSED });
    expect(withBlank.join(' '), `a blank banner is caught (${lang})`).toContain('blank banner');
    await page.evaluate("document.getElementById('injected-blank-banner')?.remove()");

    // An injected catalogue sentence of another state is caught as the wrong banner words.
    const nearText = t(lang, 'allowance.near', { percent: 82 });
    await page.evaluate(`(() => {
      const p = document.createElement('p');
      p.id = 'injected-near';
      p.textContent = ${JSON.stringify(nearText)};
      document.body.appendChild(p);
    })()`);
    const withWrong = await screenProblems(page, lang, { banner: BANNER_CLOSED });
    expect(withWrong.join(' '), `a second allowance sentence is caught (${lang})`)
      .toContain('allowance.near');
    await page.evaluate("document.getElementById('injected-near')?.remove()");

    // The check is clean again once the page is as the app drew it.
    await expectScreenClean(page, lang, { banner: BANNER_CLOSED }, `after cleanup (${lang})`);
    expect(world.escaped, 'nothing left the browser').toEqual([]);
  }
});

// ---- /v1/me slowly, failing or damaged ------------------------------------------------------------------------

const TEXT_A = 'The invented landlord served a notice on 4 January 2027.';
const TEXT_B = 'The invented tenant paid the rent for the invented year.';
const TEXT_DURING = 'The invented witness signed the receipt during the wait.';

type MeCase = { name: string; reply: Reply };

const meFailureCases: MeCase[] = [
  { name: '500', reply: { status: 500, json: { error: { code: 'internal', message: 'x' } } } },
  { name: '503', reply: { status: 503, json: { error: { code: 'upstream_unavailable', message: 'x' } } } },
  { name: '429', reply: { status: 429, json: { error: { code: 'rate_limited', message: 'x' } } } },
  { name: 'network failure', reply: { abort: true } },
  { name: 'empty body', reply: { status: 200, raw: '' } },
  { name: 'invalid JSON', reply: { status: 200, raw: '{"error":' } },
];

for (const lang of ['en', 'hi'] as const) {
  test(`/v1/me slow, failing or damaged: the typed draft stays, buttons come back and the banner is right (${lang})`, async ({ page }) => {
    test.setTimeout(240_000);
    const world = await fakeRelay(page);
    await signInLocalized(page, lang);
    const title = `Invented slow relay ${lang}`;
    await openNewDraftLocalized(page, lang, title);
    await openOrderStep(page, lang);
    const field = page.getByLabel(t(lang, 'facts.bare_facts'));
    await field.fill(TEXT_A, { timeout: ACTION_MS });
    await expectStored(page, TEXT_A);
    await expectScreenClean(page, lang, { banner: BANNER_OPEN }, `draft open, good answer (${lang})`);

    // A slow answer (10 s): while the request is in flight the page shows no allowance banner and asks nothing;
    // the draft is reopened and typed into during the wait; the answer then shows the right banner.
    world.setMe({ status: 200, json: meBody(RULE_ON), delayMs: 10_000 });
    await reloadAndSignIn(page, lang, title);
    await expect.poll(() => world.meInFlight(), { timeout: 5000 }).toBeGreaterThan(0);
    const waitingDisabled = await disabledBannerControls(page);
    await expectScreenClean(page, lang, { banner: null, waiting: true }, `slow /v1/me in flight (${lang})`);
    await reopenDraftLocalized(page, lang, title);
    await openOrderStep(page, lang);
    await expect(page.getByLabel(t(lang, 'facts.bare_facts'))).toHaveValue(TEXT_A);
    await page.getByLabel(t(lang, 'facts.bare_facts')).fill(TEXT_B, { timeout: ACTION_MS });
    await expectStored(page, TEXT_B);
    // The slow answer lands: the real state is the banner of the stopped document and the end of the request.
    await expect(page.getByRole('region', { name: t(lang, 'allowance.title') })).toBeVisible({ timeout: 20_000 });
    await expect.poll(() => world.meInFlight(), { timeout: 5000 }).toBe(0);
    const stillDisabled = (await disabledBannerControls(page)).filter((b) => waitingDisabled.includes(b));
    expect(stillDisabled, `buttons that waited on /v1/me come back (${lang})`).toEqual([]);
    await expectScreenClean(page, lang, { banner: BANNER_OPEN }, `after the slow answer (${lang})`);
    await expect(page.getByLabel(t(lang, 'facts.bare_facts'))).toHaveValue(TEXT_B);

    // Every failing or damaged answer of /v1/me: the page says usage could not be checked, offers its retry, and
    // holds no allowance banner, no allowance words and no bad words; the draft stays on screen and can be typed in.
    const cases = meFailureCases;
    let current = TEXT_B;
    for (const [i, c] of cases.entries()) {
      world.setMe(c.reply);
      await reloadAndSignIn(page, lang, title);
      await expect(page.getByText(t(lang, 'workspace.app.usage_unavailable')).first()).toBeVisible({ timeout: 10_000 });
      await expectScreenClean(page, lang, { banner: null }, `/v1/me ${c.name}: drafts list`);
      expect(await storedHas(page, current), `/v1/me ${c.name}: draft still stored`).toBe(true);
      await reopenDraftLocalized(page, lang, title);
      await openOrderStep(page, lang);
      await expect(page.getByLabel(t(lang, 'facts.bare_facts'))).toHaveValue(current);
      const typed = `Invented failure answer ${i + 1} kept the draft.`;
      await page.getByLabel(t(lang, 'facts.bare_facts')).fill(typed, { timeout: ACTION_MS });
      await expectStored(page, typed);
      await expectScreenClean(page, lang, { banner: null }, `/v1/me ${c.name}: draft open`);
      await expect(page.getByLabel(t(lang, 'facts.bare_facts'))).toHaveValue(typed);
      current = typed;
    }

    // Once the right way: Try again on the failure banner with a good answer asks the relay again, keeps the open
    // draft and its words, and shows the open-draft banner.
    world.setMe({ status: 200, json: meBody(RULE_ON) });
    await page.getByRole('button', { name: t(lang, 'workspace.try_again'), exact: true }).click({ timeout: ACTION_MS });
    await expect(page.getByText(t(lang, 'workspace.app.usage_unavailable')).first()).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByRole('region', { name: t(lang, 'allowance.title') })).toBeVisible({ timeout: 10_000 });
    await expectScreenClean(page, lang, { banner: BANNER_OPEN }, `after Try again (${lang})`);
    await reopenDraftLocalized(page, lang, title);
    await openOrderStep(page, lang);
    await expect(page.getByLabel(t(lang, 'facts.bare_facts'))).toHaveValue(current);
    await expectScreenClean(page, lang, { banner: BANNER_OPEN }, `draft open after Try again (${lang})`);

    // And after a reload with the right answer the typed draft is still on screen.
    await reloadAndSignIn(page, lang, title);
    await openNav(page, lang, 'nav.drafts');
    await expect(page.getByRole('region', { name: t(lang, 'allowance.title') })).toBeVisible();
    await expectScreenClean(page, lang, { banner: BANNER_CLOSED }, `after the final reload (${lang})`);
    await reopenDraftLocalized(page, lang, title);
    await openOrderStep(page, lang);
    await expect(page.getByLabel(t(lang, 'facts.bare_facts'))).toHaveValue(current);
    expect(world.escaped, 'nothing left the browser').toEqual([]);
  });

  test(`/v1/me with a damaged allowance block: no banner, no bad words, the draft survives and the right answer returns (${lang})`, async ({ page }) => {
    test.setTimeout(300_000);
    const world = await fakeRelay(page);
    await signInLocalized(page, lang);
    const title = `Invented damaged allowance ${lang}`;
    await openNewDraftLocalized(page, lang, title);
    await openOrderStep(page, lang);
    await page.getByLabel(t(lang, 'facts.bare_facts')).fill(TEXT_A, { timeout: ACTION_MS });
    await expectStored(page, TEXT_A);

    const withKey = (field: 'period' | 'leftMicroUsd' | 'stops' | 'pct', value: unknown, remove = false): Allowance => {
      const copy: Record<string, unknown> = { ...RULE_ON };
      if (remove) delete copy[field];
      else copy[field] = value;
      return copy as unknown as Allowance;
    };
    const stopVariant = (stop: unknown): Allowance => ({ ...RULE_ON, stops: [stop as LimitStop] });

    type Variant = { name: string; allowance: unknown; banner: string | null };
    const maxSafe = Number.MAX_SAFE_INTEGER;
    const variants: Variant[] = [
      // Each field of the allowance block: missing, null, a NaN-like string, negative and huge.
      { name: 'period missing', allowance: withKey('period', undefined, true), banner: null },
      { name: 'period null', allowance: withKey('period', null), banner: BANNER_CLOSED },
      { name: 'period "NaN"', allowance: withKey('period', 'NaN'), banner: null },
      { name: 'period -1', allowance: withKey('period', -1), banner: null },
      { name: 'period huge', allowance: withKey('period', 1e21), banner: null },
      { name: 'leftMicroUsd missing', allowance: withKey('leftMicroUsd', undefined, true), banner: null },
      { name: 'leftMicroUsd null', allowance: withKey('leftMicroUsd', null), banner: BANNER_CLOSED },
      { name: 'leftMicroUsd "NaN"', allowance: withKey('leftMicroUsd', 'NaN'), banner: null },
      { name: 'leftMicroUsd "Infinity"', allowance: withKey('leftMicroUsd', 'Infinity'), banner: null },
      { name: 'leftMicroUsd -1', allowance: withKey('leftMicroUsd', -1), banner: null },
      { name: 'leftMicroUsd huge', allowance: withKey('leftMicroUsd', 1e21), banner: null },
      { name: 'stops missing', allowance: withKey('stops', undefined, true), banner: null },
      { name: 'stops null', allowance: withKey('stops', null), banner: null },
      { name: 'stops "NaN"', allowance: withKey('stops', 'NaN'), banner: null },
      { name: 'stops -1', allowance: withKey('stops', -1), banner: null },
      { name: 'stops huge', allowance: withKey('stops', 1e21), banner: null },
      { name: 'pct missing', allowance: withKey('pct', undefined, true), banner: null },
      { name: 'pct null', allowance: withKey('pct', null), banner: null },
      { name: 'pct "NaN"', allowance: withKey('pct', 'NaN'), banner: null },
      { name: 'pct "Infinity"', allowance: withKey('pct', 'Infinity'), banner: null },
      { name: 'pct -1', allowance: withKey('pct', -1), banner: null },
      { name: 'pct huge', allowance: withKey('pct', 1e21), banner: null },
      // A field inside the one stop.
      { name: 'stop limit missing', allowance: stopVariant({ untilMs: null }), banner: null },
      { name: 'stop limit unknown', allowance: stopVariant({ limit: 'period_minutes', untilMs: null }), banner: null },
      { name: 'stop untilMs missing', allowance: stopVariant({ limit: 'paper_dollars' }), banner: null },
      { name: 'stop untilMs "NaN"', allowance: stopVariant({ limit: 'paper_dollars', untilMs: 'NaN' }), banner: null },
      { name: 'stop untilMs -1', allowance: stopVariant({ limit: 'paper_dollars', untilMs: -1 }), banner: null },
      { name: 'stop untilMs huge', allowance: stopVariant({ limit: 'paper_dollars', untilMs: 1e21 }), banner: null },
      { name: 'stop untilMs max safe', allowance: stopVariant({ limit: 'paper_dollars', untilMs: maxSafe }), banner: BANNER_CLOSED },
      // The whole block itself and the valid edges around the 80 per cent line.
      { name: 'allowance missing', allowance: undefined, banner: null },
      { name: 'allowance null', allowance: null, banner: null },
      { name: 'no stops, pct 80', allowance: { ...RULE_ON, stops: [], pct: 80 }, banner: 'allowance.near' },
      { name: 'no stops, pct 79', allowance: { ...RULE_ON, stops: [], pct: 79 }, banner: null },
    ];

    for (const v of variants) {
      // The remaining count of 1 is a visible line on the drafts list: a real state that the /v1/me answer arrived.
      world.setMe({ status: 200, json: meBody(v.allowance, 1) });
      await reloadAndSignIn(page, lang, title);
      // The history hash may bring the open draft back: go to the drafts list for the closed banner wording.
      await openNav(page, lang, 'nav.drafts');
      await expect(page.getByText(t(lang, 'polish_shell.drafts_left_one')).first()).toBeVisible({ timeout: 10_000 });
      await expectScreenClean(page, lang, { banner: v.banner }, `${v.name} (${lang})`);
      expect(await storedHas(page, TEXT_A), `${v.name}: draft still stored`).toBe(true);
    }

    // Once the right way: the rule on banner shows again and the typed draft is on screen after the reload.
    world.setMe({ status: 200, json: meBody(RULE_ON) });
    await reloadAndSignIn(page, lang, title);
    await openNav(page, lang, 'nav.drafts');
    await expect(page.getByRole('region', { name: t(lang, 'allowance.title') })).toBeVisible();
    await expectScreenClean(page, lang, { banner: BANNER_CLOSED }, `good answer returns (${lang})`);
    await reopenDraftLocalized(page, lang, title);
    await openOrderStep(page, lang);
    await expect(page.getByLabel(t(lang, 'facts.bare_facts'))).toHaveValue(TEXT_A);
    await expectScreenClean(page, lang, { banner: BANNER_OPEN }, `draft open after the good answer (${lang})`);
    expect(world.escaped, 'nothing left the browser').toEqual([]);
  });

  test(`more-requests slow or failing: the note and the draft stay, buttons come back, the right answer sends (${lang})`, async ({ page }) => {
    test.setTimeout(300_000);
    const world = await fakeRelay(page);
    await signInLocalized(page, lang);
    const title = `Invented slow request ${lang}`;
    await openNewDraftLocalized(page, lang, title);
    await openOrderStep(page, lang);
    await page.getByLabel(t(lang, 'facts.bare_facts')).fill(TEXT_A, { timeout: ACTION_MS });
    await expectStored(page, TEXT_A);
    await expectScreenClean(page, lang, { banner: BANNER_OPEN }, `draft open with the stop banner (${lang})`);

    const moreFailures: { name: string; reply: Reply; slow?: boolean }[] = [
      { name: 'slow success', reply: { ...MORE_OK, delayMs: 10_000 }, slow: true },
      { name: '500', reply: { status: 500, json: { error: { code: 'internal', message: 'x' } } } },
      { name: '503', reply: { status: 503, json: { error: { code: 'upstream_unavailable', message: 'x' } } } },
      { name: '429', reply: { status: 429, json: { error: { code: 'rate_limited', message: 'x' } } } },
      { name: 'network failure', reply: { abort: true } },
    ];

    const sendBox = async (note: string): Promise<void> => {
      await page.getByRole('button', { name: t(lang, 'allowance.request_more'), exact: true }).click({ timeout: ACTION_MS });
      const box = page.getByRole('textbox', { name: t(lang, 'allowance.note_label'), exact: true });
      await expect(box).toBeVisible();
      await box.fill(note, { timeout: ACTION_MS });
      await page.getByRole('button', { name: t(lang, 'allowance.send_request'), exact: true }).click({ timeout: ACTION_MS });
    };

    for (const [i, c] of moreFailures.entries()) {
      const durableBefore = i === 0 ? TEXT_A : i === 1 ? TEXT_DURING
        : `Invented request answer ${i} kept the draft.`;
      world.setMore(c.reply);
      await reloadAndSignIn(page, lang, title);
      await expect(page.getByRole('region', { name: t(lang, 'allowance.title') })).toBeVisible();
      await reopenDraftLocalized(page, lang, title);
      await openOrderStep(page, lang);
      await expect(page.getByLabel(t(lang, 'facts.bare_facts'))).toHaveValue(durableBefore);

      const note = `Invented request ${i + 1} for the delay case.`;
      const before = world.morePosts.length;
      await sendBox(note);
      await expect.poll(() => world.morePosts.length, { timeout: 10_000 }).toBe(before + 1);
      expect(world.morePosts[before]?.body).toEqual({ limit: 'paper_dollars', note });

      if (c.slow === true) {
        // While the answer waits (10 s) the note box is disabled; the draft can still be typed into and saved.
        await expect.poll(() => world.moreInFlight(), { timeout: 5000 }).toBeGreaterThan(0);
        const send = page.getByRole('button', { name: t(lang, 'allowance.send_request'), exact: true });
        const cancel = page.getByRole('button', { name: t(lang, 'allowance.cancel'), exact: true });
        await expect(send).toBeDisabled();
        await expect(cancel).toBeDisabled();
        await expect(page.getByRole('textbox', { name: t(lang, 'allowance.note_label'), exact: true })).toBeDisabled();
        const waitingDisabled = await disabledBannerControls(page);
        expect(waitingDisabled, `waiting more-request disables its controls (${lang})`).toEqual(
          expect.arrayContaining([
            t(lang, 'allowance.send_request'),
            t(lang, 'allowance.cancel'),
            'TEXTAREA',
          ]),
        );
        // The page still names no wrong allowance state while the request waits.
        const during = await screenProblems(page, lang, { banner: BANNER_OPEN, requestMore: false, waiting: true });
        expect(during, `waiting more-request (${lang})`).toEqual([]);
        await page.getByLabel(t(lang, 'facts.bare_facts')).fill(TEXT_DURING, { timeout: ACTION_MS });
        await expectStored(page, TEXT_DURING);
        await expect(page.getByText(t(lang, 'allowance.sent'))).toBeVisible({ timeout: 20_000 });
        await expect.poll(() => world.moreInFlight(), { timeout: 5000 }).toBe(0);
        // Every button that waited is gone or enabled again.
        const stillDisabled = (await disabledBannerControls(page)).filter((b) => waitingDisabled.includes(b));
        expect(stillDisabled, `buttons that waited come back (${lang})`).toEqual([]);
        await expectScreenClean(page, lang, { banner: BANNER_OPEN, requestMore: false }, `slow more-request sent (${lang})`);
        await expect(page.getByLabel(t(lang, 'facts.bare_facts'))).toHaveValue(TEXT_DURING);
      } else {
        await expect(page.getByRole('alert')).toHaveText(t(lang, 'allowance.failed'), { timeout: 10_000 });
        const typedDuring = `Invented request answer ${i + 1} kept the draft.`;
        await page.getByLabel(t(lang, 'facts.bare_facts')).fill(typedDuring, { timeout: ACTION_MS });
        await expectStored(page, typedDuring);
        await expectScreenClean(page, lang, { banner: BANNER_OPEN, requestMore: false }, `more-request ${c.name} failed (${lang})`);
        // The failed answer keeps the typed note and the box usable for another try.
        await expect(page.getByRole('textbox', { name: t(lang, 'allowance.note_label'), exact: true })).toHaveValue(note);
        await expect(page.getByRole('button', { name: t(lang, 'allowance.send_request'), exact: true })).toBeEnabled();
        await expect(page.getByRole('button', { name: t(lang, 'allowance.cancel'), exact: true })).toBeEnabled();
        await expect(page.getByLabel(t(lang, 'facts.bare_facts'))).toHaveValue(typedDuring);
      }
    }

    // Once the right way: the same box sends the note and shows the sent words, with the draft still there.
    world.setMore(MORE_OK);
    await reloadAndSignIn(page, lang, title);
    await expect(page.getByRole('region', { name: t(lang, 'allowance.title') })).toBeVisible();
    await reopenDraftLocalized(page, lang, title);
    await openOrderStep(page, lang);
    const durableFinal = `Invented request answer ${moreFailures.length} kept the draft.`;
    await expect(page.getByLabel(t(lang, 'facts.bare_facts'))).toHaveValue(durableFinal);
    await sendBox('Invented right request.');
    await expect(page.getByText(t(lang, 'allowance.sent'))).toBeVisible({ timeout: 10_000 });
    await expectScreenClean(page, lang, { banner: BANNER_OPEN, requestMore: false }, `right more-request (${lang})`);
    await expect(page.getByLabel(t(lang, 'facts.bare_facts'))).toHaveValue(durableFinal);
    expect(world.morePosts[world.morePosts.length - 1]?.status).toBe(200);

    // And a final reload keeps the typed draft on screen.
    await reloadAndSignIn(page, lang, title);
    await expect(page.getByRole('region', { name: t(lang, 'allowance.title') })).toBeVisible();
    await reopenDraftLocalized(page, lang, title);
    await openOrderStep(page, lang);
    await expect(page.getByLabel(t(lang, 'facts.bare_facts'))).toHaveValue(durableFinal);
    expect(world.escaped, 'nothing left the browser').toEqual([]);
  });
}

// ---- a damaged 200 reply of more-requests is not shown as sent ----------------------------------------------------

// The relay's contract (packages/core/src/limits.ts MoreRequestResponse) answers { state: 'open', askedMs }. An empty
// body or a body that is not JSON is a failure, as in the other clients (apps/web/src/lib/relayClient.ts readResult):
// the banner keeps the typed note and offers another try.
test('more-requests: a 200 reply with an empty or unreadable body is not shown as sent (en, hi)', async ({ page }) => {
  test.setTimeout(240_000);
  const world = await fakeRelay(page);
  await signInLocalized(page, 'en');
  const title = 'Invented damaged request reply';
  await openNewDraftLocalized(page, 'en', title);
  await openOrderStep(page, 'en');
  await page.getByLabel(t('en', 'facts.bare_facts')).fill(TEXT_A, { timeout: ACTION_MS });
  await expectStored(page, TEXT_A);

  const damaged: { name: string; reply: Reply }[] = [
    { name: 'empty body', reply: { status: 200, raw: '' } },
    { name: 'invalid JSON', reply: { status: 200, raw: '{"state":' } },
    { name: 'wrong shape', reply: { status: 200, json: {} } },
  ];

  let durable = TEXT_A;
  for (const lang of ['en', 'hi'] as const) {
    if (lang === 'hi') {
      await page.addInitScript("try { localStorage.setItem('arzi.uiLang', 'hi'); } catch {}");
      world.setMe({ status: 200, json: meBody(RULE_ON) });
      await reloadAndSignIn(page, lang, title);
      await reopenDraftLocalized(page, lang, title);
      await openOrderStep(page, lang);
    }
    for (const [i, c] of damaged.entries()) {
      const note = `Invented note for the damaged reply ${i + 1}.`;
      if (i > 0) {
        world.setMe({ status: 200, json: meBody(RULE_ON) });
        await reloadAndSignIn(page, lang, title);
        await reopenDraftLocalized(page, lang, title);
        await openOrderStep(page, lang);
      }
      await expect(page.getByLabel(t(lang, 'facts.bare_facts'))).toHaveValue(durable);
      world.setMore(c.reply);
      const before = world.morePosts.length;
      await page.getByRole('button', { name: t(lang, 'allowance.request_more'), exact: true }).click({ timeout: ACTION_MS });
      const box = page.getByRole('textbox', { name: t(lang, 'allowance.note_label'), exact: true });
      await box.fill(note, { timeout: ACTION_MS });
      await page.getByRole('button', { name: t(lang, 'allowance.send_request'), exact: true }).click({ timeout: ACTION_MS });
      await expect.poll(() => world.morePosts.length, { timeout: 10_000 }).toBe(before + 1);
      await expect.poll(() => world.moreInFlight(), { timeout: 5000 }).toBe(0);
      // Wait for a real settled state of the banner: the failure words or the sent words.
      await expect(page.locator('.allowance-banner__failure, .allowance-banner__sent').first())
        .toBeVisible({ timeout: 10_000 });

      const alert = page.getByRole('alert');
      expect.soft(await alert.count(), `${lang} ${c.name}: the failed answer is shown`).toBe(1);
      if ((await alert.count()) > 0) {
        expect.soft(normal(await alert.innerText()), `${lang} ${c.name}: failure words`).toBe(t(lang, 'allowance.failed'));
      }
      expect.soft(await page.locator('.allowance-banner__sent').count(), `${lang} ${c.name}: nothing says sent`).toBe(0);
      expect.soft(await box.count(), `${lang} ${c.name}: the note box stays open`).toBe(1);
      if ((await box.count()) > 0) expect.soft(await box.inputValue(), `${lang} ${c.name}: note kept`).toBe(note);
      expect.soft(await page.getByRole('button', { name: t(lang, 'allowance.send_request'), exact: true }).count(),
        `${lang} ${c.name}: Send request is back`).toBe(1);
      // The draft, the screen words and the buttons all stay right whatever the answer was.
      expect.soft(page.getByLabel(t(lang, 'facts.bare_facts'))).toHaveValue(durable);
      expect.soft(await screenProblems(page, lang, { banner: BANNER_OPEN, requestMore: false }),
        `${lang} ${c.name}: the screen stays clean`).toEqual([]);
      const typed = `Invented damaged reply for ${lang} ${i + 1} kept the draft.`;
      await page.getByLabel(t(lang, 'facts.bare_facts')).fill(typed, { timeout: ACTION_MS });
      await expectStored(page, typed);
      durable = typed;
    }
  }
  expect(world.escaped, 'nothing left the browser').toEqual([]);
});
