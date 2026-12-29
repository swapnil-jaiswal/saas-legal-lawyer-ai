// The case register beside an open draft at a laptop width (1280 x 800): the whole flow with the mouse, the same main path
// with the keyboard only, the empty draft and a draft with 40 long facts, and the Hindi register. Only the outside world
// is faked (fixtures/flow.ts); the app, its store and its screens are the real ones. Every name is invented.
// The audit is the one of caseRegisterPhone.spec.ts: no sideways scroll, no text or control cut off or off the screen,
// no control lying over another, and every button, select and radio or checkbox row at least 44 px high.
// The switch is off in the normal build, so the spec skips itself unless VITE_CASE_REGISTER is 'on'. Screenshots are
// written only when CASE_DESK_SHOTS names a folder (they are not committed).
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { fakeWorld, openNewDraft, openSettings, openStep, openTab, reopenDraft, showDrafts, signIn } from './fixtures/flow';

const WIDTH = 1280;
const HEIGHT = 800;
const SHOTS = process.env.CASE_DESK_SHOTS;
const CASE = 'Invented desk case';
const TITLE = 'Invented desk draft';
const SECOND = 'Invented desk second paper';
const THIRD = 'Invented desk new paper';
const EMPTY = 'Invented desk empty draft';
const LONG = 'Invented desk long draft';
const SOURCE = 'Invented source document';
const FACT_ONE = 'Invented fact one: the notice was served on a Tuesday at the rented office in the eastern market, and it named no date.';
const FACT_TWO = 'Invented fact two: the goods were returned in March under a letter that nobody on this side has seen.';
const DATE = '2026-03-03';
const EVENT = 'Invented notice served at the rented office.';
const BY_HAND = 'Invented entry typed by hand: the witness signed the receipt on the Friday after the notice was served.';
const NEW_WORDS = 'Invented corrected words: the notice was served on a Wednesday, and the signed receipt is the proof of it.';
const LONG_FACT = (n: number): string => `Invented long fact ${n}: ${'the invented clerk wrote the words again and again so that the row holds a great deal of text, '.repeat(3)}end.`;

const hi = (key: string): string => translate('hi', key);

