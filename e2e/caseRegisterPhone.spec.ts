// The case register at phone widths (375 x 812 and 390 x 844), in English and in Hindi. Only the outside world is faked (fixtures/flow.ts);
// the app, its store and its screens are the real ones. Each screen that can be reached is checked for four things:
// no sideways scroll; no text or control cut off or off the screen; no control lying over another; and every button,
// select, radio row and checkbox row at least 44 px high as a tap target (a radio or checkbox inside a label counts by
// its label). The screens are the More menu's "Add to a case" (make a case, join a case), the give view with its ticks
// and with nothing to give, the case register with two entries, the entry form and the delete questions. The switch is
// off in the normal build, so the spec skips itself unless VITE_CASE_REGISTER is 'on'. Screenshots go to /tmp/e4.
import { mkdir } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { fakeWorld, openSettings, openStep, openTab, reopenDraft, showDrafts, signIn, openNewDraft } from './fixtures/flow';

const WIDTH = 375;
const HEIGHT = 812;
const PHONE_390 = { width: 390, height: 844 };
const WIDTHS = [{ width: 375, height: 812 }, { width: 390, height: 844 }] as const;
const SHOTS = '/tmp/e4';
const CASE = 'Invented phone case';
const TITLE = 'Invented phone register draft';
const SECOND = 'Invented phone second paper';
const SOURCE = 'Invented source document';
const FACT = 'Invented notice was served at the rented shop.';
const DATE = '2026-03-03';
const EVENT = 'Invented notice served at the rented shop on a Tuesday.';
const LONG_ONE = 'The invented notice was served on a Tuesday afternoon at the rented office in the eastern market and it named no date, no court and no witness, which is the point on which the whole petition turns.';
const LONG_TWO = 'Invented second entry: the other side says that the goods were returned in March, under a letter that nobody on this side has seen; the register must hold that claim beside our own words.';
const HINDI_WORDS = 'यह एक काल्पनिक प्रविष्टि है जो लंबी है, ताकि पंक्ति कई बार टूटे और यह देखा जा सके कि बटन और लेबल एक-दूसरे पर नहीं आते।';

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

// The audit looks at the case register's own section (the card that carries its heading), so the draft's Brief
// beside it is not counted. The section is named in the language on screen.
const audit = (page: Page, heading: string): Promise<string[]> => page.evaluate<string[]>(
  auditScript.replace("document.querySelector('main') || document.body", `document.querySelector('section[aria-label="${heading}"]') || document.body`),
);

/** Screenshot, no sideways scroll and no fault from the audit. */
const check = async (page: Page, view: string, shot: string, heading = 'Case register', width = WIDTH): Promise<void> => {
  await page.screenshot({ path: `${SHOTS}/${shot}-${width}.png` });
  const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
  expect.soft(scrollWidth, `${view} at ${width}px`).toBeLessThanOrEqual(width);
  expect.soft(await audit(page, heading), `${view} at ${width}px`).toEqual([]);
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

/** Makes the case from the open draft: More, Add to a case, a name, Start a new case. */
const makeCase = async (page: Page, shot?: string, width = WIDTH): Promise<void> => {
  await openMore(page);
  await page.getByRole('button', { name: 'Add to a case', exact: true }).click();
  if (shot !== undefined) await check(page, 'make a case', shot, 'Case register', width);
  await page.getByLabel('Name of the case', { exact: true }).fill(CASE);
  await page.getByRole('button', { name: 'Start a new case', exact: true }).click();
  // A new case opens the give view of this paper; this paper has no words to give, so Cancel goes to the paper.
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
};

/** Opens the case register from the More menu of the open draft. */
const openRegister = async (page: Page): Promise<void> => {
  await openMore(page);
  await page.getByRole('button', { name: 'Case register', exact: true }).click();
  await expect(page.getByRole('button', { name: 'New entry', exact: true })).toBeVisible({ timeout: 10_000 });
};

/** Adds one entry from the register: New entry, the words, a standing, a source, Save. */
const addEntry = async (page: Page, words: string): Promise<void> => {
  await page.getByRole('button', { name: 'New entry', exact: true }).click();
  await page.getByLabel('Words', { exact: true }).fill(words);
  await page.getByLabel('Standing', { exact: true }).selectOption({ index: 1 });
  await page.getByLabel('Source document', { exact: true }).fill(SOURCE);
  await page.locator('form.case-entry').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'New entry', exact: true })).toBeVisible({ timeout: 10_000 });
};

/** Two entries with long invented words, so the register holds real text. */
const registerWithTwoEntries = async (page: Page): Promise<void> => {
  await openRegister(page);
  await addEntry(page, LONG_ONE);
  await addEntry(page, LONG_TWO);
  await expect(page.getByText(LONG_TWO.slice(0, 30)).first()).toBeVisible();
};

