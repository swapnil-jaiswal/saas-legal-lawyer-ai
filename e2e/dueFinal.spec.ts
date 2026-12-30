// Final design check, item 5 (Due), on a phone (390 x 844) and on a laptop (1440 x 900). Only the outside world is
// faked (fixtures/flow.ts); the app, its store and its screens are the real ones.
//   (a) no Urgent pill on the Continue card; the draft's own row under Due shows Urgent once;
//   (b) a row with no date, hearing or Urgent mark draws no date column; on a laptop the title comes first and the
//       date second, on a phone the date still reads first;
//   (c) "in 4 days" stays on one line (white-space: nowrap);
//   (d) "Change dates" and "Add date" are 15 px sans links, not bold serif: the title is the row's one serif link.
import { expect, test, type Page } from '@playwright/test';
import { expectNoHorizontalScroll, fakeWorld, showDrafts, signIn } from './fixtures/flow';

const BARE = 'Invented undated writ for the final check';
const DATED = 'Invented dated writ for the final check';

const indianDay = (days: number): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(Date.now() + days * 24 * 60 * 60 * 1000));

const goDue = async (page: Page): Promise<void> => {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Dates due', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dates due', exact: true, level: 1 })).toBeVisible();
};

/** Creates one draft from the Drafts screen and returns to the list. */
const makeDraft = async (page: Page, title: string): Promise<void> => {
  const titleBox = page.getByRole('textbox', { name: 'Case title' });
  // Once a draft exists the new-draft form folds behind "+ New draft".
  // Wait until the Drafts view has settled: an instant isVisible() can see it still loading.
  await expect(titleBox.or(page.getByRole('button', { name: '+ New draft' })).first()).toBeVisible();
  if (!(await titleBox.isVisible())) await page.getByRole('button', { name: '+ New draft' }).click();
  await titleBox.fill(title);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Back to drafts' }).click();
  await expect(page.getByRole('heading', { name: 'Drafts', exact: true, level: 1 })).toBeVisible();
};

/** Signs in, makes one undated and one dated (Urgent) draft, writes the dates from the Due row's sheet, and leaves Due. */
const setUpDue = async (page: Page, width: number, height: number): Promise<void> => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width, height });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);
  await makeDraft(page, BARE);
  await makeDraft(page, DATED);
  await goDue(page);

  // Before any date is written neither row has a date column: no blank band sits above or before its title.
  await expect(page.locator('li.due-row')).toHaveCount(2);
  await expect(page.locator('li.due-row .due-row__when')).toHaveCount(0);

  const row = page.locator('li.due-row').filter({ has: page.getByRole('button', { name: DATED, exact: true }) });
  await row.getByRole('button', { name: 'Add date' }).click();
  const sheet = page.getByRole('dialog', { name: `Dates: ${DATED}` });
  await expect(sheet).toBeVisible();
  await sheet.getByLabel('Due date', { exact: true }).fill(indianDay(4));
  await sheet.getByLabel('Urgent', { exact: true }).check();
  await expect(sheet.getByRole('status')).toHaveText('Saved');
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible();
};

/** What the browser computes for the row's date line and its two links, in CSS px. */
const rowStyles = (page: Page, title: string): Promise<{
  relativeText: string; relativeWhiteSpace: string; relativeHeight: number;
  dateLink: { size: string; weight: string; family: string; height: number };
  titleLink: { size: string; weight: string; family: string };
}> => page.evaluate(`((title) => {
  const rows = Array.from(document.querySelectorAll('li.due-row'));
  const li = rows.find((row) => Array.from(row.querySelectorAll('button'))
    .some((b) => b.classList.contains('title-link') && b.textContent.trim() === title));
  const relative = li.querySelector('.due-row__relative');
  const link = li.querySelector('.due-row__date-link');
  const titleLink = li.querySelector('.title-link');
  const relStyle = getComputedStyle(relative);
  const linkStyle = getComputedStyle(link);
  const titleStyle = getComputedStyle(titleLink);
  return {
    relativeText: (relative.textContent || '').trim(),
    relativeWhiteSpace: relStyle.whiteSpace,
    relativeHeight: relative.getBoundingClientRect().height,
    dateLink: {
      size: linkStyle.fontSize, weight: linkStyle.fontWeight, family: linkStyle.fontFamily,
      height: link.getBoundingClientRect().height,
    },
    titleLink: { size: titleStyle.fontSize, weight: titleStyle.fontWeight, family: titleStyle.fontFamily },
  };
})(${JSON.stringify(title)})`) as Promise<{
  relativeText: string; relativeWhiteSpace: string; relativeHeight: number;
  dateLink: { size: string; weight: string; family: string; height: number };
  titleLink: { size: string; weight: string; family: string };
}>;