// The page is checked in the browser by a script string: the e2e programme has no DOM types (tsconfig.json), as in the
// other specs. It returns a list of faults; an empty list is a pass.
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
  const root = document.querySelector('main') || document.body;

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

  // Off the screen, cut off, wider than its box, or touching the edge of the card it is in.
  const edge = root.getBoundingClientRect();
  for (const el of root.querySelectorAll('*')) {
    if (!shown(el)) continue;
    const isControl = ['BUTTON', 'SELECT', 'TEXTAREA', 'INPUT', 'LABEL'].includes(el.tagName);
    if (!isControl && !ownText(el)) continue;
    const r = el.getBoundingClientRect();
    if (ownText(el) && (r.right > vw + 0.5 || r.left < -0.5)) out.push('off the screen: ' + nameOf(el));
    if (root !== document.body && (r.left < edge.left + 8 || r.right > edge.right - 8)) out.push('touches the edge: ' + nameOf(el));
    const cs = getComputedStyle(el);
    const clipped = cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.overflowY === 'hidden' || cs.overflowY === 'clip';
    if (clipped && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) out.push('cut off: ' + nameOf(el));
    if (isControl && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) out.push('wider than its box: ' + nameOf(el));
  }

  // Lying over another: two text or control boxes that cross, neither inside the other.
  const cands = [];
  for (const el of root.querySelectorAll('button, select, textarea, input, label, [role=tab], [role=radio], [role=checkbox], p, h1, h2, h3, h4, li, span, legend, strong')) {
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

// The audit looks at the case register's own section (the card that carries its heading), so the draft's Brief beside
// it is not counted. The section is named in the language on screen.
// At 1280 with a mouse the 44 px tap rule is not checked (it is the phone rule); the rows are checked for fit and overlap.
const desktopAudit = auditScript.replace('box.height < 43.5', 'box.height < 0');
// The root is the section that carries the heading, or a selector that starts with "[" (the new paper's dialog).
const audit = (page: Page, root: string): Promise<string[]> => page.evaluate<string[]>(
  desktopAudit.replace("document.querySelector('main') || document.body", `document.querySelector(${JSON.stringify(root.startsWith('[') ? root : `section[aria-label="${root}"]`)}) || document.body`),
);

/** Screenshot (when CASE_DESK_SHOTS is set), no sideways scroll and no fault from the audit. */
const check = async (page: Page, view: string, heading = 'Case register', shot?: string): Promise<void> => {
  if (SHOTS !== undefined && shot !== undefined) {
    await mkdir(SHOTS, { recursive: true });
    await page.screenshot({ path: join(SHOTS, shot) });
  }
  const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
  expect.soft(scrollWidth, `${view} at ${WIDTH}px`).toBeLessThanOrEqual(WIDTH);
  expect.soft(await audit(page, heading), `${view} at ${WIDTH}px`).toEqual([]);
};

const openMore = async (page: Page): Promise<void> => {
  const more = page.getByRole('button', { name: 'More', exact: true });
  await expect(more).toBeVisible();
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
};

/** Adds two confirmed facts and one confirmed date to the open draft, from the Facts and dates editor. */
const confirmFactsAndDate = async (page: Page, facts: readonly string[]): Promise<void> => {
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  const list = page.getByRole('list', { name: 'Facts' });
  for (const text of facts) {
    await page.getByRole('button', { name: 'Add fact', exact: true }).click();
    await list.locator('textarea').last().fill(text);
    await list.getByRole('button', { name: /^Confirm( this fact)?$/ }).first().click();
  }
  await expect(list.getByText('Confirmed').first()).toBeVisible();
};

const confirmDate = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: 'Add date', exact: true }).click();
  const dates = page.locator('#chronology-list');
  await dates.locator('input[type=date]').last().fill(DATE);
  await dates.locator('textarea').last().fill(EVENT);
  await dates.getByRole('button', { name: /^Confirm( this date)?$/ }).first().click();
  await expect(dates.getByText('Confirmed').first()).toBeVisible();
};

/** Leaves the open draft for the Drafts list, so that another draft can be made. */
const newDraftFromList = async (page: Page, title: string): Promise<void> => {
  await showDrafts(page);
  // The Drafts list opens the new-draft form at some widths and a "+ New draft" button at others.
  const plus = page.getByRole('button', { name: '+ New draft', exact: true });
  if (await plus.isVisible()) await plus.click();
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
};

/** Opens "Add to a case" from the More menu of the open draft. */
const openAddToCase = async (page: Page): Promise<void> => {
  const direct = page.getByRole('button', { name: 'Add to a case', exact: true });
  if (!(await direct.isVisible())) await openMore(page);
  await direct.click();
};

/** Makes the case from the open draft and ticks the two facts and the date for the register. */
const makeCaseAndGive = async (page: Page, shot?: string): Promise<void> => {
  await openAddToCase(page);
  await page.getByLabel('Name of the case', { exact: true }).fill(CASE);
  await page.getByRole('button', { name: 'Start a new case', exact: true }).click();
  for (const text of [FACT_ONE, FACT_TWO, EVENT]) {
    await page.getByRole('checkbox', { name: text, exact: true }).check();
  }
  await check(page, 'give the words to the register', 'Case register', shot);
  await page.getByRole('button', { name: 'Add to case register', exact: true }).click();
  // The give view stays open after the words are added: Cancel goes to the register of the case.
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
};

/** Opens the case register from the More menu of the open draft. */
const openRegister = async (page: Page): Promise<void> => {
  if (await page.getByRole('button', { name: 'New entry', exact: true }).isVisible()) return;
  await openMore(page);
  await page.getByRole('button', { name: 'Case register', exact: true }).click();
  await expect(page.getByRole('button', { name: 'New entry', exact: true })).toBeVisible({ timeout: 10_000 });
};