/** Signs in on a fresh account and makes the case and its two entries from one draft. */
const setUp = async (page: Page, shot?: string, width = WIDTH, height = HEIGHT): Promise<void> => {
  await page.setViewportSize({ width, height });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, TITLE);
  await makeCase(page, shot, width);
  await registerWithTwoEntries(page);
};

/** Adds one confirmed fact and one confirmed date to the open draft. */
const addConfirmedFactsAndDate = async (page: Page): Promise<void> => {
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  const list = page.getByRole('list', { name: 'Facts' });
  await page.getByRole('button', { name: 'Add fact', exact: true }).click();
  await list.locator('textarea').last().fill(FACT);
  await list.getByRole('button', { name: /^Confirm( this fact)?$/ }).first().click();
  await expect(list.getByText('Confirmed').first()).toBeVisible();
  await page.getByRole('button', { name: 'Add date', exact: true }).click();
  const dates = page.locator('#chronology-list');
  await dates.locator('input[type=date]').last().fill(DATE);
  await dates.locator('textarea').last().fill(EVENT);
  await dates.getByRole('button', { name: /^Confirm( this date)?$/ }).first().click();
  await expect(dates.getByText('Confirmed').first()).toBeVisible();
};

/** Opens a new draft from the Drafts list when other drafts already exist. */
const openSecondDraft = async (page: Page, title: string): Promise<void> => {
  await showDrafts(page);
  const plus = page.getByRole('button', { name: '+ New draft', exact: true });
  if (await plus.isVisible()) await plus.click();
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
};

/** Opens the More menu by its name in the language on screen. */
const openMoreIn = async (page: Page, lang: 'en' | 'hi'): Promise<void> => {
  if (lang === 'hi') {
    await openMoreHi(page);
    return;
  }
  await openMore(page);
};

/** Opens a draft from the Drafts list, in the language on screen. */
const openDraftIn = async (page: Page, title: string, lang: 'en' | 'hi'): Promise<void> => {
  if (lang === 'hi') {
    const menu = page.getByRole('button', { name: hi('frame.layout.menu') });
    if (await menu.isVisible()) await menu.click();
    await page.getByRole('navigation', { name: hi('workspace.nav.main') })
      .getByRole('button', { name: hi('nav.drafts'), exact: true }).click();
  } else {
    await showDrafts(page);
  }
  await page.getByRole('button', { name: title }).click();
  await expect(page.getByRole('main').getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 10_000 });
};

