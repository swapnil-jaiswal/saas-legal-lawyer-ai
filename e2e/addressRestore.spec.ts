// A first-load address (#/draft/<id>/<tab>) reopens that draft once the drafts list is in. If the advocate picks a
// view while the list is still loading, that choice stands: the late restore must not pull the draft back in front.
// The drafts list lives in the browser's own database (IndexedDB), so the hold below intercepts that read only: every
// other call on the page is real, and only Google and the relay are faked. All names and texts are invented; the one
// address is assembled from parts in e2e/fixtures/flow.ts, as the other specs do.
import { expect, test, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import type { UiLang } from '../packages/core/src/signaturesNext';
import { EMAIL } from './fixtures/flow';

// ---- the invented relay answers -------------------------------------------------------------------------------

const ACCOUNT_SUB = 'sub-e2e-address-restore-0001';

const usageOf = (remaining: number) => ({
  month: '2026-12',
  drafts: { used: 2, limit: 10, remaining },
  summaryReview: { used: 0, limit: 15, remaining: 15 },
});

const meBody = (remaining = 8) => ({
  email: EMAIL,
  month: '2026-12',
  usage: usageOf(remaining),
  limits: { pagesPerDocument: 150, followUpsPerDocument: 10, followUpWarnRemaining: 3 },
});

/** One answer of the fake relay: a JSON body or a JSON body after a delay (the slow-response setup). */
interface Reply {
  status?: number;
  json?: unknown;
  delayMs?: number;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

interface World {
  setMeDelay(ms: number): void;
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

/** Fakes Google and the relay: /v1/auth/config and /v1/me, whose answer may be delayed. */
const fakeRelay = async (page: Page): Promise<World> => {
  const escaped: string[] = [];
  let meReply: Reply = { status: 200, json: meBody() };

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
    if (path === '/v1/auth/config' && req.method() === 'GET') {
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ oneSignIn: false }) });
    }
    if (path === '/v1/me' && req.method() === 'GET') {
      const reply = meReply;
      if (reply.delayMs !== undefined && reply.delayMs > 0) await sleep(reply.delayMs);
      return route.fulfill({ status: reply.status ?? 200, headers, body: JSON.stringify(reply.json ?? {}) });
    }
    return route.fulfill({ status: 404, headers, body: JSON.stringify({ error: { code: 'not_found', message: 'x' } }) });
  });

  return {
    setMeDelay: (ms) => { meReply = { status: 200, json: meBody(), delayMs: ms }; },
    escaped,
  };
};

// ---- holding the drafts list back -----------------------------------------------------------------------------

// The drafts database is read once to learn whether it is empty (the first getAll on the "drafts" store) and then by
// every drafts-list read. The script passes the first one through and holds every later getAll on that store until
// the test calls window.__releaseDraftsList(), so the list has truly not arrived while the advocate picks a view.
const LIST_HOLD_SCRIPT = `
(() => {
  const origGetAll = IDBObjectStore.prototype.getAll;
  const origAdd = IDBRequest.prototype.addEventListener;
  let firstDraftsRead = true;
  const held = [];
  window.__draftListHeld = false;
  window.__draftListReleased = false;
  const release = () => {
    if (window.__draftListReleased) return;
    window.__draftListReleased = true;
    for (const req of held) {
      const listeners = req.__heldSuccess || [];
      req.__heldSuccess = [];
      // A finished read has already fired its success event unattended, so each held listener is called with the
      // request's own result now: the promise it settles then answers exactly as it would have on that event. A read
      // still running hands its listeners back to the browser, whose own success event calls them once it finishes.
      const done = req.readyState === 'done';
      for (const [listener, options] of listeners) {
        if (!done) { origAdd.call(req, 'success', listener, options); continue; }
        const event = new Event('success');
        if (typeof listener === 'function') listener.call(req, event);
        else if (listener && typeof listener.handleEvent === 'function') listener.handleEvent(event);
      }
    }
  };
  window.__releaseDraftsList = release;
  IDBObjectStore.prototype.getAll = function (...args) {
    const req = origGetAll.apply(this, args);
    if (this.name === 'drafts') {
      if (firstDraftsRead) firstDraftsRead = false;
      else {
        req.__heldHold = true;
        held.push(req);
        window.__draftListHeld = true;
      }
    }
    return req;
  };
  IDBRequest.prototype.addEventListener = function (type, listener, options) {
    if (type === 'success' && this.__heldHold === true && window.__draftListReleased !== true) {
      this.__heldSuccess = this.__heldSuccess || [];
      this.__heldSuccess.push([listener, options]);
      return;
    }
    return origAdd.call(this, type, listener, options);
  };
})();
`;

