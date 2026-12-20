// The single Dictate bar, end to end on the real screens at a laptop (1366x768) and a phone (390x844): one
// Dictate button in the draft header that names the focused box, no per-box Dictate strips anywhere, a stubbed
// relay and Chromium's fake microphone, the review bar at the foot with Insert and Discard, Insert putting the
// text in the focused box, no sideways scroll on the phone and every control at least 44 px. Only the outside
// world is faked (Google and the relay). No real sound is taken and no real names or case text are used.
//
// Run it on its own port:
//   ARZI_WEB_PORT=5464 npx playwright test e2e/dictate-bar.spec.ts --workers=2
import { expect, test, type Page } from '@playwright/test';
import { ACCOUNT_SUB, EMAIL, expectNoHorizontalScroll, openNewDraft, openStep, signIn } from './fixtures/flow';

// Chromium's own fake microphone and its auto-answered permission prompt: getUserMedia resolves with made-up sound.
test.use({
  launchOptions: {
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  },
});

const FIELD_LABEL = 'Bare facts';
const DICTATE = 'Dictate';
const STOP = 'Stop';
const DICTATED = 'Invented dictated words.';
const INSERT = `Insert into ${FIELD_LABEL}`;
const DISCARD = 'Discard';
const NOTICE_KEY = 'arzi.dictation.notice';

const VIEWPORTS = [
  { name: 'laptop', width: 1366, height: 768 },
  { name: 'phone', width: 390, height: 844 },
  { name: 'tablet', width: 820, height: 1180 },
] as const;

interface DictateCall {
  audioLength: number;
  mime: string | null;
  language: string | null;
  durationMs: number | null;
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

/** Fakes Google, the older sign-in routes, /v1/me with a dictation block and POST /v1/dictate. */
const fakeDictationRelay = async (page: Page): Promise<{ dictateCalls: DictateCall[]; escaped: string[] }> => {
  const dictateCalls: DictateCall[] = [];
  const escaped: string[] = [];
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
      return route.fulfill({
        status: 200,
        headers,
        body: JSON.stringify({ ...meBody, dictation: { enabled: true, secondsLeftToday: 600 } }),
      });
    }
    if (path === '/v1/dictate' && req.method() === 'POST') {
      const raw = req.postData() ?? '';
      const parsed = raw === '' ? null : (JSON.parse(raw) as Record<string, unknown>);
      const audio = parsed !== null && typeof parsed.audio === 'string' ? parsed.audio : '';
      dictateCalls.push({
        audioLength: audio.length,
        mime: parsed !== null && typeof parsed.mime === 'string' ? parsed.mime : null,
        language: parsed !== null && typeof parsed.language === 'string' ? parsed.language : null,
        durationMs: parsed !== null && typeof parsed.durationMs === 'number' ? parsed.durationMs : null,
      });
      return route.fulfill({
        status: 200,
        headers,
        body: JSON.stringify({ text: DICTATED, secondsLeftToday: 480 }),
      });
    }
    return route.fulfill({ status: 404, headers, body: JSON.stringify({ error: { code: 'not_found', message: 'x' } }) });
  });
  return { dictateCalls, escaped };
};

const openFactsStep = async (page: Page, title: string): Promise<void> => {
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, title);
  await openStep(page, 'The order and the facts');
  await expect(page.getByRole('textbox', { name: FIELD_LABEL, exact: true })).toBeVisible();
};

/** The one Dictate button, inside the draft header. */
const headerDictate = (page: Page) =>
  page.locator('.draft-header').getByRole('button', { name: DICTATE, exact: true });
/** Below the laptop width: the mic at the foot of the screen. */
const footMic = (page: Page) => page.locator('.dictation-mic').getByRole('button', { name: DICTATE, exact: true });
/** The Dictate control for this width: the header button on a laptop, the foot mic on a phone. */
const dictateFor = (page: Page, phone: boolean) => (phone ? footMic(page) : headerDictate(page));
/** Stop for this width: in the header on a laptop, in the listening bar on a phone. */
const stopFor = (page: Page, phone: boolean) =>
  (phone ? page.locator('.dictation-bar') : page.locator('.draft-header')).getByRole('button', { name: STOP, exact: true });

