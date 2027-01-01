// The client question list, opened from the More menu of an open draft. Checked in the real app with only the outside
// world faked (fixtures/flow.ts): at 1280 x 800 with the mouse and with the keyboard only, at 375 x 812 and in Hindi at
// both sizes, for an empty draft and for a draft with 40 open questions. The list only reads the draft and makes one
// message to copy: the spec proves that the message has the ticked questions in order, that the draft reads the same
// afterwards and that nothing left the browser. The model's answer is given by the spec (a route for the extraction
// only), so the questions are invented. The switch is off in the normal build, so the spec skips itself unless
// VITE_CLIENT_QUESTIONS is 'on'. Screenshots are taken only when CLIENT_QUESTIONS_SHOT_DIR is set.
import { mkdir } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { clientQuestionsWords } from '../packages/core/src/i18n-areas/client_questions';
import { addParty, fakeWorld, openNewDraft, openSettings, openStep, openTab, signIn } from './fixtures/flow';

const SHOTS = process.env.CLIENT_QUESTIONS_SHOT_DIR;
const TITLE = 'Invented client questions draft';
const NAME_A = 'Invented Petitioner Vaidehi';
const NAME_B = 'Invented Respondent Bhoomi';
const FACTS = 'Invented Petitioner Vaidehi was dismissed by Invented Respondent Bhoomi on 3 March 2026.';
const OPENING = 'Dear client, please answer these questions about the dismissal:';
const LONG = 'the notice that was served on a Tuesday afternoon at the rented office in the eastern market, which named no date, no court and no witness, and on which the whole petition turns';

// Three questions the model asks about the facts (ticked at first), and the notice the app adds when the answer is cut
// off (not ticked, shown with a note for the advocate).
const ASKED = [
  'Did the respondent give any written notice before the dismissal?',
  'Was the petitioner paid for the last month of work?',
  'On which date did the labour office record the complaint?',
];
// Forty long questions, all ticked, for the overflow check.
const FORTY = Array.from({ length: 40 }, (_, i) => `Invented question ${i + 1}: ${LONG}?`);

const en = (key: string): string => translate('en', key);
const hi = (key: string): string => translate('hi', key);

// The page is checked in the browser by a script string: the e2e programme has no DOM types (tsconfig.json), as in the
// other specs. It returns a list of faults; an empty list is a pass. The audit looks at the panel only.
const auditScript = `(() => {
  const out = [];
  const vw = document.documentElement.clientWidth;
  const shown = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const labelOf = (el) => {
    if (el.id) {
      const l = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      if (l) return l;
    }
    return el.closest('label');
  };
  const nameOf = (el) => ((el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/ +/g, ' ')).slice(0, 48);
  const ownText = (el) => Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim() !== '');
  const root = document.querySelector('[data-testid="draft-tool"]') || document.body;

  // Tap targets: 44 px high.
  const targets = root.querySelectorAll('button, select, input[type=radio], input[type=checkbox], [role=button], [role=radio], [role=checkbox]');
  for (const el of targets) {
    let box = null;
    let label = null;
    if (el.tagName === 'INPUT') {
      const lab = labelOf(el);
      if (lab && shown(lab)) { box = lab.getBoundingClientRect(); label = lab; }
      else if (shown(el)) box = el.getBoundingClientRect();
    } else if (shown(el)) {
      box = el.getBoundingClientRect();
    }
    if (box !== null && box.height < 43.5) out.push('tap target ' + Math.round(box.height) + ' px: ' + nameOf(label ?? el));
  }

  // Off the screen, cut off, wider than its box, or touching the edge of the screen (the panel has no card of its own).
  for (const el of root.querySelectorAll('*')) {
    if (!shown(el)) continue;
    const isControl = ['BUTTON', 'SELECT', 'TEXTAREA', 'INPUT', 'LABEL'].includes(el.tagName);
    if (!isControl && !ownText(el)) continue;
    const r = el.getBoundingClientRect();
    if (ownText(el) && (r.right > vw + 0.5 || r.left < -0.5)) out.push('off the screen: ' + nameOf(el));
    if (r.left < 8 || r.right > vw - 8) out.push('touches the edge: ' + nameOf(el));
    const cs = getComputedStyle(el);
    const clipped = cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.overflowY === 'hidden' || cs.overflowY === 'clip';
    if (clipped && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) out.push('cut off: ' + nameOf(el));
    if (isControl && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) out.push('wider than its box: ' + nameOf(el));
  }

  // Lying over another: two text or control boxes that cross, neither inside the other.
  const cands = [];
  for (const el of root.querySelectorAll('button, select, textarea, input, label, [role=tab], [role=radio], [role=checkbox], p, h1, h2, h3, h4, li, span, legend, strong, dt, dd')) {
    if (el.tagName === 'INPUT' && (el.type === 'radio' || el.type === 'checkbox')) continue;
    if (!shown(el)) continue;
    if (!(el.matches('button, select, textarea, input, label, [role=tab]') || ownText(el))) continue;
    cands.push(el);
  }
  for (let i = 0; i < cands.length; i += 1) {
    const a = cands[i];
    const ra = a.getBoundingClientRect();
    for (let j = i + 1; j < cands.length; j += 1) {
      const b = cands[j];
      if (a.contains(b) || b.contains(a)) continue;
      const rb = b.getBoundingClientRect();
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (w > 2 && h > 2) out.push('over another: ' + nameOf(a) + ' / ' + nameOf(b));
    }
  }
  return out;
})()`;