/** Adds one entry by hand from the register: New entry, the words, a standing, a source, Save. */
const addEntryByHand = async (page: Page, words: string): Promise<void> => {
  await page.getByRole('button', { name: 'New entry', exact: true }).click();
  await page.getByLabel('Words', { exact: true }).fill(words);
  await page.getByLabel('Standing', { exact: true }).selectOption({ index: 1 });
  await page.getByLabel('Source document', { exact: true }).fill(SOURCE);
  await page.locator('form.case-entry').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'New entry', exact: true })).toBeVisible({ timeout: 10_000 });
};

/** Signs in on a fresh account and opens a new draft with two confirmed facts and a date. */
const setUp = async (page: Page, facts: readonly string[] = [FACT_ONE, FACT_TWO]): Promise<void> => {
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, TITLE);
  await confirmFactsAndDate(page, facts);
  await confirmDate(page);
};

/** Tabs (or Shift+Tabs) until the focused control's name matches, and fails after `max` presses. */
const tabTo = async (page: Page, name: RegExp, opts: { back?: boolean; max?: number } = {}): Promise<void> => {
  const key = opts.back === true ? 'Shift+Tab' : 'Tab';
  const max = opts.max ?? 200;
  const seen: string[] = [];
  for (let i = 0; i < max; i += 1) {
    const label = await focusedName(page);
    if (name.test(label)) return;
    seen.push(label);
    await page.keyboard.press(key);
  }
  throw new Error(`no control named ${name} within ${max} presses; the last ones: ${seen.slice(-6).join(' | ')}`);
};

/** The name of the focused control: its label, its aria-label, its text or its value. */
const focusedName = (page: Page): Promise<string> => page.evaluate<string>(`(() => {
  const el = document.activeElement;
  if (el === null || el === document.body) return '';
  const labels = el.labels || null;
  const fromLabel = labels !== null && labels.length > 0 ? labels[0].innerText : '';
  const text = fromLabel || el.getAttribute('aria-label') || el.innerText || el.value || '';
  return text.trim().replace(/ +/g, ' ');
})()`);

/** Where the focus is: inside the case register's section, or not, and whether it is drawn in the window. */
const focusInPanel = (page: Page): Promise<{ inside: boolean; visible: boolean; onBody: boolean }> => page.evaluate<{ inside: boolean; visible: boolean; onBody: boolean }>(`(() => {
  const el = document.activeElement;
  const onBody = el === null || el === document.body;
  if (onBody) return { inside: false, visible: false, onBody: true };
  const inside = el.closest('section[aria-label="Case register"]') !== null;
  const r = el.getBoundingClientRect();
  const visible = r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth;
  return { inside, visible, onBody };
})()`);

