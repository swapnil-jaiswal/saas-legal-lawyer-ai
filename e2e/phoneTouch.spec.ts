// Design round 2 (W3), measured in a real browser: the phone Due row never widens the page, and every control this
// piece touched is a real touch size (48 px on a phone, 44 px on a laptop, in English and in Hindi).
//
// 1. At 375 x 812 a Due row holding a long English title and a row holding long Hindi words (one unbroken word) and
//    a due date keep the document at 375 px wide: every row's right edge and its restored date block stay inside.
// 2. One spec (375 x 812 and 1440 x 918 walked here as 1440 x 900): getBoundingClientRect height of the Due date
//    action, "+ New draft", Continue, List / Tracker / Week, the header More, a Brief fold head, the basis select, an
//    empty section's Draft action, the next-section button, Edit paragraph and Undo on the paper, Approve, Change
//    this section, View citations (in the phone's outline sheet), and on Check and download the fold head and the
//    annexure warnings disclosure inside it (each named) is measured and held to the floor.
// Only the outside world is faked (fixtures/flow.ts).
import { expect, test, type Page } from '@playwright/test';
import {
  addParty, BARE_FACTS, docMeta, fakeWorld, NAME_A, openStep, openTab, PASSAGE, selectInJudgment, showDrafts, signIn,
} from './fixtures/flow';

type Size = { width: number; height: number };
const PHONE: Size = { width: 375, height: 812 };
const LAPTOP: Size = { width: 1440, height: 900 };

const indianDay = (days: number): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(Date.now() + days * 24 * 60 * 60 * 1000));

// ---- measurements taken in the page (getBoundingClientRect) ----------------------------------------------

/** The height of every visible element that matches the selector, measured with getBoundingClientRect. */
const heightsOf = (page: Page, selector: string): Promise<number[]> => page.evaluate(`(() => {
  const sel = ${JSON.stringify(selector)};
  return Array.from(document.querySelectorAll(sel))
    .filter((el) => el.closest('[hidden]') === null && el.getClientRects().length > 0)
    .map((el) => el.getBoundingClientRect().height);
})()`) as Promise<number[]>;

/** The three buttons List / Tracker / Week: the one group of three pressed-state buttons on the Drafts screen. */
const viewSwitchHeights = (page: Page): Promise<number[]> => page.evaluate(`(() => {
  const groups = Array.from(document.querySelectorAll('[role="group"]'));
  for (const group of groups) {
    const buttons = Array.from(group.querySelectorAll('button[aria-pressed]'))
      .filter((b) => b.closest('[hidden]') === null && b.getClientRects().length > 0);
    if (buttons.length === 3) return buttons.map((b) => b.getBoundingClientRect().height);
  }
  return [];
})()`) as Promise<number[]>;

/** The height of the one visible control with this accessible name; the test fails when it is not drawn. */
const namedHeights = async (page: Page, name: string | RegExp, label: string): Promise<number[]> => {
  const control = page.locator('main').getByRole('button', { name }).filter({ visible: true });
  await expect(control, `${label}: drawn as one button named ${String(name)}`).toHaveCount(1);
  return await control.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
};

const expectAtLeast = (heights: number[], min: number, label: string): void => {
  expect(heights.length, `${label}: measured at least one`).toBeGreaterThan(0);
  for (const height of heights) {
    expect(Math.round(height * 10) / 10, `${label}: getBoundingClientRect height`).toBeGreaterThanOrEqual(min - 0.5);
  }
};

// ---- walking the real screens --------------------------------------------------------------------------------

/** Leaves the open draft (its header back) so the Main navigation is in front. */
const leaveDraft = async (page: Page): Promise<void> => {
  const back = page.locator('.draft-header__back');
  if (await back.isVisible().catch(() => false)) {
    await back.click();
    await expect(page.locator('.draft-header')).toBeHidden();
  }
};

/** Presses one button of the Main navigation by its place: 0 Due, 1 Drafts. */
const navTo = async (page: Page, index: number): Promise<void> => {
  await leaveDraft(page);
  const items = page.locator('.app-layout__nav button.app-layout__nav-item');
  if (!(await items.first().isVisible().catch(() => false))) {
    for (const name of ['Menu', 'मेन्यू']) {
      const menu = page.getByRole('button', { name, exact: true });
      if (await menu.isVisible().catch(() => false)) { await menu.click(); break; }
    }
  }
  await items.nth(index).click();
};