/** Every visible button and select in the header toolbar and the review bar is at least 44 by 44 px. */
const expectFortyFour = async (page: Page): Promise<void> => {
  const small = await page.evaluate<{ label: string; width: number; height: number }[]>(`(() => {
    const out = [];
    for (const el of document.querySelectorAll('.dictation-toolbar button, .dictation-toolbar select, .dictation-bar button, .dictation-bar select, .dictation-mic button')) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      if (rect.width < 44 - 0.5 || rect.height < 44 - 0.5) {
        out.push({ label: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40), width: rect.width, height: rect.height });
      }
    }
    return out;
  })()`);
  expect(small, 'every control is 44 px or more').toEqual([]);
};

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('the Dictate button sits in the draft header and names the focused box; no per-box strips', async ({ page }) => {
      test.setTimeout(90_000);
      await page.addInitScript(`try { localStorage.setItem(${JSON.stringify(NOTICE_KEY)}, 'seen'); } catch {}`);
      await fakeDictationRelay(page);
      await openFactsStep(page, `Invented bar header ${viewport.name}`);

      const facts = page.getByRole('textbox', { name: FIELD_LABEL, exact: true });
      const header = page.locator('.draft-header');
      const phone = viewport.width < 1024;
      const button = dictateFor(page, phone);

      // One visible Dictate control: in the draft header on a laptop, at the foot of the screen on a phone.
      await expect(button).toBeVisible();
      await expect(page.getByRole('button', { name: DICTATE, exact: true })).toHaveCount(1);
      const buttonBox = (await button.boundingBox())!;
      if (phone) {
        await expect(headerDictate(page)).toBeHidden();
        expect(Math.abs(buttonBox.x + buttonBox.width / 2 - viewport.width / 2), 'the mic stands in the middle')
          .toBeLessThanOrEqual(2);
        expect(buttonBox.y + buttonBox.height, 'the mic ends inside the window').toBeLessThanOrEqual(viewport.height);
        const nav = (await page.locator('.app-layout__nav').boundingBox())!;
        if (viewport.width < 640) {
          expect(nav.y, 'a phone has its navigation at the foot').toBeGreaterThan(viewport.height / 2);
          // DM-1: the mic is the centre cell of the foot bar, a 56 px circle raised 12 px above the bar's top edge.
          expect(buttonBox.width, 'the mic is a 56 px circle').toBeCloseTo(56, 0);
          expect(nav.y - buttonBox.y, 'the mic is raised 12 px above the bar').toBeGreaterThanOrEqual(10);
          expect(nav.y - buttonBox.y, 'the mic is raised 12 px above the bar').toBeLessThanOrEqual(14);
          expect(buttonBox.y + buttonBox.height, 'the mic circle sits inside the bar')
            .toBeLessThanOrEqual(nav.y + nav.height + 1);
          expect(await page.locator('.app-layout__nav > *').count(), 'five equal cells in a draft').toBe(5);
        } else {
          expect(nav.y, 'a tablet has its navigation at the top').toBeLessThan(viewport.height / 2);
        }
      } else {
        const headerBox = (await header.boundingBox())!;
        expect(buttonBox.y, 'the button starts inside the draft header').toBeGreaterThanOrEqual(headerBox.y - 1);
        expect(buttonBox.y + buttonBox.height, 'the button ends inside the draft header')
          .toBeLessThanOrEqual(headerBox.y + headerBox.height + 1);
      }

      // Below 640 px the header leaves out its target line (the foot nudge and the review bar name the box).
      const headerLines = viewport.width >= 640;
      const seen = (locator: ReturnType<Page['locator']>) =>
        headerLines ? expect(locator).toBeVisible() : expect(locator).toBeHidden();
      // Before a box is focused the header asks the advocate to pick one.
      await seen(header.getByText('Click where you want the words to go.'));
      await facts.click();
      // The header names the focused box.
      await seen(header.getByText(`Dictate into ${FIELD_LABEL}`, { exact: true }));
      // The impugned order box is a dictation target too (Chrome on Android, 20 Dec 2026): the header follows it.
      const order = page.getByRole('textbox', { name: 'Impugned order', exact: true });
      if (await order.count() === 1 && await order.isVisible()) {
        await order.click();
        await seen(header.getByText('Dictate into Impugned order', { exact: true }));
        await facts.click();
        await seen(header.getByText(`Dictate into ${FIELD_LABEL}`, { exact: true }));
      }

      // No per-box Dictate strips: no wrapper, no per-box button, no per-box language select under the boxes.
      await expect(page.locator('.box-dictation')).toHaveCount(0);
      await expect(page.locator('button.dictate__button')).toHaveCount(0);
      await expect(page.getByRole('button', { name: `Dictate: ${FIELD_LABEL}`, exact: true })).toHaveCount(0);
      await expect(page.locator('.dictation-toolbar button.dictate__button')).toHaveCount(0);
      await expectFortyFour(page);
      await expectNoHorizontalScroll(page, viewport.width, `Dictate header on ${viewport.name}`);
    });

    test('dictating shows the review bar with Insert and Discard; Insert puts the text in the focused box', async ({ page }) => {
      test.setTimeout(120_000);
      await page.addInitScript(`try { localStorage.setItem(${JSON.stringify(NOTICE_KEY)}, 'seen'); } catch {}`);
      const world = await fakeDictationRelay(page);
      await openFactsStep(page, `Invented bar dictate ${viewport.name}`);

      const facts = page.getByRole('textbox', { name: FIELD_LABEL, exact: true });
      const header = page.locator('.draft-header');
      const bar = page.locator('.dictation-bar');
      const phone = viewport.width < 1024;

      // Focus the box so the header names it, then press the one Dictate control.
      await facts.fill('');
      await facts.click();
      // Below 640 px the header's target line is left out; it is still there for the mic's description.
      await expect(header.getByText(`Dictate into ${FIELD_LABEL}`, { exact: true })).toBeAttached();
      await dictateFor(page, phone).click();

      // Listening: Stop shows (in the header on a laptop, in the bar on a phone), the bar shows Listening and keeps
      // no empty box until words arrive.
      await expect(stopFor(page, phone)).toBeVisible({ timeout: 10_000 });
      await expect(bar).toBeVisible();
      await expect(bar.getByText('Listening…')).toBeVisible();
      await expect(bar.getByLabel('Dictated text to check')).toBeHidden();
      if (phone) await expect(footMic(page)).toBeHidden();
      // The timer counts a whole second, so the piece is long enough to be sent; a little more sound for the beep.
      await expect(bar.locator('.dictation-bar__timer')).toHaveText('0:01', { timeout: 10_000 });
      await page.waitForTimeout(400);
      expect(world.dictateCalls).toHaveLength(0);

      // Stop: the piece goes to the relay, and the text waits in the review bar, not yet in the box.
      await stopFor(page, phone).click();
      const checkBox = bar.getByLabel('Dictated text to check');
      await expect(checkBox).toHaveValue(DICTATED, { timeout: 15_000 });
      await expect(facts, 'the box is unchanged until Insert').toHaveValue('');

      // Both Insert (named for the focused box) and Discard are offered, and Insert is enabled.
      const insert = bar.getByRole('button', { name: INSERT, exact: true });
      const discard = bar.getByRole('button', { name: DISCARD, exact: true });
      await expect(insert).toBeVisible();
      await expect(insert).toBeEnabled();
      await expect(discard).toBeVisible();
      await expect(discard).toBeEnabled();
      expect(world.dictateCalls).toHaveLength(1);
      expect(world.dictateCalls[0]?.audioLength).toBeGreaterThan(100);
      expect(world.dictateCalls[0]?.language).toBe('en');
      expect(world.escaped, 'nothing left the browser').toEqual([]);

      // Layout: the bar stands at the foot of the screen, nothing scrolls sideways and every control is 44 px.
      const barBox = (await bar.boundingBox())!;
      expect(barBox.y + barBox.height, 'the review bar stands at the foot').toBeLessThanOrEqual(viewport.height + 1);
      await expectFortyFour(page);
      await expectNoHorizontalScroll(page, viewport.width, `Dictate review bar on ${viewport.name}`);

      // Insert puts the text in the focused box, closes the bar and leaves the focus in the box.
      await insert.click();
      await expect(facts).toHaveValue(DICTATED);
      await expect(bar).toHaveCount(0);
      await expect(facts).toBeFocused();
      await expect(dictateFor(page, phone)).toBeVisible();
      if (viewport.width < 640) {
        // DM-1: the mic comes back in the centre cell of the foot bar, raised above its top edge.
        const nav = (await page.locator('.app-layout__nav').boundingBox())!;
        const mic = (await footMic(page).boundingBox())!;
        expect(nav.y - mic.y, 'after Insert the mic is raised 12 px above the navigation').toBeGreaterThanOrEqual(10);
        expect(nav.y - mic.y, 'after Insert the mic is raised 12 px above the navigation').toBeLessThanOrEqual(14);
        expect(mic.y + mic.height, 'after Insert the mic circle sits inside the bar').toBeLessThanOrEqual(nav.y + nav.height + 1);
      }
      await expectNoHorizontalScroll(page, viewport.width, `Dictate after Insert on ${viewport.name}`);
    });
  });
}