// What the keyboard can see: the label of the focused control (the opening line is a text box with no label around it),
// whether it is in the panel, whether it is on screen with a visible focus mark.
const FOCUS_LABEL = `(() => {
  const el = document.activeElement;
  if (!el || el === document.body) return '';
  if (el.tagName === 'TEXTAREA') return 'Opening line';
  const host = el.closest('label') || el;
  return (host.textContent || '').trim().replace(/ +/g, ' ');
})()`;
const FOCUS_IN_PANEL = `(() => {
  const el = document.activeElement;
  return !!el && el.closest('[data-testid="draft-tool"]') !== null;
})()`;
const FOCUS_ON_SCREEN = `(() => {
  const el = document.activeElement;
  if (!el || el === document.body) return false;
  const r = el.getBoundingClientRect();
  return r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth;
})()`;
const FOCUS_MARKED = `(() => {
  const el = document.activeElement;
  if (!el || el === document.body) return false;
  const cs = getComputedStyle(el);
  return (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none';
})()`;

const audit = (page: Page): Promise<string[]> => page.evaluate<string[]>(auditScript);

const panelOf = (page: Page): Locator => page.getByTestId('draft-tool');

/** The panel's page width and the audit. A named view gets a whole-page screenshot when the shot directory is set. */
const check = async (page: Page, width: number, view: string, shot?: string): Promise<void> => {
  if (shot !== undefined && SHOTS !== undefined) {
    await mkdir(SHOTS, { recursive: true });
    await page.screenshot({ path: `${SHOTS}/${shot}.png`, fullPage: true });
  }
  const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
  expect.soft(scrollWidth, `${view} at ${width}px`).toBeLessThanOrEqual(width);
  expect.soft(await audit(page), `${view} at ${width}px`).toEqual([]);
};

/** The draft's own words: the main view's text, read with the panel closed and without the autosave line. */
const draftText = async (page: Page): Promise<string> => {
  await expect(page.getByText('Saving', { exact: true })).toHaveCount(0);
  const text = await page.locator('main').innerText();
  return text.split('\n').filter((line) => !/^Sav(ing|ed)\b/.test(line)).join('\n');
};

const openMore = async (page: Page): Promise<void> => {
  const more = page.getByRole('button', { name: 'More', exact: true });
  await expect(more).toBeVisible();
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
};

const openMoreHi = async (page: Page): Promise<void> => {
  const more = page.getByRole('button', { name: hi('polish_shell.more'), exact: true });
  await expect(more).toBeVisible({ timeout: 10_000 });
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
};

const openQuestions = async (page: Page): Promise<void> => {
  await openMore(page);
  await page.getByRole('button', { name: en('client_questions.open'), exact: true }).click();
  await expect(page.getByRole('heading', { name: en('client_questions.open'), exact: true })).toBeVisible();
};

