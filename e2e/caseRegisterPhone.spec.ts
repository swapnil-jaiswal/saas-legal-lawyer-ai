// The case register at phone width (375 x 812), in English and in Hindi. Only the outside world is faked (fixtures/flow.ts);
// the app, its store and its screens are the real ones. Each screen that can be reached is checked for four things:
// no sideways scroll; no text or control cut off or off the screen; no control lying over another; and every button,
// select, radio row and checkbox row at least 44 px high as a tap target (a radio or checkbox inside a label counts by
// its label). The screens are the More menu's "Add to a case" (make a case, join a case), the case register with two
// entries, the entry form and the delete questions. The switch is off in the normal build, so the spec skips itself
// unless VITE_CASE_REGISTER is 'on'. Screenshots go to /tmp/e4.
import { mkdir } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { fakeWorld, openSettings, reopenDraft, signIn, openNewDraft } from './fixtures/flow';

const WIDTH = 375;
const HEIGHT = 812;
const SHOTS = '/tmp/e4';
const CASE = 'Invented phone case';
const TITLE = 'Invented phone register draft';
const SECOND = 'Invented phone second paper';
const SOURCE = 'Invented source document';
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
const check = async (page: Page, view: string, shot: string, heading = 'Case register'): Promise<void> => {
  await page.screenshot({ path: `${SHOTS}/${shot}.png` });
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

const openMoreHi = async (page: Page): Promise<void> => {
  const more = page.getByRole('button', { name: hi('polish_shell.more'), exact: true });
  await expect(more).toBeVisible({ timeout: 10_000 });
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
};

/** Makes the case from the open draft: More, Add to a case, a name, Start a new case. */
const makeCase = async (page: Page, shot?: string): Promise<void> => {
  await openMore(page);
  await page.getByRole('button', { name: 'Add to a case', exact: true }).click();
  if (shot !== undefined) await check(page, 'make a case', shot);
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
const setUp = async (page: Page, shot?: string): Promise<void> => {
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, TITLE);
  await makeCase(page, shot);
  await registerWithTwoEntries(page);
};

test.describe('the case register at 375 x 812', () => {
  test.skip(process.env.VITE_CASE_REGISTER !== 'on', 'the case register is switched off unless VITE_CASE_REGISTER is on');

  test.beforeAll(async () => {
    await mkdir(SHOTS, { recursive: true });
  });

  test('English: make a case, the register, the entry form, join a case and the delete questions fit', async ({ page }) => {
    test.setTimeout(240_000);
    await setUp(page, '00-make-case-en');
    await check(page, 'the register with two entries', '01-register-en');

    await page.getByRole('button', { name: 'New entry', exact: true }).click();
    await expect(page.getByLabel('Words', { exact: true })).toBeVisible();
    await page.getByLabel('Words', { exact: true }).fill(LONG_ONE);
    await check(page, 'the entry form', '02-entry-form-en');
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
    await page.getByRole('radio', { name: CASE, exact: true }).click();
    await expect(page.getByRole('button', { name: /^Join/ })).toBeVisible();
    await check(page, 'join a case', '03-join-en');

    // The delete questions of the first paper's case.
    await reopenDraft(page, TITLE);
    await openRegister(page);
    await page.getByRole('button', { name: 'Delete this case', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Delete this case', exact: true })).toBeVisible();
    await check(page, 'the delete questions', '04-delete-en');
  });

  test('Hindi: the register and the entry form fit', async ({ page }) => {
    test.setTimeout(240_000);
    await setUp(page);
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
    await page.getByRole('button', { name: hi('case_register.open'), exact: true }).click();
    await page.getByRole('button', { name: hi('case_register.open'), exact: true }).click();
    await expect(page.getByRole('button', { name: hi('case_register.new_entry'), exact: true })).toBeVisible({ timeout: 10_000 });
    await check(page, 'the register in Hindi', '05-register-hi', hi('case_register.open'));

    await page.getByRole('button', { name: hi('case_register.new_entry'), exact: true }).click();
    await page.getByLabel(hi('case_register.field.text'), { exact: true }).fill(HINDI_WORDS);
    await check(page, 'the entry form in Hindi', '06-entry-form-hi', hi('case_register.open'));
  });
});