// A phone browser that never lets the page's sound engine run (Firefox for Android blocking sound): resume() stays
// pending for good, and so does close(). Recording must still start, the clock must run, Stop must work and the words must arrive (19 Dec 2026, owner's
// phone showed "Listening… 0:00" frozen with the microphone on).
test.describe('phone browser whose sound engine never resumes', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('recording still starts, the clock runs and the words arrive', async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(`try { localStorage.setItem(${JSON.stringify(NOTICE_KEY)}, 'seen'); } catch {}
      (() => {
        const Real = window.AudioContext;
        if (Real === undefined) return;
        window.AudioContext = class extends Real {
          get state() { return 'suspended'; }
          resume() { return new Promise(() => {}); }
          close() { return new Promise(() => {}); }
        };
        const md = navigator.mediaDevices;
        const real = md.getUserMedia.bind(md);
        md.getUserMedia = (c) => new Promise((res, rej) => setTimeout(() => real(c).then(res, rej), 1500));
      })();`);
    const world = await fakeDictationRelay(page);
    await openFactsStep(page, 'Invented never resumes');

    const facts = page.getByRole('textbox', { name: FIELD_LABEL, exact: true });
    const bar = page.locator('.dictation-bar');
    await facts.click();
    await footMic(page).click();

    // While the permission is pending the bar says the microphone is starting, with no frozen timer.
    await expect(bar.locator('.dictation-bar__listening')).toHaveText('Starting the microphone…', { timeout: 5_000 });
    await expect(page.locator('.dictation-bar__sr')).toHaveText('Starting the microphone…');
    await expect(bar.locator('.dictation-bar__timer')).toHaveCount(0);
    await expect(stopFor(page, true)).toBeVisible({ timeout: 10_000 });
    await expect(bar.getByText('Listening…')).toBeVisible({ timeout: 10_000 });
    await expect(bar.locator('.dictation-bar__timer')).toHaveText('0:01', { timeout: 10_000 });
    await page.waitForTimeout(400);

    await stopFor(page, true).click();
    await expect(bar.getByLabel('Dictated text to check')).toHaveValue(DICTATED, { timeout: 15_000 });
    expect(world.dictateCalls).toHaveLength(1);
  });
});