/** Where the date block and the title sit in the dated row, and where the title sits in the bare row. */
const rowGeometry = (page: Page): Promise<{
  datedTitle: { left: number; top: number }; datedWhen: { left: number; top: number };
  dated: { left: number; right: number; top: number };
  bareTitle: { left: number; top: number }; bare: { left: number; right: number; top: number };
}> => page.evaluate(`(() => {
  const rows = Array.from(document.querySelectorAll('li.due-row'));
  const rowOf = (title) => rows.find((li) => Array.from(li.querySelectorAll('button'))
    .some((b) => b.classList.contains('title-link') && b.textContent.trim() === title));
  const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top }; };
  const dated = rowOf(${JSON.stringify(DATED)});
  const bare = rowOf(${JSON.stringify(BARE)});
  const datedTitle = box(dated.querySelector('.title-link'));
  const datedWhen = box(dated.querySelector('.due-row__when'));
  const bareTitle = box(bare.querySelector('.title-link'));
  return {
    datedTitle: { left: datedTitle.left, top: datedTitle.top },
    datedWhen: { left: datedWhen.left, top: datedWhen.top },
    dated: box(dated),
    bareTitle: { left: bareTitle.left, top: bareTitle.top },
    bare: box(bare),
  };
})()`) as Promise<{
  datedTitle: { left: number; top: number }; datedWhen: { left: number; top: number };
  dated: { left: number; right: number; top: number };
  bareTitle: { left: number; top: number }; bare: { left: number; right: number; top: number };
}>;

const sharedChecks = async (page: Page, title: string): Promise<void> => {
  // (a) No Urgent pill on the Continue card; the draft's own row carries it once, in red with its word.
  const card = page.locator('.continue-card');
  // The card names the draft on its own line and the button says the stage it opens on, described by that title.
  await expect(card.locator('.continue-card__title')).toHaveText(DATED);
  await expect(card.getByRole('button', { name: /^Continue · / })).toHaveAccessibleDescription(DATED);
  await expect(card.locator('.continue-card__urgent')).toHaveCount(0);
  expect(await card.innerText()).not.toContain('Urgent');
  const datedRow = page.locator('li.due-row').filter({ has: page.getByRole('button', { name: DATED, exact: true }) });
  await expect(datedRow.locator('.due-row__when .badge--danger')).toHaveText('Urgent');
  await expect(datedRow.locator('.due-row__when .badge--danger')).toHaveClass(/badge--danger/);

  // (b) The undated row draws no date column at all.
  const bareRow = page.locator('li.due-row').filter({ has: page.getByRole('button', { name: BARE, exact: true }) });
  await expect(bareRow.locator('.due-row__when')).toHaveCount(0);

  // (c) The relative phrase is one nowrap span on one line, never "in 4 / days".
  const styles = await rowStyles(page, title);
  expect(styles.relativeText).toBe('in 4 days');
  expect(styles.relativeWhiteSpace).toBe('nowrap');
  expect(styles.relativeHeight, 'the relative phrase is one line').toBeLessThan(30);

  // (d) Date links are 15 px sans, weight 400, with a 44 px target; the title stays the bold serif link.
  expect(styles.dateLink.size).toBe('15px');
  expect(styles.dateLink.weight).toBe('400');
  expect(styles.dateLink.family.toLowerCase()).toContain('arzi sans');
  expect(styles.dateLink.family.toLowerCase()).not.toContain('arzi serif');
  expect(styles.dateLink.height).toBeGreaterThanOrEqual(44);
  expect(styles.titleLink.size).toBe('18px');
  expect(styles.titleLink.weight).toBe('600');
  expect(styles.titleLink.family.toLowerCase()).toContain('arzi serif');
};

