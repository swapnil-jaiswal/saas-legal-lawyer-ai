// Dictate, end to end on the real screens with the single Dictate bar: one Dictate button in the draft header that
// names the focused box, the review bar at the foot with the language choice and the text to check, an edit,
// Insert at the cursor with the focus back in the box, and the draft saved as typed text would be. Also: dictation
// off in /v1/me leaves no Dictate button anywhere; a 429 dictation_paused answer shows the plain daily-limit words,
// never the relay's; the recording keeps going when the box scrolls out of view; switching the draft tab while
// recording keeps the spoken text in the review bar and Insert waits for the box to be shown; and at 375 px the
// Stop button stands clear of the bar at the foot. Only the outside world is faked (Google, the relay and every
// other off-origin request). The browser records with Chromium's fake microphone, so no real sound is taken and
// nothing leaves the page.
//
// Run it on its own port:
//   ARZI_WEB_PORT=5465 timeout 600 npx playwright test e2e/dictate.spec.ts --workers=2 --trace off
import { expect, test, type Page } from '@playwright/test';
import { ACCOUNT_SUB, EMAIL, expectNoHorizontalScroll, openStep, openTab, signIn } from './fixtures/flow';

// Chromium's own fake microphone and its auto-answered permission prompt: getUserMedia resolves with made-up sound.
test.use({
  launchOptions: {
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  },
});

// ---- the invented words -----------------------------------------------------------------------------------

const INITIAL_FACTS = 'Invented opening line. Closing line.';
/** The caret stands after the first sentence, so the dictated text lands in the middle of the box. */
const CARET_AT = INITIAL_FACTS.indexOf(' Closing line.');
const DICTATED = 'Invented dictated words.';
const EDITED = 'Invented dictated words, corrected by hand.';
const EXPECTED_FACTS = `${INITIAL_FACTS.slice(0, CARET_AT)} ${EDITED}${INITIAL_FACTS.slice(CARET_AT)}`;
const EXPECTED_CARET = CARET_AT + 1 + EDITED.length;
const PAUSED_WORDS = 'Your time for dictation today is used up. Come back tomorrow.';
const RELAY_PAUSED_WORDS = "Today's dictation time is used up. It starts again tomorrow.";
const FIELD_LABEL = 'Bare facts';
const DICTATE = 'Dictate';
const STOP = 'Stop';
const INSERT_NAME = `Insert into ${FIELD_LABEL}`;
const LANGUAGE_OPTIONS = ['English', 'Hindi (beta)', 'Mixed'];

// ---- the outside world ------------------------------------------------------------------------------------

interface DictationBlock {
  enabled: boolean;
  secondsLeftToday: number;
}

interface DictateCall {
  audioLength: number;
  audioIsBase64: boolean;
  bodyKeys: string[];
  mime: string | null;
  language: string | null;
  durationMs: number | null;
  pieceId: string | null;
  authorization: string | null;
  status: number;
}

interface DictationWorld {
  /** Every POST /v1/dictate that reached the fake relay, in order. */
  dictateCalls: DictateCall[];
  /** How many times /v1/me was read. */
  meCalls: () => number;
  /** Every off-origin request that was not one of the fakes; each one was refused. */
  escaped: string[];
}

interface DictationRelayOptions {
  /** The block /v1/me carries. Omitted: enabled with 600 seconds left. */
  dictation?: DictationBlock;
  /** 'paused': every /v1/dictate answers the relay's 429 dictation_paused refusal. */
  dictateAnswer?: 'ok' | 'paused';
  /** The invented text for each piece in order; the last one answers every later piece. */
  texts?: string[];
  /** The seconds left today the /v1/dictate answer carries. */
  secondsLeftAfter?: number;
}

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