// ---- steps taken from the real screens ------------------------------------------------------------------------

// Playwright's test runner leaves actions without a bound: a click or fill whose element never appears waits until
// the test's own limit and the report says nothing about the step. Every action and page read below is bounded, so a
// missing element fails in seconds with the step and the language in the message.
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

/** A condition that must turn true within the bound, else the step fails naming itself. */
const waitUntil = async (what: string, read: () => Promise<boolean>, ms = STEP_MS): Promise<void> => {
  const until = Date.now() + ms;
  for (;;) {
    if (await read()) return;
    if (Date.now() > until) throw new Error(`${what}: not true within ${ms} ms`);
    await sleep(100);
  }
};

const t = (lang: UiLang, key: string, params?: Record<string, string | number>): string => translate(lang, key, params);

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const signInLocalized = async (page: Page, lang: UiLang, headingName: string, what: string): Promise<void> => {
  if (lang === 'hi') await page.addInitScript("try { localStorage.setItem('arzi.uiLang', 'hi'); } catch {}");
  await page.goto('/', { timeout: STEP_MS });
  await expect(page.getByRole('button', { name: 'Sign in with Google (test)' }), `the test Google sign-in button (${lang})`)
    .toBeVisible({ timeout: STEP_MS });
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click({ timeout: ACTION_MS });
  await expect(page.getByRole('navigation', { name: t(lang, 'workspace.nav.main') }), `main navigation after sign-in (${lang})`)
    .toBeVisible({ timeout: STEP_MS });
  await expect(page.getByRole('heading', { level: 1, name: headingName, exact: true }).first(), `${what} (${lang})`)
    .toBeVisible({ timeout: STEP_MS });
};

const openNav = async (page: Page, lang: UiLang, key: string): Promise<void> => {
  const menu = page.getByRole('button', { name: t(lang, 'frame.layout.menu') });
  if (await menu.isVisible()) await menu.click({ timeout: ACTION_MS });
  const button = page.getByRole('navigation', { name: t(lang, 'workspace.nav.main') })
    .getByRole('button', { name: t(lang, key), exact: true });
  await expect(button, `the ${key} navigation button (${lang})`).toBeVisible({ timeout: STEP_MS });
  await button.click({ timeout: ACTION_MS });
  await expect(page.getByRole('heading', { level: 1, name: t(lang, key), exact: true }), `the ${key} heading (${lang})`)
    .toBeVisible({ timeout: STEP_MS });
};

const openNewDraftLocalized = async (page: Page, lang: UiLang, title: string): Promise<void> => {
  await openNav(page, lang, 'nav.drafts');
  const titleBox = page.getByRole('textbox', { name: t(lang, 'polish_due_drafts.form.case_title') });
  await expect(titleBox, `the case title box (${lang})`).toBeVisible({ timeout: STEP_MS });
  await titleBox.fill(title, { timeout: ACTION_MS });
  const create = page.getByRole('button', { name: t(lang, 'stagesix_home.form.create') });
  await expect(create, `the create draft button (${lang})`).toBeVisible({ timeout: STEP_MS });
  await create.click({ timeout: ACTION_MS });
  await expect(page.getByRole('tab', { name: t(lang, 'workspace.tab.entry'), exact: true }),
    `the new draft shows the entry tab (${lang})`).toHaveAttribute('aria-selected', 'true', { timeout: STEP_MS });
  const overview = t(lang, 'stagesix_brief.step.overview');
  await expect(page.getByRole('heading', { name: new RegExp(`^\\s*${escapeRe(overview)}`) }).first(),
    `the overview heading of the new draft (${lang})`).toBeVisible({ timeout: STEP_MS });
};