/** The header More and, on a phone, a Brief fold head. */
const measureBrief = async (page: Page, min: number, label: string, wide: boolean): Promise<void> => {
  const more = page.locator('.draft-header__more button:visible');
  await expect(more.first()).toBeVisible({ timeout: 10_000 });
  expectAtLeast(await heightsOf(page, '.draft-header__more button'), min, `${label}: header More`);
  // On a laptop the Brief shows one step at a time without folds; the New draft form's fold is measured there.
  if (wide) return;
  const folds = page.locator('.fold__button:visible');
  await expect(folds.first()).toBeVisible({ timeout: 10_000 });
  expectAtLeast(await heightsOf(page, '.fold__button'), min, `${label}: a Brief fold head`);
};

/** The Draft tab's reading view: the basis select, an empty section's Draft action, the next-section button, the
 *  paper's own Edit / Undo, Approve and Change this section buttons, and on a phone View citations in the outline. */
const measureDraft = async (page: Page, min: number, label: string, wide: boolean): Promise<void> => {
  const paper = page.locator('.paper-sheet');
  if (!(await paper.isVisible().catch(() => false))) {
    const reading = page.locator('.draft-view-switch button').first();
    if (await reading.isVisible().catch(() => false)) await reading.click();
  }
  await expect(paper).toBeVisible();
  await expect(page.locator('select[id^="paper-basis-"]:visible').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.paper-sheet__next:visible').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.paper-sheet__draft:visible').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.paper-sheet__edit:visible').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-approve]:visible').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.paper-sheet__section-end button[data-return]:visible').first()).toBeVisible({ timeout: 15_000 });
  expectAtLeast(await heightsOf(page, 'select[id^="paper-basis-"]'), min, `${label}: the basis select`);
  expectAtLeast(await heightsOf(page, '.paper-sheet__draft'), min, `${label}: an empty section's Draft action`);
  expectAtLeast(await heightsOf(page, '.paper-sheet__next'), min, `${label}: the next-section button`);
  expectAtLeast(await heightsOf(page, '.paper-sheet__edit'), min, `${label}: Edit paragraph`);
  expectAtLeast(await heightsOf(page, '[data-approve]'), min, `${label}: Approve`);
  expectAtLeast(await heightsOf(page, '.paper-sheet__section-end button[data-return]'), min, `${label}: Change this section`);

  // Save one edit of the drafted paragraph from the reading view, so Undo stands beside Edit and both are measured.
  await page.locator('.paper-sheet__edit:visible').first().click();
  const box = page.locator('.paper-sheet__para-row--editing textarea');
  await expect(box).toBeVisible({ timeout: 10_000 });
  await box.fill(`${await box.inputValue()} Extra words.`);
  const save = page.locator('.paper-sheet__para-row--editing').getByRole('button', {
    name: label.includes('Hindi') ? 'सहेजें' : 'Save', exact: true,
  });
  await expect(save).toBeEnabled({ timeout: 10_000 });
  await save.click();
  const actions = page.locator('.paper-sheet__para-actions button.paper-sheet__edit');
  await expect(actions, `${label}: Edit and Undo stand beside the paragraph`).toHaveCount(2, { timeout: 15_000 });
  expectAtLeast(await heightsOf(page, '.paper-sheet__edit'), min, `${label}: Edit paragraph`);
  expectAtLeast(await heightsOf(page, '.paper-sheet__para-actions button.paper-sheet__edit'), min, `${label}: Undo`);
  // Undo puts the paragraph back so the next pass walks the same screen.
  await actions.last().click();
  await expect(actions, `${label}: Undo is spent`).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('.paper-sheet__edit:visible').first()).toBeVisible();

  if (!wide) {
    // The phone's outline sheet holds "View citations"; a laptop draws the workspace's own link instead.
    await page.locator('.paper-sheet__outline-open').click();
    await expect(page.locator('.side-sheet .paper-sheet__citations')).toBeVisible({ timeout: 10_000 });
    expectAtLeast(await heightsOf(page, '.paper-sheet__citations'), min, `${label}: View citations`);
    await page.locator('.side-sheet__close').click();
    await expect(page.locator('.side-sheet')).toBeHidden();
  }
};