/** Fakes Google, the older sign-in button's relay routes, /v1/me with a dictation block and POST /v1/dictate. */
const fakeDictationRelay = async (page: Page, options: DictationRelayOptions = {}): Promise<DictationWorld> => {
  const dictateCalls: DictateCall[] = [];
  const escaped: string[] = [];
  const texts = options.texts ?? [DICTATED];
  const block = options.dictation ?? { enabled: true, secondsLeftToday: 600 };
  let meCalls = 0;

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
    // The older button: these tests are about dictation, not about the way in.
    if (path === '/v1/auth/config' && req.method() === 'GET') {
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ oneSignIn: false }) });
    }
    if (path === '/v1/me' && req.method() === 'GET') {
      meCalls += 1;
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ ...meBody, dictation: block }) });
    }
    if (path === '/v1/dictate' && req.method() === 'POST') {
      const raw = req.postData() ?? '';
      const parsed = raw === '' ? null : (JSON.parse(raw) as Record<string, unknown>);
      const audio = parsed !== null && typeof parsed.audio === 'string' ? parsed.audio : '';
      const auth = await req.headerValue('authorization');
      const paused = options.dictateAnswer === 'paused';
      dictateCalls.push({
        audioLength: audio.length,
        audioIsBase64: audio !== '' && /^[A-Za-z0-9+/]+={0,2}$/.test(audio),
        bodyKeys: parsed === null ? [] : Object.keys(parsed).sort(),
        mime: parsed !== null && typeof parsed.mime === 'string' ? parsed.mime : null,
        language: parsed !== null && typeof parsed.language === 'string' ? parsed.language : null,
        durationMs: parsed !== null && typeof parsed.durationMs === 'number' ? parsed.durationMs : null,
        pieceId: parsed !== null && typeof parsed.pieceId === 'string' ? parsed.pieceId : null,
        authorization: auth ?? null,
        status: paused ? 429 : 200,
      });
      if (paused) {
        return route.fulfill({
          status: 429,
          headers,
          body: JSON.stringify({ error: { code: 'dictation_paused', message: RELAY_PAUSED_WORDS } }),
        });
      }
      const text = texts[Math.min(dictateCalls.length - 1, texts.length - 1)] ?? '';
      return route.fulfill({
        status: 200,
        headers,
        body: JSON.stringify({ text, secondsLeftToday: options.secondsLeftAfter ?? 480 }),
      });
    }
    return route.fulfill({ status: 404, headers, body: JSON.stringify({ error: { code: 'not_found', message: 'x' } }) });
  });
  return { dictateCalls, meCalls: () => meCalls, escaped };
};

// ---- steps taken from the real screens --------------------------------------------------------------------

/** The Drafts list. At a phone width the navigation folds behind Menu, so Menu is pressed only when it is shown. */
const showDrafts = async (page: Page): Promise<void> => {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Drafts', exact: true }).click();
};

/** Creates a new draft from the drafts list and opens the Brief step that holds the facts box. */
const openNewDraft = async (page: Page, title: string): Promise<void> => {
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
  await openStep(page, 'The order and the facts');
};

/** The draft header, where the single Dictate button lives. */
const draftHeader = (page: Page) => page.locator('.draft-header');
/** The single Dictate/Stop button in the draft header. */
const headerButton = (page: Page, name: 'Dictate' | 'Stop') =>
  draftHeader(page).getByRole('button', { name, exact: true });
/** The review bar at the foot of the screen. */
const reviewBar = (page: Page) => page.locator('.dictation-bar');

/** Puts the caret at `at` in the text box with this label, as a click there would. */
const putCaret = async (page: Page, label: string, at: number): Promise<void> => {
  await page.evaluate(`(() => {
    const found = Array.from(document.querySelectorAll('label')).find((item) => (item.textContent || '').trim() === ${JSON.stringify(label)});
    const box = found && found.htmlFor ? document.getElementById(found.htmlFor) : null;
    if (box === null) throw new Error('no text box labelled ${label}');
    box.focus();
    box.setSelectionRange(${at}, ${at});
  })()`);
};