test('item 5 on a phone (390x844): no pill on the card, no empty date column, nowrap phrase, sans date links', async ({ page }) => {
  await setUpDue(page, 390, 844);
  await sharedChecks(page, DATED);

  const g = await rowGeometry(page);
  // On a phone the date still reads first: the date block sits above the title, and the undated row's title starts at
  // the top of its row (no blank band over it).
  expect(g.datedWhen.top).toBeLessThan(g.datedTitle.top);
  expect(g.bareTitle.top - g.bare.top).toBeLessThanOrEqual(24);
  expect(Math.abs(g.bareTitle.left - g.bare.left)).toBeLessThanOrEqual(20);
  await expectNoHorizontalScroll(page, 390, 'due phone');
});

test('item 5 on a laptop (1440x900): title first and date second, no empty column, no pill on the card', async ({ page }) => {
  await setUpDue(page, 1440, 900);
  await sharedChecks(page, DATED);

  const g = await rowGeometry(page);
  // On a laptop the title comes first (left) and the date second (right), at the card's left edge.
  expect(g.datedTitle.left).toBeLessThan(g.datedWhen.left);
  expect(g.datedTitle.left - g.dated.left).toBeLessThanOrEqual(24);
  expect(g.datedWhen.left).toBeGreaterThan(g.dated.left + 100);
  // The undated row has no blank left half: its title starts at the card's left edge, not mid-screen.
  expect(g.bareTitle.left - g.bare.left).toBeLessThanOrEqual(24);
  await expectNoHorizontalScroll(page, 1440, 'due laptop');
});

test('Sol 2: at 720 px a long title and its date stay side by side, and an undated row fills the width', async ({ page }) => {
  test.setTimeout(150_000);
  const LONG = 'Application to set aside the dismissal and restore the civil appeal';
  const NODATE = 'Invented undated writ for the 720 check';
  await page.setViewportSize({ width: 720, height: 900 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);
  await makeDraft(page, LONG);
  await makeDraft(page, NODATE);
  await goDue(page);
  const row = page.locator('li.due-row').filter({ has: page.getByRole('button', { name: LONG, exact: true }) });
  await row.getByRole('button', { name: 'Add date' }).click();
  const sheet = page.getByRole('dialog', { name: `Dates: ${LONG}` });
  await sheet.getByLabel('Due date', { exact: true }).fill(indianDay(4));
  await expect(sheet.getByRole('status')).toHaveText('Saved');
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  const g = await page.evaluate(`((longTitle, noDateTitle) => {
    const rows = Array.from(document.querySelectorAll('li.due-row'));
    const rowOf = (title) => rows.find((li) => Array.from(li.querySelectorAll('button'))
      .some((b) => b.classList.contains('title-link') && b.textContent.trim() === title));
    const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, width: r.width }; };
    const dated = rowOf(longTitle);
    const bare = rowOf(noDateTitle);
    const title = dated.querySelector('.title-link');
    const when = dated.querySelector('.due-row__when');
    const matter = dated.querySelector('.due-row__matter');
    const bareMatter = bare.querySelector('.due-row__matter');
    return {
      dated: box(dated), title: box(title), when: box(when), matter: box(matter),
      bare: box(bare), bareMatter: box(bareMatter),
    };
  })(${JSON.stringify(LONG)}, ${JSON.stringify(NODATE)})`) as unknown as {
    dated: { left: number; right: number; top: number; width: number };
    title: { left: number; right: number; top: number; width: number };
    when: { left: number; right: number; top: number; width: number };
    matter: { left: number; right: number; top: number; width: number };
    bare: { left: number; right: number; top: number; width: number };
    bareMatter: { left: number; right: number; top: number; width: number };
  };
  // Same line: the date's top sits with the title's top (not 74 px below it), and to its right.
  expect(Math.abs(g.when.top - g.title.top)).toBeLessThanOrEqual(8);
  expect(g.when.left).toBeGreaterThan(g.title.left + 100);
  expect(g.title.right).toBeLessThanOrEqual(g.when.left + 1);
  expect(g.when.width).toBeLessThanOrEqual(g.dated.width * 0.45);
  // The date fits inside the row, and the row keeps the title to the left.
  expect(g.when.right).toBeLessThanOrEqual(g.dated.right + 1);
  expect(g.title.width).toBeGreaterThan(200);
  // The undated row has no date column, so its matter takes the row's whole inner width.
  expect(g.bareMatter.width).toBeGreaterThan(g.bare.width - 40);
  await expectNoHorizontalScroll(page, 720, 'due 720');
});