/** The stored id of the draft with this invented title, read straight from the browser's drafts database. */
const draftIdOf = (page: Page, title: string, lang: UiLang): Promise<string> => bounded(`reading the stored draft id (${lang})`,
  page.evaluate(
    `new Promise((resolve) => {
    const req = indexedDB.open(${JSON.stringify(`arzi-${ACCOUNT_SUB}`)});
    req.onerror = () => resolve('');
    req.onsuccess = () => {
      const db = req.result;
      try {
        const all = db.transaction('drafts', 'readonly').objectStore('drafts').getAll();
        all.onsuccess = () => {
          const found = (all.result || []).find((r) => r && r.meta && r.meta.title === ${JSON.stringify(title)});
          db.close();
          resolve(found ? found.meta.id : '');
        };
        all.onerror = () => resolve('');
      } catch {
        resolve('');
      }
    };
  })`,
  ) as Promise<string>);

/** Whether the held drafts read is still waiting and its release hook is ready. */
const listHoldState = (page: Page, lang: UiLang): Promise<{ held: boolean; ready: boolean; released: boolean }> =>
  bounded(`reading the held drafts list state (${lang})`, page.evaluate(
    `({ held: window.__draftListHeld === true, ready: typeof window.__releaseDraftsList === 'function', released: window.__draftListReleased === true })`,
  ) as Promise<{ held: boolean; ready: boolean; released: boolean }>);

/** What the page shows once the list may arrive: a Due row, an opened draft, or still neither. */
const listArrival = (page: Page, lang: UiLang, id: string): Promise<string> =>
  bounded(`reading the page after the list is released (${lang})`, page.evaluate(
    `(() => {
    if (document.querySelector(${JSON.stringify(`[data-due-title="${id}"]`)}) !== null) return 'due-row';
    if (document.getElementById('workspace-heading') !== null) return 'draft-open';
    return 'waiting';
  })()`,
  ) as Promise<string>);

/** Signs in again on a loaded address; the drafts list is held back, so the Drafts view shows while it waits. */
const signInWithHeldList = async (page: Page, lang: UiLang): Promise<void> => {
  await expect(page.getByRole('button', { name: 'Sign in with Google (test)' }), `the test Google sign-in button (${lang})`)
    .toBeVisible({ timeout: STEP_MS });
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click({ timeout: ACTION_MS });
  await expect(page.getByRole('navigation', { name: t(lang, 'workspace.nav.main') }), `main navigation after sign-in (${lang})`)
    .toBeVisible({ timeout: STEP_MS });
  await expect(page.getByRole('heading', { level: 1, name: t(lang, 'nav.drafts'), exact: true }),
    `the Drafts view shows while the held list waits (${lang})`).toBeVisible({ timeout: STEP_MS });
  await waitUntil(`the drafts list read is held (${lang})`, async () => {
    const state = await listHoldState(page, lang);
    return state.held && state.ready && !state.released;
  });
};

const releaseList = async (page: Page, lang: UiLang): Promise<void> => {
  await bounded(`releasing the held drafts list (${lang})`, page.evaluate('window.__releaseDraftsList()') as Promise<void>);
  await waitUntil(`the held drafts list is released (${lang})`, async () => (await listHoldState(page, lang)).released);
};

// ---- cases, in English and in Hindi ---------------------------------------------------------------------------