// A touch phone (owner, 19 Dec 2026): the first-use notice is a card over a dimmed page with Continue and Not now
// inside the screen above the bottom bar, the Ctrl+Shift+Y badge is gone and the hint says Tap.
test.describe('touch phone 390x844: notice card and touch wording', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('the notice is a modal card with its buttons on screen; no shortcut badge; Tap wording', async ({ page }) => {
    test.setTimeout(90_000);
    const world = await fakeDictationRelay(page);
    await openFactsStep(page, 'Invented touch notice');

    const header = page.locator('.draft-header');
    await expect(header.getByText('Tap where you want the words to go.')).toBeAttached();
    await expect(page.locator('.dictation-toolbar__shortcut')).toHaveCount(0);

    // A tap on the mic before any box is chosen says what to do, and starts nothing.
    await footMic(page).tap();
    await expect(page.locator('.dictation-mic').getByRole('status')).toHaveText('Tap a box in the draft first, then tap the mic.');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.getByRole('textbox', { name: FIELD_LABEL, exact: true }).tap();
    await expect(page.locator('.dictation-mic').getByRole('status')).toHaveText('');
    await footMic(page).tap();

    const dialog = page.getByRole('dialog', { name: 'Before you start' });
    await expect(dialog).toBeVisible();
    await expect(page.locator('.dictation-notice__backdrop')).toBeVisible();
    const cont = dialog.getByRole('button', { name: 'Continue', exact: true });
    const notNow = dialog.getByRole('button', { name: 'Not now', exact: true });
    for (const button of [cont, notNow]) {
      const box = (await button.boundingBox())!;
      expect(box.y + box.height, 'the button ends inside the screen').toBeLessThanOrEqual(844);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    // The card stands above the bottom navigation: the point at the middle of Continue is Continue itself.
    const hit = await page.evaluate<boolean>(`(() => {
      const el = [...document.querySelectorAll('.dictation-notice__actions button')]
        .find((b) => b.textContent.trim() === 'Continue');
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return at !== null && (at === el || el.contains(at));
    })()`);
    expect(hit, 'nothing covers Continue').toBe(true);
    await expectNoHorizontalScroll(page, 390, 'notice card on a touch phone');
    expect(world.dictateCalls).toHaveLength(0);

    // Read more opens the full words inside the card, and Continue stays on screen.
    await dialog.getByRole('button', { name: 'Read more' }).tap();
    await expect(dialog.getByText(/Names you speak are not masked in the sound\./)).toBeVisible();
    const after = (await cont.boundingBox())!;
    expect(after.y + after.height).toBeLessThanOrEqual(844);

    await cont.tap();
    await expect(dialog).toHaveCount(0);
    await expect(stopFor(page, true)).toBeVisible({ timeout: 10_000 });
  });
});