const measureDue = async (page: Page, min: number, label: string): Promise<void> => {
  await navTo(page, 0);
  await expect(page.locator('.due-row').first()).toBeVisible();
  await expect(page.locator('.due-row__date-link:visible').first()).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.continue-card__primary:visible').first()).toBeVisible({ timeout: 10_000 });
  expectAtLeast(await heightsOf(page, '.due-row__date-link'), min, `${label}: Due date action`);
  expectAtLeast(await heightsOf(page, '.continue-card__primary'), min, `${label}: Continue`);
  expectAtLeast(await heightsOf(page, '.continue-card__new'), min, `${label}: "+ New draft" on Due`);
};

const measureDrafts = async (page: Page, min: number, label: string): Promise<void> => {
  await navTo(page, 1);
  await expect(page.locator('.continue-card__new:visible').first()).toBeVisible({ timeout: 10_000 });
  await expect.poll(async () => (await viewSwitchHeights(page)).length, { message: `${label}: the view switch is drawn` })
    .toBe(3);
  expectAtLeast(await heightsOf(page, '.continue-card__new'), min, `${label}: "+ New draft" on Drafts`);
  expectAtLeast(await viewSwitchHeights(page), min, `${label}: List / Tracker / Week`);
};

/** The Check and download tab: the one fold head and the disclosure link inside it, each asserted by its name. */
const measureExport = async (page: Page, min: number, label: string): Promise<void> => {
  // Check and download is the last tab of the workspace strip, in English and in Hindi alike.
  const tabs = page.locator('[role="tablist"]:visible').first().locator('[role="tab"]');
  await tabs.last().click();
  await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
  // The shorter check screen folds the checks and settings, the annexure warnings disclosure among them, behind one
  // closed fold (b0fdfd7f0); the old layout settings link is now the unconfirmed layout note in the open, with no
  // button of its own. The fold head and the disclosure inside are each looked up by their own words, so one going
  // missing fails the test rather than leaving it green with fewer buttons measured.
  const hindi = label.includes('Hindi');
  const moreName = hindi ? 'और जाँचें और सेटिंग' : 'More checks and settings';
  const moreHeights = await namedHeights(page, moreName, label);
  expectAtLeast(moreHeights, min, `${label}: the More checks and settings fold`);
  const more = page.locator('main').getByRole('button', { name: moreName }).filter({ visible: true });
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  const annexure = hindi ? 'संलग्नक की चेतावनियाँ दिखाएँ' : 'Show annexure warnings';
  const annexureHeights = await namedHeights(page, annexure, label);
  expectAtLeast(annexureHeights, min, `${label}: the annexure warnings disclosure`);
  await tabs.nth(1).click();
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
};

/** Entry, interview and preview, the extracted fact confirmed (as phone.spec walks the same screens). */
const sendMatter = async (page: Page): Promise<void> => {
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  await expect.poll(async () => page.getByRole('list', { name: 'Facts' }).getByRole('button', { name: 'Confirm' }).count(),
    { message: 'the extract answer lands and the facts can be confirmed' }).toBeGreaterThan(0);
  for (;;) {
    const confirm = page.getByRole('list', { name: 'Facts' }).getByRole('button', { name: 'Confirm' });
    if (await confirm.count() === 0) break;
    await confirm.first().click();
  }
};

/** Search, add and open the invented judgment, then mark the passage Facts will cite. */
const addAuthority = async (page: Page): Promise<void> => {
  await openTab(page, 'Authorities');
  await page.getByLabel('Search Indian Kanoon').fill('dismissal without notice');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const results = page.getByRole('list', { name: 'Search results' });
  await expect(results).toContainText(docMeta.title);
  await results.getByRole('button', { name: 'Add' }).first().click();
  const list = page.getByRole('list', { name: 'Authorities' });
  await list.getByRole('button', { name: 'Open' }).first().click();
  await expect(page.getByRole('region', { name: 'Judgment text' })).toContainText(PASSAGE);
  await selectInJudgment(page, PASSAGE);
  await page.getByRole('button', { name: 'Mark passage' }).click();
  await expect(page.getByRole('list', { name: 'Marked passages' })).toContainText(PASSAGE);
};

