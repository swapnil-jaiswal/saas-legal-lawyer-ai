// The client question list at a desktop width (1280 x 800) and at a phone width (375 x 812), with its switch on. The list
// is opened from the More menu of an open draft, as clientQuestions.spec.ts does; that spec already checks the mouse and
// the keyboard path at 1280 and the Hindi and forty-question screens at 375, so this one checks the same screen at both
// widths for these rules: it opens from More, the page never scrolls sideways, every button, field and tick box is in
// view and not covered by another element, nothing is cut off, Copy works by a click and by the keyboard, Close gives
// the focus back to More, and the list holds the same information at both widths. Three states are covered at both
// widths: an empty draft, a draft with long invented names, and the list in Hindi. The model's answer is given by the
// spec (a route for the extraction only), so the questions are invented. Only the outside world is faked
// (fixtures/flow.ts). The spec skips itself unless VITE_CLIENT_QUESTIONS is 'on'.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { clientQuestionsWords } from '../packages/core/src/i18n-areas/client_questions';
import { addParty, fakeWorld, openNewDraft, openSettings, openStep, openTab, signIn } from './fixtures/flow';

const SIZES = [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
] as const;

const TITLE = 'Invented width client questions draft';
const NAME_A = 'Invented Petitioner Vaidehi';
const NAME_B = 'Invented Respondent Bhoomi';
const LONG_A = 'Invented Petitioner Vaidehi Sundaram-Ravikumar of the Eastern Market Cooperative Housing Society Limited';
const LONG_B = 'Invented Respondent Bhoomi Chandrasekhar-Ademola of the Tollygunge Workers Welfare Federation Private Limited';

// Three questions the model asks about the facts (ticked at first), and the notice the app adds when the answer is cut
// off (not ticked, shown with a note for the advocate).
const ASKED = [
  'Did the respondent give any written notice before the dismissal?',
  'Was the petitioner paid for the last month of work?',
  'On which date did the labour office record the complaint?',
];

const en = (key: string): string => translate('en', key);
const hi = (key: string): string => translate('hi', key);

