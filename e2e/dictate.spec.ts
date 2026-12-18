// Dictate, end to end on the real screens: the button under the facts box, the first-use notice, recording in
// words, the text to check, an edit, Insert at the cursor with focus back in the box, and the draft saved as typed
// text would be. Also: dictation off in /v1/me leaves no Dictate button anywhere; a 429 dictation_paused answer
// shows the plain daily-limit words, never the relay's; and at 375 px the Stop button stands clear of the bar at
// the foot. Only the outside world is faked (Google, the relay and every other off-origin request). The browser
// records with Chromium's fake microphone, so no real sound is taken and nothing leaves the page.
//
// Run it on its own port:
//   ARZI_WEB_PORT=5401 timeout 300 npx playwright test e2e/dictate.spec.ts --repeat-each=2
import { expect, test, type Page } from '@playwright/test';
import { ACCOUNT_SUB, EMAIL, expectNoHorizontalScroll, openTab, signIn } from './fixtures/flow';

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
const NOTICE_TITLE = 'Before you start';
const NOTICE_TEXT = 'Your speech is sent to Arzi and on to its speech service to be turned into text. It is not '
  + 'stored. Please check the text.';
const PAUSED_WORDS = 'Your time for dictation today is used up. Come back tomorrow.';
const RELAY_PAUSED_WORDS = "Today's dictation time is used up. It starts again tomorrow.";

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
      const paused = options.dictateAnswer === 'paused';
      dictateCalls.push({
        audioLength: audio.length,
        audioIsBase64: audio !== '' && /^[A-Za-z0-9+/]+={0,2}$/.test(audio),
        bodyKeys: parsed === null ? [] : Object.keys(parsed).sort(),
        mime: parsed !== null && typeof parsed.mime === 'string' ? parsed.mime : null,
        language: parsed !== null && typeof parsed.language === 'string' ? parsed.language : null,
        durationMs: parsed !== null && typeof parsed.durationMs === 'number' ? parsed.durationMs : null,
        authorization: req.headers()['authorization'] ?? null,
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

/** Creates a new draft from the drafts list and opens it on its Entry tab. */
const openNewDraft = async (page: Page, title: string): Promise<void> => {
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Title' }).fill(title);
  await page.getByRole('button', { name: 'Create draft' }).click();
  await page.getByRole('button', { name: title }).click();
  await expect(page.getByRole('tab', { name: 'Entry' })).toHaveAttribute('aria-selected', 'true');
};

/** The Dictate row directly under the facts box: the box-dictation wrapper that follows its textarea. */
const factsRow = (page: Page) =>
  page.getByLabel('Bare facts').locator(
    'xpath=following-sibling::div[contains(concat(" ", normalize-space(@class), " "), " box-dictation ")]',
  );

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
  await expect(factsRow(page).getByRole('status')).toContainText('0:01', { timeout: 5_000 });
  // A little more sound, so the fake microphone's beep has been sampled and the piece is past the 500 ms floor.
  await page.waitForTimeout(300);
};

// ---- the whole flow ----------------------------------------------------------------------------------------

test('dictate under the facts box: notice, record, check, edit, insert at the cursor, saved', async ({ page }) => {
  test.setTimeout(90_000);
  const world = await fakeDictationRelay(page, { texts: [DICTATED], secondsLeftAfter: 480 });
  await page.goto('/');
  await signIn(page);
  const title = 'Invented dictate flow writ';
  await openNewDraft(page, title);

  // Dictate sits under the facts box: same column, below the box's lower edge.
  const facts = page.getByLabel('Bare facts');
  const row = factsRow(page);
  await expect(row).toHaveCount(1);
  const dictate = row.getByRole('button', { name: 'Dictate', exact: true });
  await expect(dictate).toBeVisible();
  const boxRect = (await facts.boundingBox())!;
  const dictateRect = (await dictate.boundingBox())!;
  expect(dictateRect.y, 'Dictate stands under the facts box').toBeGreaterThanOrEqual(boxRect.y + boxRect.height);

  // A sentence is already typed and the caret stands between the two sentences.
  await facts.fill(INITIAL_FACTS);
  await putCaret(page, 'Bare facts', CARET_AT);
  expect((await boxState(page, 'Bare facts')).start).toBe(CARET_AT);

  // First press: the notice stands before the microphone is asked for, and nothing is sent yet.
  await dictate.click();
  const notice = row.getByRole('group', { name: NOTICE_TITLE });
  await expect(notice).toBeVisible();
  await expect(notice).toContainText(NOTICE_TEXT);
  expect(world.dictateCalls).toHaveLength(0);
  await expect(row.getByRole('button', { name: 'Stop', exact: true })).toHaveCount(0);

  // Continue: recording begins and is said in words, with the minutes left from /v1/me.
  await notice.getByRole('button', { name: 'Continue' }).click();
  const status = row.getByRole('status');
  await expect(status).toContainText('Recording', { timeout: 10_000 });
  await expect(row.getByText('10 minutes left today')).toBeVisible();
  await expect(row.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await waitOneSecond(page);
  expect(world.dictateCalls).toHaveLength(0);

  // Stop: the piece goes to the relay, and the text to check appears. Nothing is in the box until Insert.
  await row.getByRole('button', { name: 'Stop', exact: true }).click();
  const preview = row.getByRole('region', { name: 'Dictated text' });
  await expect(preview).toBeVisible({ timeout: 10_000 });
  await expect(preview).toContainText('Check numbers, dates, sections and names.');
  const checkBox = preview.getByLabel('Text to check');
  await expect(checkBox).toHaveValue(DICTATED);
  await expect(facts, 'the box is unchanged until Insert').toHaveValue(INITIAL_FACTS);

  // What went to /v1/dictate: one piece of sound, its format, the language and the length, under the sign-in.
  expect(world.dictateCalls).toHaveLength(1);
  const call = world.dictateCalls[0]!;
  expect(call.bodyKeys).toEqual(['audio', 'durationMs', 'language', 'mime']);
  expect(call.audioIsBase64, 'the sound is base64 of one sound file').toBe(true);
  expect(call.audioLength).toBeGreaterThan(100);
  expect(call.mime ?? '').toMatch(/^audio\/(webm;codecs=opus|mp4|ogg;codecs=opus)$/);
  expect(call.language).toBe('en');
  expect(call.durationMs ?? 0).toBeGreaterThanOrEqual(500);
  expect(call.durationMs ?? 0).toBeLessThan(15_000);
  expect(call.authorization ?? '').toMatch(/^Bearer .+$/);
  expect(world.escaped, 'nothing left the browser').toEqual([]);

  // The text to check is edited, then Insert puts the edit in the facts box at the caret.
  await checkBox.fill(EDITED);
  await expect(checkBox).toHaveValue(EDITED);
  await preview.getByRole('button', { name: 'Insert', exact: true }).click();

  await expect(facts).toHaveValue(EXPECTED_FACTS);
  await expect(preview).toHaveCount(0);
  // One space where words would touch, the rest of the box untouched, the cursor after the inserted words, and
  // the focus back in the box.
  await expect(facts).toBeFocused();
  await expect.poll(async () => (await boxState(page, 'Bare facts')).start,
    { message: 'the cursor stands after the inserted words' }).toBe(EXPECTED_CARET);
  const after = await boxState(page, 'Bare facts');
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
  await expect(page.getByLabel('Bare facts')).toHaveValue(EXPECTED_FACTS);
});

// ---- dictation off ----------------------------------------------------------------------------------------

test('with dictation off in /v1/me there is no Dictate button anywhere', async ({ page }) => {
  const world = await fakeDictationRelay(page, { dictation: { enabled: false, secondsLeftToday: 0 } });
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented dictate off writ');
  await expect(page.getByLabel('Bare facts')).toBeVisible();
  await expect.poll(world.meCalls).toBeGreaterThan(0);

  // No button, no wrapper, no row anywhere on the Entry tab.
  await expect(page.getByRole('button', { name: 'Dictate', exact: true })).toHaveCount(0);
  await expect(page.locator('button.dictate__button')).toHaveCount(0);
  await expect(page.locator('.box-dictation')).toHaveCount(0);
  await expect(factsRow(page)).toHaveCount(0);

  // Nor on the other tabs that hold text boxes.
  for (const tab of ['Sections', 'Questions'] as const) {
    await openTab(page, tab);
    await expect(page.locator('button.dictate__button'), `${tab} tab`).toHaveCount(0);
  }
});

// ---- the 429 answer ----------------------------------------------------------------------------------------

test('a 429 dictation_paused answer shows the plain daily-limit words, not the relay\'s', async ({ page }) => {
  // The notice was read on an earlier visit on this device.
  await page.addInitScript(`try { localStorage.setItem('arzi.dictation.notice', 'seen'); } catch {}`);
  const world = await fakeDictationRelay(page, { dictateAnswer: 'paused' });
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented dictate limit writ');

  const row = factsRow(page);
  await expect(row.getByRole('button', { name: 'Dictate', exact: true })).toBeVisible();
  await row.getByRole('button', { name: 'Dictate', exact: true }).click();
  await expect(row.getByRole('status')).toContainText('Recording', { timeout: 10_000 });
  await waitOneSecond(page);
  await row.getByRole('button', { name: 'Stop', exact: true }).click();

  const alert = row.getByRole('alert');
  await expect(alert).toBeVisible({ timeout: 10_000 });
  await expect(alert).toHaveText(PAUSED_WORDS);
  // The relay's own wording never reaches the screen.
  await expect(page.getByText(RELAY_PAUSED_WORDS)).toHaveCount(0);
  // A used-up allowance is not retried: one piece, one call.
  await page.waitForTimeout(500);
  expect(world.dictateCalls).toHaveLength(1);
  expect(world.dictateCalls[0]?.status).toBe(429);
  await expect(page.getByLabel('Bare facts')).toHaveValue('');
});

// ---- 375 px ------------------------------------------------------------------------------------------------

test('at 375 px Stop is visible and stands clear of the bar at the foot', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 375, height: 812 });
  const world = await fakeDictationRelay(page);
  await page.goto('/');
  await signIn(page);

  // The four views stand in the foot bar at this width; openNewDraft reaches them through showDrafts, which
  // presses Menu only after isVisible() says it is drawn (a narrower layout folds the navigation behind it).
  await openNewDraft(page, 'Invented dictate phone writ');

  const facts = page.getByLabel('Bare facts');
  const row = factsRow(page);
  await facts.fill('Invented phone facts.');
  await row.getByRole('button', { name: 'Dictate', exact: true }).click();
  await row.getByRole('group', { name: NOTICE_TITLE }).getByRole('button', { name: 'Continue' }).click();

  const stop = row.getByRole('button', { name: 'Stop', exact: true });
  await expect(stop).toBeVisible({ timeout: 10_000 });
  await expect(row.getByRole('status')).toContainText('Recording');
  await waitOneSecond(page);

  // Bring Stop to where a thumb would press it and measure it against the window and the bar at the foot.
  await stop.scrollIntoViewIfNeeded();
  const stopBox = (await stop.boundingBox())!;
  const barBox = (await page.getByRole('navigation', { name: 'Main' }).boundingBox())!;
  expect(stopBox.x).toBeGreaterThanOrEqual(0);
  expect(stopBox.x + stopBox.width).toBeLessThanOrEqual(375);
  expect(stopBox.y).toBeGreaterThanOrEqual(0);
  expect(stopBox.y + stopBox.height, 'Stop ends inside the window').toBeLessThanOrEqual(812);
  expect(stopBox.y + stopBox.height, 'Stop ends above the bar at the foot').toBeLessThanOrEqual(barBox.y + 1);

  // Nothing lies over it: at the centre of Stop the page answers with Stop itself.
  const hit = await page.evaluate<{ covered: boolean; under: string }>(`(() => {
    const found = Array.from(document.querySelectorAll('label')).find((item) => (item.textContent || '').trim() === 'Bare facts');
    const box = found && found.htmlFor ? document.getElementById(found.htmlFor) : null;
    const wrapper = box ? box.nextElementSibling : null;
    const stop = wrapper ? Array.from(wrapper.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === 'Stop') : null;
    if (stop === null) return { covered: true, under: 'no Stop button' };
    const rect = stop.getBoundingClientRect();
    const at = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    const under = at === null ? 'nothing' : at.tagName.toLowerCase() + ' "' + (at.textContent || '').trim().slice(0, 30) + '"';
    return { covered: at === null || !(stop === at || stop.contains(at)), under };
  })()`);
  expect(hit.covered, `the Stop button answers at its centre (got ${hit.under})`).toBe(false);

  // Stop works from here: the preview comes and the screen does not scroll sideways.
  await stop.click();
  const preview = row.getByRole('region', { name: 'Dictated text' });
  await expect(preview).toBeVisible({ timeout: 10_000 });
  await expect(preview.getByLabel('Text to check')).toHaveValue(DICTATED);
  expect(world.dictateCalls).toHaveLength(1);
  await expectNoHorizontalScroll(page, 375, 'Dictate at 375 px');
});