test.describe('the case register at 1280 x 800', () => {
  test.skip(process.env.VITE_CASE_REGISTER !== 'on', 'the case register is switched off unless VITE_CASE_REGISTER is on');
  test.use({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 2, actionTimeout: 15_000 });

  test('mouse: the whole flow from Draft actions, and the draft is unchanged at the end', async ({ page }) => {
    test.setTimeout(420_000);
    await setUp(page);
    await makeCaseAndGive(page, 'case-register-give-en-1280.png');
    await openRegister(page);
    await addEntryByHand(page, BY_HAND);
    await check(page, 'the case register with entries', 'Case register', 'case-register-en-1280.png');
    await page.getByRole('button', { name: 'New entry', exact: true }).click();
    await page.getByLabel('Words', { exact: true }).fill(BY_HAND);
    await check(page, 'the entry form', 'Case register', 'case-register-entry-form-en-1280.png');
    await page.locator('form.case-entry').getByRole('button', { name: 'Cancel', exact: true }).click();
    const discard = page.getByRole('button', { name: 'Discard changes', exact: true });
    if (await discard.isVisible()) await discard.click();

    // The reload: the case, its entries and the draft's facts are all still there.
    // The fake Google sign-in does not survive a reload, so the same account signs in again.
    await page.reload();
    await signIn(page);
    await reopenDraft(page, TITLE);
    await openRegister(page);
    await expect(page.getByText(BY_HAND.slice(0, 30)).first()).toBeVisible();
    await expect(page.getByText(FACT_ONE.slice(0, 30)).first()).toBeVisible();

    // A second paper joins the case, and takes the entry from the register into its own words.
    await newDraftFromList(page, SECOND);
    await openAddToCase(page);
    await page.getByRole('radio', { name: CASE, exact: true }).click();
    await page.getByRole('button', { name: /^Join/ }).click();
    // The joined paper opens its give view, with nothing of its own to give: a sentence and only the way back.
    await expect(page.getByText('This paper has no confirmed facts or dates to give.', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('button', { name: 'Add to case register', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await openRegister(page);
    await expect(page.getByText(CASE).first()).toBeVisible();
    await page.getByRole('checkbox', { name: BY_HAND, exact: true }).check();
    await page.getByRole('button', { name: 'Put these into this paper', exact: true }).click();

    // A new version of the entry in the register, from the first paper.
    await reopenDraft(page, TITLE);
    await openRegister(page);
    await page.locator('li').filter({ hasText: BY_HAND }).getByRole('button', { name: 'Change this entry', exact: true }).click();
    await page.getByLabel('Words', { exact: true }).fill(NEW_WORDS);
    await page.getByLabel('Reason for the change', { exact: true }).selectOption({ index: 1 });
    await page.locator('form.case-entry').getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText(NEW_WORDS.slice(0, 30)).first()).toBeVisible({ timeout: 10_000 });

    // The other paper names the change: its flag is answered by taking the new words.
    await reopenDraft(page, SECOND);
    const flag = page.getByRole('button', { name: /Changed in the case register/ }).first();
    await expect(flag).toBeVisible({ timeout: 10_000 });
    await flag.click();
    await page.getByRole('button', { name: 'Use the new words', exact: true }).first().click();
    await expect(page.getByText('Use the new words', { exact: true })).toBeHidden();

    // A new paper from the case, with the ticks of the register on its start screen.
    await reopenDraft(page, TITLE);
    await openMore(page);
    await page.getByRole('button', { name: 'New paper from this case', exact: true }).click();
    await page.getByRole('checkbox', { name: FACT_TWO, exact: true }).check();
    // A date's tick is named with its date as well as its event.
    await page.getByRole('checkbox', { name: new RegExp(EVENT.replace(/[.]/g, '\\.')) }).check();
    await check(page, 'the new paper with its ticks', '[role=dialog]', 'case-register-start-en-1280.png');
    await page.getByRole('textbox', { name: 'Case title' }).fill(THIRD);
    await page.getByRole('button', { name: 'Create and open draft' }).click();
    await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');

    // A paper is taken out of the case and put back: the second paper, from the papers list of the register.
    await reopenDraft(page, TITLE);
    await openRegister(page);
    const row = page.locator('article').filter({ hasText: SECOND });
    await row.getByRole('button', { name: 'Take out of this case', exact: true }).click();
    await expect(row.getByRole('button', { name: 'Put back into this case', exact: true })).toBeVisible();
    await row.getByRole('button', { name: 'Put back into this case', exact: true }).click();
    await expect(row.getByRole('button', { name: 'Take out of this case', exact: true })).toBeVisible();

    // The case is deleted: the papers stay in the drafts.
    await page.getByRole('button', { name: 'Delete this case', exact: true }).click();
    await page.getByRole('button', { name: 'Delete this case', exact: true }).last().click();
    await expect(page.getByText('This case was deleted', { exact: false }).first()).toBeVisible({ timeout: 10_000 });

    // The draft is unchanged: its two confirmed facts and its date are the words they were.
    await reopenDraft(page, TITLE);
    await openTab(page, 'Entry');
    await openStep(page, 'Check facts and dates');
    const facts = await page.getByRole('list', { name: 'Facts' }).locator('textarea').evaluateAll((els) => els.map((e) => (e as { value: string }).value));
    expect(facts, 'the draft keeps its two facts').toEqual([FACT_ONE, FACT_TWO]);
    const dates = await page.locator('#chronology-list').locator('textarea').evaluateAll((els) => els.map((e) => (e as { value: string }).value));
    expect(dates, 'the draft keeps its date event').toEqual([EVENT]);
  });

  test('empty draft and a draft with 40 long facts: the panel says something sensible and nothing overflows', async ({ page }) => {
    test.setTimeout(420_000);
    await page.setViewportSize({ width: WIDTH, height: HEIGHT });
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);

    await newDraftFromList(page, EMPTY);
    await openAddToCase(page);
    await check(page, 'an empty draft', 'Case register');
    const emptyText = await page.locator('section[aria-label="' + 'Case register' + '"]').innerText();
    expect(emptyText, 'the panel has no placeholder left in it').not.toMatch(/\{[a-z_]+\}|undefined|NaN/);

    const longFacts = Array.from({ length: 40 }, (_, i) => LONG_FACT(i + 1));
    await newDraftFromList(page, LONG);
    await confirmFactsAndDate(page, longFacts);
    await openAddToCase(page);
    await page.getByLabel('Name of the case', { exact: true }).fill(CASE);
    await page.getByRole('button', { name: 'Start a new case', exact: true }).click();
    await check(page, 'forty long facts to give', 'Case register');
  });

  test('the open paper taken out of its case keeps the taken-out state, and Put back restores it', async ({ page }) => {
    test.setTimeout(240_000);
    await setUp(page);
    await makeCaseAndGive(page);
    await newDraftFromList(page, SECOND);
    await openAddToCase(page);
    await page.getByRole('radio', { name: CASE, exact: true }).click();
    await page.getByRole('button', { name: /^Join/ }).click();
    await expect(page.getByRole('button', { name: 'Add to case register', exact: true })).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();

    const row = page.locator('article').filter({ hasText: SECOND });
    await row.getByRole('button', { name: 'Take out of this case', exact: true }).click();

    const panel = page.locator('section[aria-label="Case register"]');
    await expect(panel.getByText('No longer in this case', { exact: true })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Put back into this case', exact: true })).toBeVisible();
    await expect(panel.getByLabel('Name of the case', { exact: true })).toHaveCount(0);
    await expect(panel.getByRole('button', { name: 'Start a new case', exact: true })).toHaveCount(0);
    await check(page, 'the open paper taken out of its case', 'Case register');

    await openMore(page);
    await expect(page.getByRole('button', { name: 'Add to a case', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Case register', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'More', exact: true }).click();

    // The taken-out state stays on this paper after a reload and a fresh sign-in.
    await page.reload();
    await signIn(page);
    await reopenDraft(page, SECOND);
    await openMore(page);
    await page.getByRole('button', { name: 'Case register', exact: true }).click();
    await expect(panel.getByText('No longer in this case', { exact: true })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Put back into this case', exact: true })).toBeVisible();

    await panel.getByRole('button', { name: 'Put back into this case', exact: true }).click();
    await expect(panel.getByText('No longer in this case', { exact: true })).toHaveCount(0);
    await expect(panel.getByRole('button', { name: 'New entry', exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(panel.locator('article').filter({ hasText: SECOND })
      .getByRole('button', { name: 'Take out of this case', exact: true })).toBeVisible();
  });

  test('keyboard only: the same main path, focus in the panel and back to the page', async ({ page }) => {
    test.setTimeout(300_000);
    await setUp(page);
    await page.getByRole('heading', { level: 1 }).first().click();

    // Add to a case: from the header (or the More menu), by Tab and Enter.
    await tabTo(page, /^(Add to a case|More)$/);
    if ((await focusedName(page)) === 'More') {
      await page.keyboard.press('Enter');
      await tabTo(page, /^Add to a case$/);
    }
    await page.keyboard.press('Enter');
    const opened = await focusInPanel(page);
    expect(opened, 'the focus is in the panel when it opens and drawn').toEqual({ inside: true, visible: true, onBody: false });

    // A new case: the name, then Start a new case.
    await tabTo(page, /^Name of the case$/);
    await page.keyboard.type(CASE);
    await tabTo(page, /^Start a new case$/);
    await page.keyboard.press('Enter');

    // The give view: the three words ticked with Space, then Add to case register.
    for (const text of [FACT_ONE, FACT_TWO, EVENT]) {
      await tabTo(page, new RegExp(text.replace(/[.]/g, '\\.').slice(0, 40)));
      await page.keyboard.press('Space');
    }
    await tabTo(page, /^Add to case register$/);
    await page.keyboard.press('Enter');
    await tabTo(page, /^Cancel$/);
    await page.keyboard.press('Enter');

    // A new entry by hand: the words, a standing and a source, then Save.
    await tabTo(page, /^New entry$/);
    await page.keyboard.press('Enter');
    await tabTo(page, /^Words$/);
    await page.keyboard.type(BY_HAND);
    await tabTo(page, /^Standing/);
    await page.keyboard.press('ArrowDown');
    await tabTo(page, /^Source document$/);
    await page.keyboard.type(SOURCE);
    await tabTo(page, /^Save$/);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'New entry', exact: true })).toBeVisible({ timeout: 10_000 });
    await check(page, 'the register with the keyboard entry', 'Case register');

    // Leaving the panel: Escape where it is offered, else Back to this paper; the focus is on the page, not lost.
    await page.keyboard.press('Escape');
    if (await page.getByRole('button', { name: 'Back to this paper', exact: true }).isVisible()) {
      await tabTo(page, /^Back to this paper$/);
      await page.keyboard.press('Enter');
    }
    const after = await focusedName(page);
    expect(after, 'the focus is not lost when the panel closes').not.toBe('');

    // Delete the case by keyboard, and the question keeps the focus in the panel.
    await reopenDraft(page, TITLE);
    await openRegister(page);
    await tabTo(page, /^Delete this case$/);
    await page.keyboard.press('Enter');
    await tabTo(page, /^Delete this case$/);
    expect(await focusInPanel(page), 'the delete question keeps the focus in the panel').toMatchObject({ inside: true, visible: true });
    await page.keyboard.press('Enter');
    await expect(page.getByText('This case was deleted', { exact: false }).first()).toBeVisible({ timeout: 10_000 });
  });

  test('Hindi at 1280 x 800: the register fits and no English interface word is left on it', async ({ page }) => {
    test.setTimeout(300_000);
    await setUp(page);
    await makeCaseAndGive(page);
    await openRegister(page);
    await addEntryByHand(page, BY_HAND);
    await page.getByRole('button', { name: 'Back to this paper', exact: true }).click().catch(() => undefined);
    await openSettings(page);
    await page.getByRole('radiogroup').first().getByRole('radio', { name: hi('settings.lang.hi') }).check();
    await expect(page.locator('html'), 'the page says it is in Hindi').toHaveAttribute('lang', 'hi');
    await page.getByRole('navigation', { name: hi('workspace.nav.main') }).getByRole('button', { name: hi('nav.drafts'), exact: true }).click();
    await page.getByRole('button', { name: TITLE }).click();
    const more = page.getByRole('button', { name: hi('polish_shell.more'), exact: true });
    await expect(more).toBeVisible({ timeout: 10_000 });
    if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
    await page.getByRole('button', { name: hi('case_register.open'), exact: true }).click();
    await expect(page.getByRole('button', { name: hi('case_register.new_entry'), exact: true })).toBeVisible({ timeout: 10_000 });
    await check(page, 'the register in Hindi', hi('case_register.open'), 'case-register-hi-1280.png');
    const words = await page.locator(`section[aria-label="${hi('case_register.open')}"]`).innerText();
    for (const english of ['New entry', 'Case register', 'Back to this paper', 'Delete this case', 'Save', 'Cancel', 'Add to case register', 'Take out of this case', 'Papers of this case']) {
      expect(words, `no English "${english}" on the Hindi panel`).not.toContain(english);
    }
  });
});