/** Focus and caret of the text box with this label, read from the page itself. */
const boxState = (page: Page, label: string): Promise<{ focused: boolean; start: number; end: number }> =>
  page.evaluate<{ focused: boolean; start: number; end: number }>(`(() => {
    const found = Array.from(document.querySelectorAll('label')).find((item) => (item.textContent || '').trim() === ${JSON.stringify(label)});
    const box = found && found.htmlFor ? document.getElementById(found.htmlFor) : null;
    if (box === null) return { focused: false, start: -1, end: -1 };
    return { focused: document.activeElement === box, start: box.selectionStart, end: box.selectionEnd };
  })()`);

/** The stored draft with this title, as JSON text, from the account's own IndexedDB; '' when absent. */
const storedDraft = (page: Page, title: string): Promise<string> =>
  page.evaluate<string>(`(async ({ dbName, title }) => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open(dbName);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    if (!db.objectStoreNames.contains('drafts')) { db.close(); return ''; }
    const tx = db.transaction('drafts', 'readonly');
    const records = await new Promise((resolve, reject) => {
      const all = tx.objectStore('drafts').getAll();
      all.onsuccess = () => resolve(all.result);
      all.onerror = () => reject(all.error);
    });
    db.close();
    const found = records.find((record) => record && record.meta && record.meta.title === title);
    return found === undefined ? '' : JSON.stringify(found);
  })(${JSON.stringify({ dbName: `arzi-${ACCOUNT_SUB}`, title })})`);

/** Waits until the recording clock has counted a whole second, so the piece is long enough to be sent. */
const waitOneSecond = async (page: Page): Promise<void> => {
  await expect(reviewBar(page).locator('.dictation-bar__timer')).toHaveText('0:01', { timeout: 5_000 });
  // A little more sound, so the fake microphone's beep has been sampled and the piece is past the 500 ms floor.
  await page.waitForTimeout(400);
};

/** Focus the facts box so the header names it, then press the one Dictate button. */
const startFromHeader = async (
  page: Page,
  facts = page.getByRole('textbox', { name: FIELD_LABEL, exact: true }),
): Promise<void> => {
  await facts.click();
  await expect(draftHeader(page).getByText(`Dictate into ${FIELD_LABEL}`, { exact: true })).toBeVisible();
  await headerButton(page, DICTATE).click();
};

// ---- the whole flow ---------------------------------------------------------------------------------------