test.describe('the case register at 375 x 812 and 390 x 844', () => {
  test.skip(process.env.VITE_CASE_REGISTER !== 'on', 'the case register is switched off unless VITE_CASE_REGISTER is on');

  test.beforeAll(async () => {
    await mkdir(SHOTS, { recursive: true });
  });

  for (const { width, height } of WIDTHS) {
    test(`English at ${width} x ${height}: make a case, the register, the entry form, join a case and the delete questions fit`, async ({ page }) => {
      test.setTimeout(240_000);
      await setUp(page, '00-make-case-en', width, height);
      await check(page, 'the register with two entries', '01-register-en', 'Case register', width);

      await page.getByRole('button', { name: 'New entry', exact: true }).click();
      await expect(page.getByLabel('Words', { exact: true })).toBeVisible();
      await page.getByLabel('Words', { exact: true }).fill(LONG_ONE);
      await check(page, 'the entry form', '02-entry-form-en', 'Case register', width);
      await page.locator('form.case-entry').getByRole('button', { name: 'Cancel', exact: true }).click();
      // Typed words are asked about before they go; this test throws them away.
      const discard = page.getByRole('button', { name: 'Discard changes', exact: true });
      if (await discard.isVisible()) await discard.click();

      // A second paper joins the case: the join list, with the case's radio and its Join button.
      await page.getByRole('button', { name: 'Back to drafts', exact: true }).click();
      await page.getByRole('button', { name: '+ New draft', exact: true }).click();
      await page.getByRole('textbox', { name: 'Case title' }).fill(SECOND);
      await page.getByRole('button', { name: 'Create and open draft' }).click();
      await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
      await openMore(page);
      await page.getByRole('button', { name: 'Add to a case', exact: true }).click();
      await expect(page.getByText('1 paper', { exact: true })).toBeVisible();
      await page.getByRole('radio', { name: CASE, exact: true }).click();
      await expect(page.getByRole('button', { name: /^Join/ })).toBeVisible();
      await check(page, 'join a case', '03-join-en', 'Case register', width);

      // The delete questions of the first paper's case.
      await reopenDraft(page, TITLE);
      await openRegister(page);
      await page.getByRole('button', { name: 'Delete this case', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Delete this case', exact: true })).toBeVisible();
      await check(page, 'the delete questions', '04-delete-en', 'Case register', width);
    });

    test(`Hindi at ${width} x ${height}: the register and the entry form fit`, async ({ page }) => {
      test.setTimeout(240_000);
      await setUp(page, undefined, width, height);
      await openSettings(page);
      await page.getByRole('radiogroup').first().getByRole('radio', { name: hi('settings.lang.hi') }).check();
      await expect(page.locator('html'), 'the page says it is in Hindi').toHaveAttribute('lang', 'hi');

      // The menu, Main and Drafts are named in Hindi now.
      const menu = page.getByRole('button', { name: hi('frame.layout.menu') });
      if (await menu.isVisible()) await menu.click();
      await page.getByRole('navigation', { name: hi('workspace.nav.main') })
        .getByRole('button', { name: hi('nav.drafts'), exact: true }).click();
      await page.getByRole('button', { name: TITLE }).click();
      await openMoreHi(page);
      // One press opens the register and closes the menu.
      await page.getByRole('button', { name: hi('case_register.open'), exact: true }).click();
      await expect(page.getByRole('button', { name: hi('case_register.new_entry'), exact: true })).toBeVisible({ timeout: 10_000 });
      await check(page, 'the register in Hindi', '05-register-hi', hi('case_register.open'), width);

      await page.getByRole('button', { name: hi('case_register.new_entry'), exact: true }).click();
      await page.getByLabel(hi('case_register.field.text'), { exact: true }).fill(HINDI_WORDS);
      await check(page, 'the entry form in Hindi', '06-entry-form-hi', hi('case_register.open'), width);
    });
  }

  for (const lang of ['en', 'hi'] as const) {
    test(`at 390 x 844 (${lang}): the join count, the empty give view and the give view's tick rows fit`, async ({ page }) => {
      test.setTimeout(240_000);
      await page.setViewportSize(PHONE_390);
      await fakeWorld(page);
      await page.goto('/');
      await signIn(page);
      await openNewDraft(page, TITLE);
      await addConfirmedFactsAndDate(page);
      // Make the case from the paper with its fact and date; the give view offers both ticks.
      await openMore(page);
      await page.getByRole('button', { name: 'Add to a case', exact: true }).click();
      await page.getByLabel('Name of the case', { exact: true }).fill(CASE);
      await page.getByRole('button', { name: 'Start a new case', exact: true }).click();
      await expect(page.getByRole('checkbox', { name: FACT, exact: true })).toBeVisible({ timeout: 10_000 });
      await expect(page.locator('section[aria-label="Case register"]').getByRole('checkbox')).toHaveCount(2);
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();

      // A second, empty paper sees the join list's paper count and then the empty give view.
      await openSecondDraft(page, SECOND);
      if (lang === 'hi') {
        await openSettings(page);
        await page.getByRole('radiogroup').first().getByRole('radio', { name: hi('settings.lang.hi') }).check();
        await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
        await openDraftIn(page, SECOND, 'hi');
      }
      const word = (key: string, params?: Record<string, string>): string => translate(lang, key, params);
      const heading = word('case_register.open');
      await openMoreIn(page, lang);
      await page.getByRole('button', { name: word('case_register.add_to_case'), exact: true }).click();
      await expect(page.getByText(word('case_register.paper_count_one'), { exact: true })).toBeVisible();
      await check(page, 'the join list with its paper count', `07-join-count-${lang}`, heading, PHONE_390.width);
      await page.getByRole('radio', { name: CASE, exact: true }).click();
      await page.getByRole('button', { name: word('case_register.join_confirm_one', { paper: SECOND, case: CASE }), exact: true }).click();
      // The joined empty paper opens the empty give view: a sentence and only the way back.
      await expect(page.getByText(word('case_register.nothing_to_give'), { exact: true })).toBeVisible({ timeout: 10_000 });
      await expect(page.getByRole('button', { name: word('case_register.add_to_register'), exact: true })).toHaveCount(0);
      await check(page, 'the empty give view', `08-empty-give-${lang}`, heading, PHONE_390.width);
      await page.getByRole('button', { name: word('case_register.cancel'), exact: true }).click();

      // The first paper's give view, opened from its paper panel, has a tick row for its fact and its date.
      await openDraftIn(page, TITLE, lang);
      await openMoreIn(page, lang);
      await page.getByRole('button', { name: word('case_register.open'), exact: true }).click();
      await page.getByRole('button', { name: word('case_register.add_to_register'), exact: true }).click();
      await expect(page.locator(`section[aria-label="${heading}"]`).getByRole('checkbox')).toHaveCount(2);
      await check(page, 'the give view with its tick rows', `09-give-ticks-${lang}`, heading, PHONE_390.width);
    });
  }
});