/** Facts drafted by the fake model from the confirmed fact and the marked passage. */
const draftFacts = async (page: Page): Promise<void> => {
  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  const card = page.getByRole('region', { name: 'Facts', exact: true });
  await card.getByRole('button', { name: 'Draft this section' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(card).toContainText(NAME_A);
};

/** Whether the browser stands on a sheet's own history entry. */
const onSheetEntry = (page: Page): Promise<boolean> => page.evaluate<boolean>(`(() => {
  const state = window.history.state;
  return state !== null && typeof state === 'object' && typeof state.arziSheet === 'number';
})()`);

/** Switches the interface to Hindi and signs in again (the session is not kept across a reload). */
const goHindi = async (page: Page): Promise<void> => {
  await page.evaluate("try { localStorage.setItem('arzi.uiLang', 'hi'); } catch {}");
  // A sheet closed a moment ago leaves the app stepping the browser back over that sheet's history entry, in a
  // setTimeout(0) (navHistory.ts stepBackOver). A reload begun while that step is on its way is aborted by it
  // ("page.reload: net::ERR_ABORTED; maybe frame was detached?"), so reload only once the browser stands on the
  // page's own entry again.
  await expect.poll(() => onSheetEntry(page), { message: 'the closed sheet\'s history entry is stepped back over' })
    .toBe(false);
  await page.reload();
  const testButton = page.getByRole('button', { name: 'Sign in with Google (test)' });
  const nav = page.locator('.app-layout__nav');
  await expect(testButton.or(nav).first()).toBeVisible();
  if (await testButton.isVisible()) await testButton.click();
  await expect(nav).toBeVisible();
  await expect(page.getByRole('main').getByRole('heading', { level: 1 }).first()).toBeVisible();
};

// ---- the touch sizes, measured --------------------------------------------------------------------------------

for (const [name, size, wide] of [['phone 375x812', PHONE, false], ['laptop 1440x900', LAPTOP, true]] as const) {
  test(`touch sizes measured on a ${name} in English and Hindi: every listed control is ${wide ? 44 : 48} px or taller`, async ({ page }) => {
    test.setTimeout(240_000);
    const min = wide ? 44 : 48;
    const TITLE = `Invented touch size writ ${size.width}`;
    await page.setViewportSize(size);
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    await showDrafts(page);

    // The draft, made through the real form, opening on Brief.
    const titleBox = page.getByRole('textbox', { name: 'Case title' });
    await expect(titleBox.or(page.getByRole('button', { name: '+ New draft' })).first()).toBeVisible();
    if (!(await titleBox.isVisible())) await page.getByRole('button', { name: '+ New draft' }).click();
    if (wide) {
      await expect(page.locator('.fold__button:visible').first()).toBeVisible();
      expectAtLeast(await heightsOf(page, '.fold__button'), min, `${name} English: the New draft form's fold head`);
    }
    await titleBox.fill(TITLE);
    await page.getByRole('button', { name: 'Create and open draft' }).click();
    await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');

    // Brief, in English: the header More and a Brief fold head.
    await measureBrief(page, min, `${name} English`, wide);

    // A drafted section, so the basis select, an empty section's Draft action, the next-section button and the
    // Check and download disclosure links are on screen.
    await addParty(page, NAME_A);
    await sendMatter(page);
    await addAuthority(page);
    await draftFacts(page);
    await measureDraft(page, min, `${name} English`, wide);
    await measureExport(page, min, `${name} English`);

    // Due and Drafts, in English.
    await measureDue(page, min, `${name} English`);
    await measureDrafts(page, min, `${name} English`);

    // Hindi: the same screens, the same draft, measured again.
    await goHindi(page);
    await measureDue(page, min, `${name} Hindi`);
    await measureDrafts(page, min, `${name} Hindi`);

    // Back into the draft: it resumes on Draft, where the paper's controls are measured.
    await page.getByRole('button', { name: TITLE, exact: true }).click();
    await expect(page.locator('.draft-header')).toBeVisible();
    const draftTab = page.getByRole('tab', { name: 'मसौदा', exact: true });
    if (await draftTab.isVisible().catch(() => false)) await draftTab.click();
    await measureDraft(page, min, `${name} Hindi`, wide);
    await measureExport(page, min, `${name} Hindi`);
    await page.getByRole('tab', { name: 'सार', exact: true }).click();
    await measureBrief(page, min, `${name} Hindi`, wide);
  });
}

// ---- the phone Due row at 375 px --------------------------------------------------------------------------------

const LONG_EN = `Invented petition challenging the impugned order and asking for a stay ${'X'.repeat(48)}`;
const LONG_HI = `श्रीमती रुक्मिणी देवी पत्नी स्वर्गीय रामनाथ प्रसाद श्रीवास्तव की याचिका ${'क'.repeat(36)}`;

/** Every Due row's bounds and its title and date block, as getBoundingClientRect reports them. */
const dueBounds = (page: Page): Promise<{
  scrollWidth: number; innerWidth: number;
  rows: { left: number; right: number; titleRight: number; whenRight: number | null; whenLeft: number | null }[];
}> => page.evaluate(`(() => {
  return {
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    rows: Array.from(document.querySelectorAll('li.due-row')).map((li) => {
      const row = li.getBoundingClientRect();
      const title = li.querySelector('.title-link');
      const when = li.querySelector('.due-row__when');
      const titleBox = title === null ? row : title.getBoundingClientRect();
      const whenBox = when === null ? null : when.getBoundingClientRect();
      return {
        left: row.left, right: row.right,
        titleRight: titleBox.right,
        whenRight: whenBox === null ? null : whenBox.right,
        whenLeft: whenBox === null ? null : whenBox.left,
      };
    }),
  };
})()`) as Promise<{
  scrollWidth: number; innerWidth: number;
  rows: { left: number; right: number; titleRight: number; whenRight: number | null; whenLeft: number | null }[];
}>;

const expectDueRowsInside = async (page: Page, label: string): Promise<void> => {
  const found = await dueBounds(page);
  // The document itself is exactly the phone's width: nothing widens it.
  expect(found.scrollWidth, `${label}: document scrollWidth`).toBe(375);
  expect(found.rows.length, `${label}: rows measured`).toBeGreaterThanOrEqual(2);
  for (const row of found.rows) {
    expect(row.left, `${label}: row left edge`).toBeGreaterThanOrEqual(-0.5);
    expect(row.right, `${label}: row right edge`).toBeLessThanOrEqual(375.5);
    expect(row.titleRight, `${label}: title right edge`).toBeLessThanOrEqual(375.5);
    if (row.whenRight !== null) {
      expect(row.whenRight, `${label}: date block right edge`).toBeLessThanOrEqual(375.5);
      expect(row.whenLeft ?? 0, `${label}: date block left edge`).toBeGreaterThanOrEqual(-0.5);
    }
  }
  // The dated row really drew its date block, so the restored max-width was measured.
  expect(found.rows.some((row) => row.whenRight !== null), `${label}: a date block is drawn`).toBe(true);
};

test('phone 375x812 Due row: a long English title and long Hindi words keep scrollWidth at 375 and every row inside', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize(PHONE);
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);

  for (const title of [LONG_EN, LONG_HI]) {
    const titleBox = page.getByRole('textbox', { name: 'Case title' });
    await expect(titleBox.or(page.getByRole('button', { name: '+ New draft' })).first()).toBeVisible();
    if (!(await titleBox.isVisible())) await page.getByRole('button', { name: '+ New draft' }).click();
    await titleBox.fill(title);
    await page.getByRole('button', { name: 'Create and open draft' }).click();
    await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
    await page.locator('.draft-header__back').click();
    await expect(page.getByRole('heading', { name: 'Drafts', exact: true, level: 1 })).toBeVisible();
  }

  await navTo(page, 0);
  await expect(page.locator('li.due-row')).toHaveCount(2);
  // Give the long Hindi-title draft a due date, so its row draws the date block the restored max-width holds in.
  const hindiRow = page.locator('li.due-row').filter({ has: page.getByRole('button', { name: LONG_HI, exact: true }) });
  await hindiRow.locator('.due-row__date-link').click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await sheet.getByLabel('Due date', { exact: true }).fill(indianDay(4));
  await expect(sheet.getByRole('status')).toHaveText('Saved');
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();

  await expectDueRowsInside(page, 'English UI');

  // Hindi UI: the same two rows, the longer Hindi date words and placeholders.
  await goHindi(page);
  await navTo(page, 0);
  await expect(page.locator('li.due-row')).toHaveCount(2);
  await expectDueRowsInside(page, 'Hindi UI');
});