test('dictate into the facts box: header button, review bar, check, edit, insert at the cursor, saved', async ({ page }) => {
  test.setTimeout(90_000);
  const world = await fakeDictationRelay(page, { texts: [DICTATED], secondsLeftAfter: 480 });
  await page.goto('/');
  await signIn(page);
  const title = 'Invented dictate flow writ';
  await openNewDraft(page, title);

  const facts = page.getByRole('textbox', { name: FIELD_LABEL, exact: true });
  const header = draftHeader(page);
  const bar = reviewBar(page);

  // The one Dictate button sits in the draft header, with the minutes left beside it, and no per-box strip exists.
  await expect(headerButton(page, DICTATE)).toBeVisible();
  await expect(header.getByText('Dictation: 10 min left today')).toBeVisible();
  await expect(page.locator('.box-dictation')).toHaveCount(0);
  await expect(page.getByRole('button', { name: `Dictate: ${FIELD_LABEL}`, exact: true })).toHaveCount(0);

  // A sentence is already typed and the caret stands between the two sentences.
  await facts.fill(INITIAL_FACTS);
  await putCaret(page, FIELD_LABEL, CARET_AT);
  expect((await boxState(page, FIELD_LABEL)).start).toBe(CARET_AT);
  await expect(header.getByText(`Dictate into ${FIELD_LABEL}`, { exact: true })).toBeVisible();

  // First press of the single Dictate button on this device shows the first-use notice; nothing records before
  // Continue, and Continue starts the recording.
  await headerButton(page, DICTATE).click();
  await expect(page.getByText('Before you start')).toBeVisible();
  await expect(headerButton(page, STOP)).toHaveCount(0);
  expect(world.dictateCalls).toHaveLength(0);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(headerButton(page, STOP)).toBeVisible({ timeout: 10_000 });
  await expect(bar).toBeVisible();
  await expect(bar.getByText('Listening…')).toBeVisible();
  expect(world.dictateCalls).toHaveLength(0);

  // The review bar carries the one language choice, with the three options; it waits while the microphone is on.
  const langSelect = bar.getByLabel('Language');
  await expect(langSelect).toBeVisible();
  await expect(langSelect).toHaveValue('en');
  await expect(langSelect.locator('option')).toHaveText(LANGUAGE_OPTIONS);
  await expect(langSelect).toBeDisabled();

  await waitOneSecond(page);
  expect(world.dictateCalls).toHaveLength(0);

  // Stop: the piece goes to the relay, and the text to check appears in the review bar. Nothing is in the box yet.
  await headerButton(page, STOP).click();
  const checkBox = bar.getByLabel('Dictated text to check');
  await expect(checkBox).toHaveValue(DICTATED, { timeout: 10_000 });
  await expect(facts, 'the box is unchanged until Insert').toHaveValue(INITIAL_FACTS);
  await expect(langSelect, 'the language choice is usable again once recording is over').toBeEnabled();

  // What went to /v1/dictate: one piece of sound, its format, the language and the length, under the sign-in.
  expect(world.dictateCalls).toHaveLength(1);
  const call = world.dictateCalls[0]!;
  expect(call.bodyKeys).toEqual(['audio', 'durationMs', 'language', 'mime', 'pieceId']);
  expect(call.pieceId ?? '').toMatch(/^\S+$/);
  expect(call.audioIsBase64, 'the sound is base64 of one sound file').toBe(true);
  expect(call.audioLength).toBeGreaterThan(100);
  expect(call.mime ?? '').toMatch(/^audio\/(webm;codecs=opus|mp4|ogg;codecs=opus)$/);
  expect(call.language).toBe('en');
  expect(call.durationMs ?? 0).toBeGreaterThanOrEqual(500);
  expect(call.durationMs ?? 0).toBeLessThan(15_000);
  expect(call.authorization ?? '').toMatch(/^Bearer .+$/);
  expect(world.escaped, 'nothing left the browser').toEqual([]);

  // The text to check is edited, then Insert into <label> puts the edit in the facts box at the caret.
  await checkBox.fill(EDITED);
  await expect(checkBox).toHaveValue(EDITED);
  const insert = bar.getByRole('button', { name: INSERT_NAME, exact: true });
  await expect(insert).toBeEnabled();
  await insert.click();

  await expect(facts).toHaveValue(EXPECTED_FACTS);
  await expect(bar).toHaveCount(0);
  // One space where words would touch, the rest of the box untouched, the cursor after the inserted words, and
  // the focus back in the box.
  await expect(facts).toBeFocused();
  await expect.poll(async () => (await boxState(page, FIELD_LABEL)).start,
    { message: 'the cursor stands after the inserted words' }).toBe(EXPECTED_CARET);
  const after = await boxState(page, FIELD_LABEL);
  expect(after.focused).toBe(true);
  expect(after.end).toBe(EXPECTED_CARET);

  // Saved as typed text would be: the autosave writes it, and a reload shows it in the box.
  await expect.poll(async () => storedDraft(page, title),
    { timeout: 15_000, message: 'the stored draft holds the inserted words' }).toContain(EXPECTED_FACTS);
  await page.reload();
  await signIn(page);
  await showDrafts(page);
  await page.getByRole('button', { name: title }).click();
  await openTab(page, 'Entry');
  await openStep(page, 'The order and the facts');
  await expect(page.getByRole('textbox', { name: FIELD_LABEL, exact: true })).toHaveValue(EXPECTED_FACTS);
});

// ---- dictation off ----------------------------------------------------------------------------------------