/**
 * The model's answer to the extraction only: the bare facts come back as one fact, with the given questions, and
 * cut off when asked. Every other task goes on to the fake world. A route set here runs before the world's own.
 */
const answerWith = async (page: Page, questions: readonly string[], truncated: boolean): Promise<void> => {
  await page.route('**/v1/model', async (route) => {
    const req = route.request();
    const origin = (await req.headerValue('origin')) ?? new URL(page.url()).origin;
    const parsed = JSON.parse(req.postData() ?? '{}') as { task?: string; requestId?: string; maskedText?: string };
    if (parsed.task !== 'extract') return route.fallback();
    const line = String(parsed.maskedText).trim();
    const output = { facts: [{ text: line, quote: line }], chronology: [], questions: questions.map((text) => ({ text })) };
    const body = { task: parsed.task, requestId: parsed.requestId, truncated, output,
      usage: { model: 'm-test', promptVersion: 'v-test', inputTokens: 10, outputTokens: 10, costMicroUsd: 1 },
      drafts: { used: 3, limit: 10, remaining: 7 } };
    return route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': origin, Vary: 'Origin',
      'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });
  });
};

/** Signs in, makes a draft with two parties and the bare facts, and waits until the model's questions are in it. */
const setUp = async (page: Page, width: number, height: number, questions: readonly string[] = ASKED, truncated = true) => {
  await page.setViewportSize({ width, height });
  const world = await fakeWorld(page);
  await answerWith(page, questions, truncated);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, TITLE);
  await addParty(page, NAME_A, 'Petitioner');
  await addParty(page, NAME_B, 'Respondent');
  await openTab(page, 'Entry');
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(FACTS);
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(sheet).toBeHidden();
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  await expect(page.getByRole('list', { name: 'Facts' }).getByRole('button', { name: 'Confirm' }).first()).toBeVisible();
  return world;
};

/** Switches the app to Hindi, then opens the draft again from Drafts. */
const switchToHindi = async (page: Page): Promise<void> => {
  await openSettings(page);
  await page.getByRole('radiogroup').first().getByRole('radio', { name: hi('settings.lang.hi') }).check();
  await expect(page.locator('html'), 'the page says it is in Hindi').toHaveAttribute('lang', 'hi');
  const menu = page.getByRole('button', { name: hi('frame.layout.menu') });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: hi('workspace.nav.main') })
    .getByRole('button', { name: hi('nav.drafts'), exact: true }).click();
  await page.getByRole('button', { name: TITLE }).click();
};

/** The English words of the panel's own catalogue (placeholders cut out), which a Hindi panel must not show. */
const englishPieces = (): string[] => {
  const pieces: string[] = [];
  for (const entry of Object.values(clientQuestionsWords)) {
    for (const part of entry.en.split(/\{\w+\}/)) {
      const words = part.replace(/[:.,]/g, ' ').trim();
      if (words.length >= 4) pieces.push(words);
    }
  }
  return pieces;
};

const englishLeft = (page: Page): Promise<string[]> => page.evaluate<string[]>(`(() => {
  const root = document.querySelector('[data-testid="draft-tool"]');
  const text = root ? root.innerText : '';
  return ${JSON.stringify(englishPieces())}.filter((piece) => text.includes(piece));
})()`);