for (const lang of ['en', 'hi'] as const) {
  test(`a view chosen while the drafts list is held stays in front and the addressed draft is not opened (${lang})`, async ({ page }) => {
    const world = await fakeRelay(page);
    const title = `Invented address restore chosen view ${lang}`;
    await signInLocalized(page, lang, t(lang, 'nav.due'), 'the first view after sign-in');
    await openNewDraftLocalized(page, lang, title);
    const id = await draftIdOf(page, title, lang);
    expect(id, `the created draft has a stored id (${lang})`).not.toBe('');

    // Open the address that names the draft's brief, with the drafts list held back on this load.
    await page.addInitScript(LIST_HOLD_SCRIPT);
    await page.goto(`/#/draft/${id}/brief`, { timeout: STEP_MS });
    // The address differs from the one already shown only by its hash, so reload for a fresh first load of it.
    await page.reload({ timeout: STEP_MS });
    await signInWithHeldList(page, lang);

    // The advocate picks Due in the navigation while the list is still loading.
    await openNav(page, lang, 'nav.due');
    expect((await listHoldState(page, lang)).released, `the list is still held when Due is chosen (${lang})`).toBe(false);
    expect((await listHoldState(page, lang)).held, `the list read was held before Due was chosen (${lang})`).toBe(true);

    // Release the list and let it arrive: the choice of Due stands and the draft stays closed.
    await releaseList(page, lang);
    await waitUntil(`the released drafts list arrives (${lang})`, async () => (await listArrival(page, lang, id)) !== 'waiting');
    await expect(page.getByRole('heading', { level: 1, name: t(lang, 'nav.due'), exact: true }),
      `Due stays in front after the late list (${lang})`).toBeVisible({ timeout: STEP_MS });
    await expect(page.locator(`[data-due-title="${id}"]`), `the released list shows the draft's row in Due (${lang})`)
      .toBeVisible({ timeout: STEP_MS });
    expect(await page.getByRole('heading', { level: 1, name: title, exact: true }).count(),
      `the late restore does not open the draft named in the address (${lang})`).toBe(0);
    expect(await page.locator('#workspace-heading').count(), `no draft workspace heading after the late list (${lang})`).toBe(0);
    expect(new URL(page.url()).hash, `the address stays on Due (${lang})`).toBe('#/due');
    expect(world.escaped, `nothing left the browser (${lang})`).toEqual([]);
  });

  test(`with no view chosen, the addressed draft opens once the held drafts list arrives (${lang})`, async ({ page }) => {
    const world = await fakeRelay(page);
    const title = `Invented address restore plain ${lang}`;
    await signInLocalized(page, lang, t(lang, 'nav.due'), 'the first view after sign-in');
    await openNewDraftLocalized(page, lang, title);
    const id = await draftIdOf(page, title, lang);
    expect(id, `the created draft has a stored id (${lang})`).not.toBe('');

    // Open the address that names the draft's brief, with the drafts list held back on this load.
    await page.addInitScript(LIST_HOLD_SCRIPT);
    await page.goto(`/#/draft/${id}/brief`, { timeout: STEP_MS });
    // The address differs from the one already shown only by its hash, so reload for a fresh first load of it.
    await page.reload({ timeout: STEP_MS });
    await signInWithHeldList(page, lang);
    expect((await page.getByRole('heading', { level: 1, name: title, exact: true }).count()),
      `the draft has not opened while the list is held (${lang})`).toBe(0);

    // With no view chosen, the list arrives and the draft named in the address opens.
    await releaseList(page, lang);
    await expect(page.getByRole('heading', { level: 1, name: title, exact: true }),
      `the draft named in the address opens once the list arrives (${lang})`).toBeVisible({ timeout: STEP_MS });
    await expect(page.getByRole('tab', { name: t(lang, 'workspace.tab.entry'), exact: true }),
      `the restored draft shows its entry tab (${lang})`).toHaveAttribute('aria-selected', 'true', { timeout: STEP_MS });
    expect(new URL(page.url()).hash, `the address keeps the restored draft (${lang})`).toBe(`#/draft/${id}/brief`);
    expect(world.escaped, `nothing left the browser (${lang})`).toEqual([]);
  });
}