test('with dictation off in /v1/me there is no Dictate button anywhere', async ({ page }) => {
  const world = await fakeDictationRelay(page, { dictation: { enabled: false, secondsLeftToday: 0 } });
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented dictate off writ');
  await expect(page.getByRole('textbox', { name: FIELD_LABEL, exact: true })).toBeVisible();
  await expect.poll(world.meCalls).toBeGreaterThan(0);

  // No header button, no toolbar, no review bar, no wrapper, no per-box button or strip anywhere.
  await expect(headerButton(page, DICTATE)).toHaveCount(0);
  await expect(headerButton(page, STOP)).toHaveCount(0);
  await expect(page.locator('.dictation-toolbar')).toHaveCount(0);
  await expect(page.locator('.dictation-bar')).toHaveCount(0);
  await expect(page.locator('button.dictate__button')).toHaveCount(0);
  await expect(page.locator('.box-dictation')).toHaveCount(0);
  await expect(page.locator('.dictation-toolbar select, .dictation-bar select')).toHaveCount(0);

  // No per-box strips on the other stage that holds boxes either.
  await openTab(page, 'Sections');
  await expect(page.locator('button.dictate__button'), 'Draft stage').toHaveCount(0);
  await openTab(page, 'Questions');
  await expect(page.locator('#questions-in-draft')).toBeVisible();
  await expect(page.locator('#questions-in-draft button.dictate__button'), 'Questions panel').toHaveCount(0);
});

// ---- the 429 answer ----------------------------------------------------------------------------------------

test('a 429 dictation_paused answer shows the plain daily-limit words, not the relay\'s', async ({ page }) => {
  // The notice was read on an earlier visit on this device.
  await page.addInitScript(`try { localStorage.setItem('arzi.dictation.notice', 'seen'); } catch {}`);
  const world = await fakeDictationRelay(page, { dictateAnswer: 'paused' });
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented dictate limit writ');

  const facts = page.getByRole('textbox', { name: FIELD_LABEL, exact: true });
  const bar = reviewBar(page);
  await startFromHeader(page, facts);
  await expect(headerButton(page, STOP)).toBeVisible({ timeout: 10_000 });
  await waitOneSecond(page);
  await headerButton(page, STOP).click();

  const alert = bar.locator('.dictation-bar__error');
  await expect(alert).toBeVisible({ timeout: 10_000 });
  await expect(alert).toHaveText(PAUSED_WORDS);
  // The relay's own wording never reaches the screen.
  await expect(page.getByText(RELAY_PAUSED_WORDS)).toHaveCount(0);
  // A used-up allowance is not retried: one piece, one call.
  await page.waitForTimeout(500);
  expect(world.dictateCalls).toHaveLength(1);
  expect(world.dictateCalls[0]?.status).toBe(429);
  await expect(facts).toHaveValue('');
});

// ---- out of view -------------------------------------------------------------------------------------------

test('recording keeps going when the box scrolls out of view, and the review bar keeps the words', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(`try { localStorage.setItem('arzi.dictation.notice', 'seen'); } catch {}`);
  const world = await fakeDictationRelay(page, { texts: [DICTATED] });
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented dictate scroll writ');

  const facts = page.getByRole('textbox', { name: FIELD_LABEL, exact: true });
  const bar = reviewBar(page);
  await startFromHeader(page, facts);
  await expect(headerButton(page, STOP)).toBeVisible({ timeout: 10_000 });
  await waitOneSecond(page);

  // The one-step Brief is long: at its top the facts box stands far below the window. Scrolling back to the top
  // carries the box out of view, while the microphone stays on and the header button keeps saying Stop.
  await page.evaluate('window.scrollTo(0, 0)');
  const off = await page.evaluate<boolean>(`(() => {
    const found = Array.from(document.querySelectorAll('label')).find((item) => (item.textContent || '').trim() === ${JSON.stringify(FIELD_LABEL)});
    const box = found && found.htmlFor ? document.getElementById(found.htmlFor) : null;
    if (box === null) return true;
    const rect = box.getBoundingClientRect();
    return rect.bottom <= 0 || rect.top >= window.innerHeight;
  })()`);
  expect(off, 'the box is out of view').toBe(true);
  await expect(headerButton(page, STOP), 'the recording stays on while the box is out of view').toBeVisible();
  await expect(headerButton(page, STOP)).toBeEnabled();

  // Stop: the piece goes to the relay and the review bar at the foot holds the words to check.
  await headerButton(page, STOP).click();
  const checkBox = bar.getByLabel('Dictated text to check');
  await expect(checkBox).toHaveValue(DICTATED, { timeout: 10_000 });
  expect(world.dictateCalls).toHaveLength(1);

  // The words still belong to the facts box: Insert puts them there and the focus goes back to the box.
  const insert = bar.getByRole('button', { name: INSERT_NAME, exact: true });
  await expect(insert).toBeEnabled();
  await insert.click();
  await expect(facts).toHaveValue(DICTATED);
  await expect(facts).toBeFocused();
  await expect(bar).toHaveCount(0);
});