// The panel is checked in the browser by a script string: the e2e programme has no DOM types (tsconfig.json). The audit
// returns a list of faults; an empty list is a pass. Tap targets, text off the screen or cut off, text boxes drawn over
// each other, and controls wider than their box.
const AUDIT_SCRIPT = `(() => {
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

// Every button, field and tick box of the panel is brought into the middle of the screen, and the element that is on
// top at its centre must be the control itself (or its label). A control that another element covers is a fault.
const REACH_SCRIPT = `(() => {
  const out = [];
  const root = document.querySelector('[data-testid="draft-tool"]');
  if (root === null) return ['no panel on the screen'];
  const shown = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const nameOf = (el) => ((el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/ +/g, ' ')).slice(0, 48);
  const controls = Array.from(root.querySelectorAll('button, select, textarea, input, [role=button]'));
  let count = 0;
  for (const el of controls) {
    const target = el.closest('label') || el;
    if (!shown(target)) continue;
    count += 1;
    target.scrollIntoView({ block: 'center', inline: 'nearest' });
    const box = target.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) {
      out.push('not in view: ' + nameOf(el));
      continue;
    }
    const hit = document.elementFromPoint(x, y);
    if (hit === null || !(target.contains(hit) || hit.contains(target) || el.contains(hit))) {
      out.push('covered: ' + nameOf(el) + ' by ' + (hit === null ? 'nothing' : hit.tagName.toLowerCase()));
    }
  }
  if (count === 0) out.push('no control measured');
  return out;
})()`;

const audit = (page: Page): Promise<string[]> => page.evaluate<string[]>(AUDIT_SCRIPT);
const reach = (page: Page): Promise<string[]> => page.evaluate<string[]>(REACH_SCRIPT);

const panelOf = (page: Page): Locator => page.getByTestId('draft-tool');

/** The rules for one view: no sideways scroll, nothing cut off or covered, every control reached and not covered. */
const checkPanel = async (page: Page, width: number, view: string): Promise<void> => {
  const innerWidth = await page.evaluate<number>('window.innerWidth');
  const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
  expect.soft(scrollWidth, `${view} at ${width}px: no sideways scroll`).toBeLessThanOrEqual(innerWidth);
  expect.soft(await audit(page), `${view} at ${width}px: nothing cut off, covered or too small`).toEqual([]);
  expect.soft(await reach(page), `${view} at ${width}px: every control is in view and not covered`).toEqual([]);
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
  await more.scrollIntoViewIfNeeded();
  await expect(more, 'More can be scrolled to and is in view').toBeInViewport();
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
const setUp = async (page: Page, width: number, height: number, questions: readonly string[] = ASKED, names: [string, string] = [NAME_A, NAME_B]) => {
  await page.setViewportSize({ width, height });
  const world = await fakeWorld(page);
  await answerWith(page, questions, true);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, TITLE);
  await addParty(page, names[0], 'Petitioner');
  await addParty(page, names[1], 'Respondent');
  await openTab(page, 'Entry');
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(`${names[0]} was dismissed by ${names[1]} on 3 March 2026.`);
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Confirm and send' }).click();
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

/** What the list says, read the same way at each width: the questions, the opening line and the message. */
const listFacts = (page: Page): Promise<{ questions: string[]; ticked: number; message: string }> => page.evaluate<{ questions: string[]; ticked: number; message: string }>(`(() => {
  const root = document.querySelector('[data-testid="draft-tool"]');
  const boxes = Array.from(root ? root.querySelectorAll('input[type=checkbox]') : []);
  const questions = boxes.map((el) => ((el.closest('label') || el).textContent || '').trim().replace(/\\s+/g, ' '));
  const region = root ? root.querySelector('[role="region"]') : null;
  const message = region === null ? '' : (region.textContent || '').trim().replace(/\\s+/g, ' ');
  return { questions, ticked: boxes.filter((el) => el.checked).length, message };
})()`);

/** Closes the list from its own Close button, by the keyboard, and checks that the focus is back on More. */
const closeByKeyboard = async (page: Page, more: Locator): Promise<void> => {
  const close = panelOf(page).getByRole('button', { name: en('client_questions.close'), exact: true });
  await close.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: en('client_questions.open'), exact: true })).toBeHidden();
  await expect(more, 'the focus goes back to More after Close').toBeFocused();
};

test.describe('the client questions at 375 px and 1280 px', () => {
  test.skip(process.env.VITE_CLIENT_QUESTIONS !== 'on', 'the client questions are switched off unless VITE_CLIENT_QUESTIONS is on');

  for (const size of SIZES) {
    test(`${size.width} px: the list opens from More and every control is in view and uncovered`, async ({ page }) => {
      test.setTimeout(240_000);
      await setUp(page, size.width, size.height);
      await openQuestions(page);
      const panel = panelOf(page);
      // The three asked questions are ticked; the notice the app added is not, and has its note.
      await expect(panel.getByRole('checkbox', { checked: true })).toHaveCount(3);
      await expect(panel.getByRole('checkbox', { checked: false })).toHaveCount(1);
      await expect(panel).toContainText(en('client_questions.for_you'));
      await checkPanel(page, size.width, 'the list');
    });

    test(`${size.width} px: Copy works by a click and by the keyboard, and Close gives the focus back`, async ({ page }) => {
      test.setTimeout(240_000);
      const world = await setUp(page, size.width, size.height);
      const before = await draftText(page);
      const sentBefore = world.sent.length;
      await openQuestions(page);
      const more = page.getByRole('button', { name: 'More', exact: true });
      const panel = panelOf(page);
      const copy = panel.getByRole('button', { name: en('client_questions.copy'), exact: true });
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);

      // A click copies the message: the ticked questions, numbered in order.
      await copy.scrollIntoViewIfNeeded();
      await expect(copy).toBeInViewport();
      await copy.click();
      await expect(panel.getByRole('status')).toHaveText(en('client_questions.copied'));
      const clip = await page.evaluate<string>('navigator.clipboard.readText()');
      expect(clip).toContain(`1. ${ASKED[0]}`);
      expect(clip).toContain(`3. ${ASKED[2]}`);

      // The same button, reached from the keyboard and pressed with Enter, copies again.
      await page.evaluate('navigator.clipboard.writeText("")');
      await copy.focus();
      await page.keyboard.press('Enter');
      await expect.poll(() => page.evaluate<string>('navigator.clipboard.readText()')).toBe(clip);

      await closeByKeyboard(page, more);
      expect(await draftText(page), 'the draft is unchanged').toBe(before);
      expect(world.sent.length, 'nothing left the browser').toBe(sentBefore);
    });

    test(`${size.width} px: an empty draft says there is no open question, and its controls are in view`, async ({ page }) => {
      test.setTimeout(240_000);
      await page.setViewportSize({ width: size.width, height: size.height });
      await fakeWorld(page);
      await page.goto('/');
      await signIn(page);
      await openNewDraft(page, TITLE);
      await openQuestions(page);
      const panel = panelOf(page);
      await expect(panel.getByRole('checkbox')).toHaveCount(0);
      await expect(panel).toContainText(en('client_questions.none'));
      await expect(panel.getByRole('button', { name: en('client_questions.copy'), exact: true })).toHaveCount(0);
      await checkPanel(page, size.width, 'the empty draft');
      await closeByKeyboard(page, page.getByRole('button', { name: 'More', exact: true }));
    });

    test(`${size.width} px: long invented names fit the list and the message keeps them whole`, async ({ page }) => {
      test.setTimeout(240_000);
      const longQuestions = [
        `Did ${LONG_B} give any written notice to ${LONG_A} before the dismissal?`,
        `Was ${LONG_A} paid for the last month of work done for ${LONG_B}?`,
      ];
      await setUp(page, size.width, size.height, longQuestions, [LONG_A, LONG_B]);
      await openQuestions(page);
      const panel = panelOf(page);
      await expect(panel.getByRole('checkbox', { checked: true })).toHaveCount(2);
      await expect(panel.getByRole('region', { name: en('client_questions.preview'), exact: true })).toContainText(`1. ${longQuestions[0]}`);
      const fits = await page.evaluate<boolean>(`(() => {
        const message = document.querySelector('[data-testid="draft-tool"] [role="region"]');
        return message !== null && message.scrollWidth <= message.clientWidth + 1;
      })()`);
      expect(fits, 'the message does not run wider than its own box').toBe(true);
      await checkPanel(page, size.width, 'the list with long names');
      await closeByKeyboard(page, page.getByRole('button', { name: 'More', exact: true }));
    });

    test(`${size.width} px: the list in Hindi has no English left and its controls are in view`, async ({ page }) => {
      test.setTimeout(240_000);
      await setUp(page, size.width, size.height);
      await switchToHindi(page);
      await openMoreHi(page);
      await page.getByRole('button', { name: hi('client_questions.open'), exact: true }).click();
      await expect(page.getByRole('heading', { name: hi('client_questions.open'), exact: true })).toBeVisible();
      await checkPanel(page, size.width, 'the list in Hindi');
      const left = await page.evaluate<string[]>(`(() => {
        const root = document.querySelector('[data-testid="draft-tool"]');
        const text = root ? root.innerText : '';
        return ${JSON.stringify(englishPieces())}.filter((piece) => text.includes(piece));
      })()`);
      expect(left, 'English words left on the panel').toEqual([]);

      const close = panelOf(page).getByRole('button', { name: hi('client_questions.close'), exact: true });
      await close.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { name: hi('client_questions.open'), exact: true })).toBeHidden();
      await expect(page.getByRole('button', { name: hi('polish_shell.more'), exact: true }), 'the focus goes back to More').toBeFocused();
    });
  }

  test('the same information is in the list at 375 px and at 1280 px', async ({ page }) => {
    test.setTimeout(240_000);
    await setUp(page, SIZES[0].width, SIZES[0].height);
    await openQuestions(page);
    const small = await listFacts(page);
    expect(small.questions, 'the questions are listed').toHaveLength(ASKED.length + 1);
    await panelOf(page).getByRole('button', { name: en('client_questions.close'), exact: true }).click();
    await expect(page.getByRole('heading', { name: en('client_questions.open'), exact: true })).toBeHidden();

    await page.setViewportSize({ width: SIZES[1].width, height: SIZES[1].height });
    await openQuestions(page);
    const wide = await listFacts(page);
    expect(wide, 'the list holds the same words at both widths').toEqual(small);
  });
});