test.describe('the client questions', () => {
  test.skip(process.env.VITE_CLIENT_QUESTIONS !== 'on', 'the client questions are switched off unless VITE_CLIENT_QUESTIONS is on');
  test.use({ deviceScaleFactor: 2 });

  test('mouse, English, 1280 x 800: the message has the ticked questions and the draft is unchanged', async ({ page }) => {
    test.setTimeout(240_000);
    const world = await setUp(page, 1280, 800);
    const before = await draftText(page);
    const sentBefore = world.sent.length;
    await openQuestions(page);
    const panel = panelOf(page);
    const message = panel.getByRole('region', { name: en('client_questions.preview'), exact: true });
    // The three asked questions are ticked; the notice the app added is not, and has its note.
    await expect(panel.getByRole('checkbox', { checked: true })).toHaveCount(3);
    await expect(panel.getByRole('checkbox', { checked: false })).toHaveCount(1);
    await expect(panel).toContainText(en('client_questions.for_you'));
    await check(page, 1280, 'the panel opens', 'client-questions-en-1280');

    // Untick the second question: it leaves the message and the others are numbered again; tick it back.
    const second = panel.getByRole('checkbox', { name: ASKED[1], exact: true });
    await second.click();
    await expect(second).not.toBeChecked();
    await expect(message).not.toContainText(ASKED[1] as string);
    await expect(message).toContainText(`2. ${ASKED[2]}`);
    await second.click();
    await expect(second).toBeChecked();

    // The first line is the advocate's own words.
    await panel.getByLabel(en('client_questions.opening'), { exact: true }).fill(OPENING);
    await expect(message).toContainText(OPENING);

    // Copy: the clipboard holds the message exactly, and the panel says so.
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await panel.getByRole('button', { name: en('client_questions.copy'), exact: true }).click();
    await expect(panel.getByRole('status')).toHaveText(en('client_questions.copied'));
    const clip = await page.evaluate<string>('navigator.clipboard.readText()');
    expect(clip).toBe(`${OPENING}\n\n1. ${ASKED[0]}\n2. ${ASKED[1]}\n3. ${ASKED[2]}`);

    // Close: the panel goes, and the draft reads the same as before. Nothing was sent.
    await panel.getByRole('button', { name: en('client_questions.close'), exact: true }).click();
    await expect(page.getByRole('heading', { name: en('client_questions.open'), exact: true })).toBeHidden();
    expect(await draftText(page), 'the draft is unchanged').toBe(before);
    expect(world.sent.length, 'nothing left the browser').toBe(sentBefore);
  });

  test('keyboard only, English, 1280 x 800: focus goes in, is seen, is never trapped and comes back', async ({ page }) => {
    test.setTimeout(240_000);
    const world = await setUp(page, 1280, 800);
    const before = await draftText(page);
    const sentBefore = world.sent.length;

    // Open More and the questions from the keyboard.
    const more = page.getByRole('button', { name: 'More', exact: true });
    await more.focus();
    await page.keyboard.press('Enter');
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    for (let i = 0; i < 40; i += 1) {
      if ((await page.evaluate<string>(FOCUS_LABEL)) === en('client_questions.open')) break;
      await page.keyboard.press('Tab');
    }
    expect(await page.evaluate<string>(FOCUS_LABEL)).toBe(en('client_questions.open'));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: en('client_questions.open'), exact: true })).toBeVisible();

    // Focus goes into the panel when it opens.
    expect(await page.evaluate<boolean>(FOCUS_IN_PANEL), 'focus goes into the panel when it opens').toBe(true);

    // Tab through the panel to Close. Every stop is in the panel, on screen and marked.
    const stops: string[] = [];
    for (let i = 0; i < 20; i += 1) {
      await page.keyboard.press('Tab');
      if (!(await page.evaluate<boolean>(FOCUS_IN_PANEL))) break;
      const label = await page.evaluate<string>(FOCUS_LABEL);
      stops.push(label);
      expect.soft(await page.evaluate<boolean>(FOCUS_ON_SCREEN), `focus on "${label}" is on screen`).toBe(true);
      expect.soft(await page.evaluate<boolean>(FOCUS_MARKED), `focus on "${label}" is marked`).toBe(true);
      if (label === en('client_questions.close')) break;
      // Space unticks the first question and ticks it again.
      if (label === ASKED[0]) {
        const was = await page.evaluate<boolean>('document.activeElement.checked');
        await page.keyboard.press('Space');
        expect(await page.evaluate<boolean>('document.activeElement.checked')).toBe(!was);
        await page.keyboard.press('Space');
        expect(await page.evaluate<boolean>('document.activeElement.checked')).toBe(was);
      }
    }
    expect(stops, 'the stops in the panel').toContain(ASKED[0]);
    expect(stops).toContain('Opening line');
    expect(stops).toContain(en('client_questions.copy'));
    expect(stops[stops.length - 1]).toBe(en('client_questions.close'));

    // Never trapped: one more Tab leaves the panel, and Shift+Tab brings the focus back to Close.
    await page.keyboard.press('Tab');
    expect(await page.evaluate<boolean>(FOCUS_IN_PANEL), 'one more Tab leaves the panel').toBe(false);
    await page.keyboard.press('Shift+Tab');
    expect(await page.evaluate<string>(FOCUS_LABEL)).toBe(en('client_questions.close'));

    // Shift+Tab back to Copy, then Enter on it.
    await page.keyboard.press('Shift+Tab');
    expect(await page.evaluate<string>(FOCUS_LABEL)).toBe(en('client_questions.copy'));
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.keyboard.press('Enter');
    await expect(panelOf(page).getByRole('status')).toHaveText(en('client_questions.copied'));

    // Tab on to Close and press Enter: the panel goes.
    await page.keyboard.press('Tab');
    expect(await page.evaluate<string>(FOCUS_LABEL)).toBe(en('client_questions.close'));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: en('client_questions.open'), exact: true })).toBeHidden();

    // Coming back: the focus should land on the More button that opened the list, not be lost.
    expect(await page.evaluate<string>(FOCUS_LABEL), 'focus comes back to More after closing').toBe('More');
    expect(await draftText(page), 'the draft is unchanged').toBe(before);
    expect(world.sent.length, 'nothing left the browser').toBe(sentBefore);
  });

  test('English, 375 x 812: the audit finds nothing', async ({ page }) => {
    test.setTimeout(240_000);
    await setUp(page, 375, 812);
    await openQuestions(page);
    await expect(panelOf(page)).toContainText(ASKED[0] as string);
    await check(page, 375, 'the panel in English', 'client-questions-en-375');
  });

  test('Hindi, 375 x 812: the audit finds nothing and no English words are left', async ({ page }) => {
    test.setTimeout(240_000);
    await setUp(page, 375, 812);
    await switchToHindi(page);
    await openMoreHi(page);
    await page.getByRole('button', { name: hi('client_questions.open'), exact: true }).click();
    await expect(page.getByRole('heading', { name: hi('client_questions.open'), exact: true })).toBeVisible();
    await check(page, 375, 'the panel in Hindi');
    expect(await englishLeft(page), 'English words left on the panel').toEqual([]);
  });

  test('Hindi, 1280 x 800: the audit finds nothing and no English words are left', async ({ page }) => {
    test.setTimeout(240_000);
    await setUp(page, 1280, 800);
    await switchToHindi(page);
    await openMoreHi(page);
    await page.getByRole('button', { name: hi('client_questions.open'), exact: true }).click();
    await expect(page.getByRole('heading', { name: hi('client_questions.open'), exact: true })).toBeVisible();
    await check(page, 1280, 'the panel in Hindi', 'client-questions-hi-1280');
    expect(await englishLeft(page), 'English words left on the panel').toEqual([]);
  });

  test('an empty draft: the panel says there is no open question and nothing overflows', async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 375, height: 812 });
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    await openNewDraft(page, TITLE);
    await openQuestions(page);
    const panel = panelOf(page);
    await expect(panel.getByRole('checkbox')).toHaveCount(0);
    await expect(panel).toContainText(en('client_questions.none'));
    await expect(panel.getByRole('button', { name: en('client_questions.copy'), exact: true })).toHaveCount(0);
    await check(page, 375, 'the empty draft');
  });

  test('a draft with 40 long open questions: all stand ticked, the message holds them, and nothing overflows', async ({ page }) => {
    test.setTimeout(420_000);
    await setUp(page, 375, 812, FORTY, false);
    await openQuestions(page);
    const panel = panelOf(page);
    await expect(panel.getByRole('checkbox')).toHaveCount(40);
    await expect(panel.getByRole('checkbox', { checked: true })).toHaveCount(40);
    await expect(panel.getByRole('region', { name: en('client_questions.preview'), exact: true })).toContainText(`40. ${FORTY[39]}`);
    await expect(panel.getByRole('button', { name: en('client_questions.copy'), exact: true })).toBeEnabled();
    await check(page, 375, 'forty long questions');
  });
});