// ---- switching the draft tab while recording ----------------------------------------------------------------

test('switching the draft tab while recording keeps the spoken text in the review bar; Insert waits for Show', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(`try { localStorage.setItem('arzi.dictation.notice', 'seen'); } catch {}`);
  const world = await fakeDictationRelay(page, { texts: [DICTATED] });
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented dictate tab writ');

  const facts = page.getByRole('textbox', { name: FIELD_LABEL, exact: true });
  const bar = reviewBar(page);
  await facts.fill(INITIAL_FACTS);
  await startFromHeader(page, facts);
  await expect(headerButton(page, STOP)).toBeVisible({ timeout: 10_000 });
  await waitOneSecond(page);

  // Another stage while the microphone is on: recording continues and the review bar stays at the foot.
  await openTab(page, 'Sections');
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'false');
  await expect(bar).toBeVisible();
  await expect(headerButton(page, STOP), 'the recording stays on across stages').toBeVisible();
  await expect(headerButton(page, DICTATE)).toHaveCount(0);
  expect(world.dictateCalls).toHaveLength(0);

  // Stop: the words arrive in the review bar, and the header offers Show <label> because the box is on another stage.
  await headerButton(page, STOP).click();
  const checkBox = bar.getByLabel('Dictated text to check');
  await expect(checkBox).toHaveValue(DICTATED, { timeout: 10_000 });
  expect(world.dictateCalls).toHaveLength(1);
  const insert = bar.getByRole('button', { name: INSERT_NAME, exact: true });
  await expect(insert).toBeDisabled();
  const show = draftHeader(page).getByRole('button', { name: `Show ${FIELD_LABEL}`, exact: true });
  await expect(show).toBeVisible();

  // Show opens the Brief stage on the facts step again; the box is untouched until Insert.
  await show.click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(facts).toBeVisible();
  await expect(facts).toHaveValue(INITIAL_FACTS);
  await expect(insert).toBeEnabled();
  await insert.click();
  await expect(facts).toHaveValue(/Invented dictated words\./);
  await expect(bar).toHaveCount(0);
});

// ---- 375 px ------------------------------------------------------------------------------------------------