// A touch phone that has seen the notice: a tap on the mic keeps the caret in the box, and after Stop the phone can
// dictate again from the bar before Insert (PH H2).
test.describe('touch phone 390x844: focus and dictating again', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('the box keeps focus across a mic tap, and Dictate in the bar adds more words', async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(`try { localStorage.setItem(${JSON.stringify(NOTICE_KEY)}, 'seen'); } catch {}`);
    const world = await fakeDictationRelay(page);
    await openFactsStep(page, 'Invented touch again');
    const facts = page.getByRole('textbox', { name: FIELD_LABEL, exact: true });
    const bar = page.locator('.dictation-bar');
    await facts.tap();
    await footMic(page).tap();
    await expect(stopFor(page, true)).toBeVisible({ timeout: 10_000 });
    await expect(facts, 'the tap on the mic keeps the caret in the box').toBeFocused();
    await expect(bar.locator('.dictation-bar__timer')).toHaveText('0:01', { timeout: 10_000 });
    await page.waitForTimeout(400);
    await stopFor(page, true).tap();
    await expect(bar.getByLabel('Dictated text to check')).toHaveValue(DICTATED, { timeout: 15_000 });

    const again = bar.getByRole('button', { name: 'Dictate more', exact: true });
    await expect(again).toBeVisible();
    await again.tap();
    await expect(stopFor(page, true)).toBeVisible({ timeout: 10_000 });
    await expect(bar.locator('.dictation-bar__timer')).toHaveText('0:01', { timeout: 10_000 });
    await page.waitForTimeout(400);
    await stopFor(page, true).tap();
    await expect(bar.getByLabel('Dictated text to check')).toHaveValue(new RegExp(`${DICTATED}.*${DICTATED}`), { timeout: 15_000 });
    expect(world.dictateCalls).toHaveLength(2);
  });
});

// A phone turned on its side (844x390): the navigation is at the top, the mic is small and at the side, and Stop
// stays inside the window (PH M4).
test.describe('landscape phone 844x390', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test('the mic stands small at the side, and Stop stays on screen', async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(`try { localStorage.setItem(${JSON.stringify(NOTICE_KEY)}, 'seen'); } catch {}`);
    await fakeDictationRelay(page);
    await openFactsStep(page, 'Invented landscape');
    const facts = page.getByRole('textbox', { name: FIELD_LABEL, exact: true });
    await facts.tap();
    const mic = footMic(page);
    await expect(mic).toBeVisible();
    const box = (await mic.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(49);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x + box.width, 'the mic stands at the right edge').toBeGreaterThan(844 - 80);
    expect(box.y + box.height, 'the mic ends inside the window').toBeLessThanOrEqual(390);
    await mic.tap();
    const stop = stopFor(page, true);
    await expect(stop).toBeVisible({ timeout: 10_000 });
    const stopBox = (await stop.boundingBox())!;
    expect(stopBox.y + stopBox.height, 'Stop ends inside the window').toBeLessThanOrEqual(390);
    await expectNoHorizontalScroll(page, 844, 'Dictate on a landscape phone');
  });
});