test('at 375 px the mic stands at the foot and Stop takes its place in the listening bar', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 375, height: 812 });
  const world = await fakeDictationRelay(page);
  // The notice was read on an earlier visit on this device; the first-use notice has its own test above.
  await page.addInitScript(`try { localStorage.setItem('arzi.dictation.notice', 'seen'); } catch {}`);
  await page.goto('/');
  await signIn(page);

  // The four views stand in the foot bar at this width; openNewDraft reaches them through showDrafts, which
  // presses Menu only after isVisible() says it is drawn (a narrower layout folds the navigation behind it).
  await openNewDraft(page, 'Invented dictate phone writ');

  const facts = page.getByRole('textbox', { name: FIELD_LABEL, exact: true });
  const bar = reviewBar(page);
  await facts.fill('Invented phone facts.');
  await facts.click();
  // At 375 px the header's target line is left out (the foot nudge and the review bar name the box).
  await expect(draftHeader(page).getByText(`Dictate into ${FIELD_LABEL}`, { exact: true })).toBeAttached();

  // The header has no Dictate button at this width; the mic at the foot is the one.
  await expect(headerButton(page, DICTATE)).toBeHidden();
  const mic = page.locator('.dictation-mic').getByRole('button', { name: DICTATE, exact: true });
  await expect(mic).toBeVisible();
  const micBox = (await mic.boundingBox())!;
  expect(Math.abs(micBox.x + micBox.width / 2 - 375 / 2), 'the mic stands in the middle').toBeLessThanOrEqual(2);
  expect(micBox.y + micBox.height, 'the mic ends inside the window').toBeLessThanOrEqual(812);
  expect(micBox.height).toBeGreaterThanOrEqual(44);
  const nav = await page.locator('.app-layout__nav').boundingBox();
  expect(nav, 'a phone has a bottom navigation').not.toBeNull();
  expect(nav!.y, 'the navigation stands at the foot').toBeGreaterThan(812 / 2);
  // DM-1: the mic is the centre cell of the foot bar, a 56 px circle raised 12 px above the bar's top edge.
  expect(micBox.width, 'the mic is a 56 px circle').toBeCloseTo(56, 0);
  expect(nav!.y - micBox.y, 'the mic is raised 12 px above the bar').toBeGreaterThanOrEqual(10);
  expect(nav!.y - micBox.y, 'the mic is raised 12 px above the bar').toBeLessThanOrEqual(14);
  expect(micBox.y + micBox.height, 'the mic circle sits inside the bar').toBeLessThanOrEqual(nav!.y + nav!.height + 1);
  // The bar has five equal cells while the draft with Dictate is open: Due, Drafts, [Dictate], Backup, Settings.
  const cellCount = await page.locator('.app-layout__nav > *').count();
  expect(cellCount, 'the bar keeps five cells in a draft').toBe(5);
  // The page can scroll a long way; the mic stays at the foot.
  await page.mouse.wheel(0, 2000);
  await expect(mic).toBeInViewport();
  await facts.scrollIntoViewIfNeeded();
  await mic.click();

  const stop = bar.getByRole('button', { name: STOP, exact: true });
  await expect(stop).toBeVisible({ timeout: 10_000 });
  await expect(bar.getByText('Listening…')).toBeVisible();
  await expect(mic, 'the mic hides while the listening bar shows').toBeHidden();
  // No empty box while listening.
  await expect(bar.getByLabel('Dictated text to check')).toBeHidden();
  await waitOneSecond(page);

  const stopBox = (await stop.boundingBox())!;
  const barBox = (await bar.boundingBox())!;
  expect(Math.abs(stopBox.x + stopBox.width / 2 - 375 / 2), 'Stop stands in the middle').toBeLessThanOrEqual(2);
  expect(stopBox.y + stopBox.height, 'Stop ends inside the window').toBeLessThanOrEqual(812);
  expect(stopBox.height).toBeGreaterThanOrEqual(44);
  expect(barBox.y + barBox.height, 'the review bar stands at the foot').toBeLessThanOrEqual(812 + 1);
  // On a phone the review bar takes the place of the bottom navigation while it is open.
  expect(await page.evaluate<string | undefined>('document.body.dataset.dictationBar')).toBe('open');

  // Nothing lies over Stop: at the centre of Stop the page answers with Stop itself.
  const hit = await page.evaluate<{ covered: boolean; under: string }>(`(() => {
    const stop = document.querySelector('.dictation-bar__stop');
    if (stop === null) return { covered: true, under: 'no Stop button' };
    const rect = stop.getBoundingClientRect();
    const at = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    const under = at === null ? 'nothing' : at.tagName.toLowerCase() + ' "' + (at.textContent || '').trim().slice(0, 30) + '"';
    return { covered: at === null || !(stop === at || stop.contains(at)), under };
  })()`);
  expect(hit.covered, `the Stop button answers at its centre (got ${hit.under})`).toBe(false);

  // Stop works from here: the text arrives in the review bar and the screen does not scroll sideways.
  await stop.click();
  const checkBox = bar.getByLabel('Dictated text to check');
  await expect(checkBox).toHaveValue(DICTATED, { timeout: 10_000 });
  expect(world.dictateCalls).toHaveLength(1);
  await expectNoHorizontalScroll(page, 375, 'Dictate at 375 px');
});