// A tablet on its side with no mouse (1180x820, touch only): the mic stands at the foot as on a phone, because the
// header's Dictate scrolls out of a thumb's reach (owner, 19 Dec 2026).
for (const size of [{ width: 1180, height: 820 }, { width: 1024, height: 768 }] as const) {
test.describe(`wide touch tablet ${size.width}x${size.height}`, () => {
  test.use({ viewport: size, hasTouch: true, isMobile: true });

  test('the mic stands at the foot, clear of the step footer, and Stop takes its place', async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(`try { localStorage.setItem(${JSON.stringify(NOTICE_KEY)}, 'seen'); } catch {}`);
    await fakeDictationRelay(page);
    await openFactsStep(page, 'Invented wide touch');
    const facts = page.getByRole('textbox', { name: FIELD_LABEL, exact: true });
    // A long facts box makes the step taller than the window, so its footer sticks to the window's foot.
    await facts.fill(Array.from({ length: 60 }, (_, i) => `Invented line ${i + 1}.`).join('\n'));
    await facts.tap();
    await expect(headerDictate(page)).toBeHidden();
    const mic = footMic(page);
    await expect(mic).toBeVisible();
    await page.waitForTimeout(400);
    await expect(mic).toBeInViewport();
    // The footer really is stuck at the window's foot, where its Back button would sit under a centred mic.
    expect(
      await page.evaluate<boolean>(`(() => {
        const foot = document.querySelector('.entry-steps__foot');
        return foot !== null && getComputedStyle(foot).position === 'sticky'
          && Math.abs(foot.getBoundingClientRect().bottom - innerHeight) <= 1;
      })()`),
      'the step footer sticks to the foot of the window',
    ).toBe(true);
    const box = (await mic.boundingBox())!;
    expect(box.y + box.height, 'the mic ends inside the window').toBeLessThanOrEqual(size.height);
    // The mic stands on top of the stuck step footer, not over it, so whichever buttons it holds stay free.
    const foot = (await page.locator('.entry-steps__foot').first().boundingBox())!;
    expect(box.y + box.height, 'the mic stands above the stuck step footer').toBeLessThanOrEqual(foot.y + 1);
    // Nothing the advocate presses in the step footer lies under the mic (Back stands at bottom left).
    for (const button of await page.locator('.entry-steps__foot button').all()) {
      if (!(await button.isVisible())) continue;
      const b = (await button.boundingBox())!;
      const overlap = b.x < box.x + box.width && box.x < b.x + b.width && b.y < box.y + box.height && box.y < b.y + b.height;
      expect(overlap, `the mic stays clear of ${(await button.textContent())?.trim()}`).toBe(false);
    }
    await mic.tap();
    const stop = stopFor(page, true);
    await expect(stop).toBeVisible({ timeout: 10_000 });
    const stopBox = (await stop.boundingBox())!;
    expect(stopBox.y + stopBox.height, 'Stop ends inside the window').toBeLessThanOrEqual(size.height);
    await expectNoHorizontalScroll(page, size.width, 'Dictate on a wide touch tablet');
  });
});
}

// Chrome on Android (owner, 20 Dec 2026): a tap in a box the advocate writes in, then a tap on the mic, must start
// dictation; a tap in a box Dictate cannot write in says so plainly instead of asking for a tap the advocate made.
test.describe('touch phone 412x915 (Chrome on Android): every writing box is a target', () => {
  test.use({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2.625 });

  for (const label of ['Bare facts', 'Impugned order']) {
    test(`a tap in ${label} then on the mic starts dictating`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.addInitScript(`try { localStorage.setItem(${JSON.stringify(NOTICE_KEY)}, 'seen'); } catch {}`);
      await fakeDictationRelay(page);
      await openFactsStep(page, `Invented touch ${label}`);
      const box = page.getByRole('textbox', { name: label, exact: true });
      await box.tap();
      await expect(box).toBeFocused();
      await footMic(page).tap();
      await expect(page.locator('.dictation-mic__nudge')).toHaveCount(0);
      await expect(stopFor(page, true)).toBeVisible({ timeout: 10_000 });
      await stopFor(page, true).tap();
    });
  }
});
