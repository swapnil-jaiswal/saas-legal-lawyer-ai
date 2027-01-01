// Phone round, items 8 and 9, on a phone held upright (390 x 844, and the case header again at 360 x 780). Only the
// outside world is faked (fixtures/flow.ts); the app, its store and its screens are the real ones.
//   Item 8: inside a draft the "Arzi / Sign out" bar is not drawn; the case header's first row is a 48 px Back, an
//   18 px serif title that wraps and More, with the save status on its own line under the title (the title width fix,
//   phoneTitle.spec.ts); the four stages are four equal columns and "Download" is whole;
//   Back returns to the list the draft was opened from; Sign out is in Settings, under Account.
//   Item 9: Continue is the one resume control (no "Still open" bar on Due when it names the open draft, and the draft
//   comes back on its stage); one date line a row; no date under the Continue card; "Add date" opens the Dates form
//   in a sheet, written as it is typed (no Save step), and "Change dates" opens it on a dated row.
import { expect, test, type Page } from '@playwright/test';
import { expectNoHorizontalScroll, fakeWorld, openNewDraft, openSettings, showDrafts, signIn } from './fixtures/flow';

const TITLE = 'Invented phone case writ petition with a long title';

const goDue = async (page: Page): Promise<void> => {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Dates due', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dates due', exact: true, level: 1 })).toBeVisible();
};

interface HeaderLayout {
  barShown: boolean;
  back: { top: number; bottom: number; width: number; height: number };
  title: { top: number; bottom: number; left: number; right: number; size: string; family: string; whiteSpace: string };
  more: { top: number; bottom: number; right: number };
  saved: { top: number; left: number; right: number };
  tabs: { label: string; left: number; right: number; scrollWidth: number; clientWidth: number; labelHeight: number }[];
  strip: { left: number; right: number; scrollWidth: number; clientWidth: number };
  draftFront: string | null;
}

// Browser code is a string: the e2e programme has no DOM types (tsconfig.json), as in the other specs.
const headerLayout = (page: Page): Promise<HeaderLayout> => page.evaluate<HeaderLayout>(`(() => {
  const box = (el) => el.getBoundingClientRect();
  const bar = document.querySelector('.app-layout__header');
  const back = box(document.querySelector('.draft-header__back'));
  const titleEl = document.querySelector('.draft-header__title');
  const title = box(titleEl);
  const style = getComputedStyle(titleEl);
  // The tools give their parts to the header's grid on a phone (display: contents), so More and the save words are
  // measured each on its own.
  const more = box(document.querySelector('.draft-header__more > button'));
  const savedEl = document.querySelector('.draft-header__saved');
  const saved = box(savedEl.firstElementChild ?? savedEl);
  const strip = document.querySelector('.stage-stepper');
  const tabs = Array.from(strip.querySelectorAll('[role="tab"]')).map((tab) => {
    const label = tab.querySelector('.stage-stepper__label');
    const shown = getComputedStyle(label, '::before').content;
    return {
      label: shown && shown !== 'none' && shown !== 'normal' ? shown.replace(/^"|"$/g, '') : label.textContent,
      left: box(tab).left, right: box(tab).right, scrollWidth: tab.scrollWidth, clientWidth: tab.clientWidth,
      labelHeight: box(label).height,
    };
  });
  return {
    barShown: bar !== null && bar.getClientRects().length > 0,
    back: { top: back.top, bottom: back.bottom, width: back.width, height: back.height },
    title: { top: title.top, bottom: title.bottom, left: title.left, right: title.right, size: style.fontSize,
      family: style.fontFamily, whiteSpace: style.whiteSpace },
    more: { top: more.top, bottom: more.bottom, right: more.right },
    saved: { top: saved.top, left: saved.left, right: saved.right },
    tabs,
    strip: { left: box(strip).left, right: box(strip).right, scrollWidth: strip.scrollWidth, clientWidth: strip.clientWidth },
    draftFront: document.body.getAttribute('data-draft-front'),
  };
})()`);

for (const size of [{ width: 390, height: 844 }, { width: 360, height: 780 }] as const) {
  test(`item 8: the case header's first row holds Back, title and More, and the four stages fit at ${size.width}x${size.height}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(size);
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    await openNewDraft(page, TITLE);

    const layout = await headerLayout(page);
    expect(layout.barShown, 'no "Arzi / Sign out" bar inside a draft').toBe(false);
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeHidden();
    expect(layout.draftFront).toBe('on');
    // A 48 px Back.
    expect(layout.back.width).toBeGreaterThanOrEqual(48);
    expect(layout.back.height).toBeGreaterThanOrEqual(48);
    // The title: 18 px serif, wrapping between words, at most two lines (the title width fix).
    expect(layout.title.size).toBe('18px');
    expect(layout.title.family.toLowerCase()).toMatch(/serif/);
    expect(layout.title.family.toLowerCase()).not.toMatch(/^(system-ui|-apple-system|inter|arial)/);
    expect(layout.title.whiteSpace).toBe('normal');
    // One row: Back, title and More start on the same band, left to right (title width fix: the save status moved
    // from that row to its own line under the title, so the title gets the width; phoneTitle.spec.ts measures it).
    expect(layout.title.top).toBeLessThan(layout.back.bottom);
    expect(layout.more.top).toBeLessThan(layout.back.bottom);
    expect(layout.title.right).toBeLessThanOrEqual(size.width);
    expect(layout.more.right).toBeLessThanOrEqual(size.width);
    expect(layout.saved.top).toBeGreaterThanOrEqual(layout.title.bottom - 1);
    expect(Math.abs(layout.saved.left - layout.title.left)).toBeLessThan(2);
    expect(layout.saved.right).toBeLessThanOrEqual(size.width);
    await expect(page.getByRole('button', { name: 'More' })).toBeVisible();
    // Four equal columns inside the strip: none cut, none scrolled, "Download" whole.
    expect(layout.tabs).toHaveLength(4);
    expect(layout.strip.scrollWidth).toBeLessThanOrEqual(layout.strip.clientWidth);
    const widths = layout.tabs.map((tab) => tab.right - tab.left);
    for (const tab of layout.tabs) {
      expect(tab.left, `${tab.label} starts inside the strip`).toBeGreaterThanOrEqual(layout.strip.left - 0.5);
      expect(tab.right, `${tab.label} ends inside the strip`).toBeLessThanOrEqual(layout.strip.right + 0.5);
      expect(tab.scrollWidth, `${tab.label} is not cut`).toBeLessThanOrEqual(tab.clientWidth);
      expect(Math.abs(tab.right - tab.left - widths[0]!)).toBeLessThan(1);
    }
    expect(layout.tabs.map((tab) => tab.label)).toEqual(['Brief', 'Draft', 'Authorities', 'Download']);
    // Every stage name on one line at normal text size: no word broken to fit its column.
    for (const tab of layout.tabs) expect(tab.labelHeight, `${tab.label} on one line`).toBe(layout.tabs[0]!.labelHeight);
    await expectNoHorizontalScroll(page, size.width, 'draft header');

    // A draft made with New draft goes back to Drafts; the bar is back with it.
    await page.getByRole('button', { name: 'Back to drafts' }).click();
    await expect(page.getByRole('heading', { name: 'Drafts', exact: true, level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    // No draft in front: the mark reads "off" (it is only removed when the app unmounts).
    expect(await page.evaluate<string | null>(`document.body.getAttribute('data-draft-front')`)).toBe('off');

    // At 200% text the case header still never widens the page: the names break inside their columns.
    await page.getByRole('button', { name: TITLE, exact: true }).click();
    await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
    await page.evaluate(`(() => {
      const all = Array.from(document.querySelectorAll('html, body, body *'));
      const sizes = all.map((el) => parseFloat(getComputedStyle(el).fontSize));
      all.forEach((el, i) => { el.style.setProperty('font-size', String(sizes[i] * 2) + 'px', 'important'); });
    })()`);
    await expectNoHorizontalScroll(page, size.width, 'draft header at 200% text');
  });
}

test('item 8: Back returns to Due from a draft opened on Due, and Sign out is in Settings, Account', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, TITLE);
  await page.getByRole('button', { name: 'Back to drafts' }).click();

  await goDue(page);
  await page.getByRole('main').getByRole('button', { name: TITLE, exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Back to Dates due' }).click();
  await expect(page.getByRole('heading', { name: 'Dates due', exact: true, level: 1 })).toBeVisible();

  await openSettings(page);
  const account = page.locator('section.settings-account');
  await expect(account.getByRole('heading', { name: 'Account' })).toBeVisible();
  const signOut = account.getByRole('button', { name: 'Sign out' });
  await expect(signOut).toBeVisible();
  const box = await signOut.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
  await expectNoHorizontalScroll(page, 390, 'settings');
});

// The day `days` from today in India, as YYYY-MM-DD: the app counts days on the clock in India.
const indianDay = (days: number): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(Date.now() + days * 24 * 60 * 60 * 1000));

test('item 9: one resume control, one date line a row, no date on the card, and Add date in a sheet', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, TITLE);
  await page.getByRole('button', { name: 'Back to drafts' }).click();

  // Add date opens the Dates form the Drafts list has, as a sheet. Review 15 (changed on purpose): there is no Save
  // step; each change is written as it is made, so the system Back and Close lose nothing.
  await goDue(page);
  const noDate = page.locator('section').filter({ has: page.getByRole('heading', { name: 'No date set' }) });
  await noDate.getByRole('button', { name: 'Add date' }).click();
  const sheet = page.getByRole('dialog', { name: `Dates: ${TITLE}` });
  await expect(sheet).toBeVisible();
  for (const label of ['Status', 'Due date', 'Urgent', 'Next date', 'Note']) {
    await expect(sheet.getByLabel(label, { exact: true })).toBeVisible();
  }
  await expect(sheet.getByRole('button', { name: 'Save dates' })).toHaveCount(0);
  await sheet.getByLabel('Due date', { exact: true }).fill(indianDay(4));
  await sheet.getByLabel('Next date', { exact: true }).fill(indianDay(9));
  await sheet.getByLabel('Note', { exact: true }).fill('Invented order note');
  await expect(sheet.getByRole('status')).toHaveText('Saved');
  // The sheet stays open while dates are written into it; the system Back closes it and keeps every word.
  await expect(sheet).toBeVisible();
  await page.evaluate<void>('void window.history.back()');
  await expect(sheet).toBeHidden();

  // One date line, then the hearing on its own line; the card above says no date.
  const row = page.locator('li.due-row').filter({ has: page.getByRole('button', { name: TITLE, exact: true }) });
  await expect(row.locator('.due-row__date')).toHaveText(/^Work due \d{1,2} [A-Z][a-z]+ \d{4} · in 4 days$/);
  await expect(row.locator('.due-row__hearing')).toHaveText(/^Next court date: \d{1,2} [A-Z][a-z]+ \d{4}$/);
  await expect(row.locator('.due-row__date')).toHaveCount(1);
  // The dated row offers Change dates: the same sheet, with what was typed before Back.
  await row.getByRole('button', { name: 'Change dates' }).click();
  await expect(sheet.getByLabel('Note', { exact: true })).toHaveValue('Invented order note');
  await expect(sheet.getByLabel('Due date', { exact: true })).toHaveValue(indianDay(4));
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  const card = page.locator('.continue-card');
  await expect(card.getByRole('button', { name: 'Continue · Brief' })).toBeVisible();
  // Review 20: the card names the draft Continue opens; its long title wraps inside the card at phone width.
  await expect(card.getByText(TITLE, { exact: true })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Continue · Brief' })).toHaveAccessibleDescription(TITLE);
  expect(await card.innerText()).not.toMatch(/\d{4}|January|February|March|April|May|June|July|August|September|October|November|December/);
  await expectNoHorizontalScroll(page, 390, 'due');

  // The Continue card opens the place its next-step line names and its button names that stage (4bee2263e): this new
  // draft's line asks for the order first, on Brief, so Continue names Brief even when the draft was left on Draft.
  // When it names the open draft, it is the one way back, and its Back returns to Due.
  await card.getByRole('button', { name: 'Continue · Brief' }).click();
  await page.getByRole('tab', { name: 'Draft', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Draft', exact: true })).toHaveAttribute('aria-selected', 'true');
  await goDue(page);
  await expect(page.getByText(`Still open: ${TITLE}`)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Back to the draft' })).toBeHidden();
  await expect(page.locator('.continue-card').getByRole('button', { name: 'Continue · Brief' })).toBeVisible();
  await expect(page.locator('.continue-card').getByRole('button', { name: 'Continue · Draft' })).toHaveCount(0);
  await page.locator('.continue-card').getByRole('button', { name: 'Continue · Brief' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');

  // The draft's own Due row still opens it on the stage it was last on, Draft, not on Brief.
  await page.getByRole('tab', { name: 'Draft', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Draft', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Back to Dates due' }).click();
  await expect(page.getByRole('heading', { name: 'Dates due', exact: true, level: 1 })).toBeVisible();
  await row.getByRole('button', { name: TITLE, exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Draft', exact: true })).toHaveAttribute('aria-selected', 'true');

  // Closed, then Continue again: it opens the place its line names, Brief, and Back returns to Due.
  await page.getByRole('button', { name: 'Back to Dates due' }).click();
  await expect(page.getByRole('heading', { name: 'Dates due', exact: true, level: 1 })).toBeVisible();
  await page.locator('.continue-card').getByRole('button', { name: 'Continue · Brief' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Back to Dates due' }).click();
  await expect(page.getByRole('heading', { name: 'Dates due', exact: true, level: 1 })).toBeVisible();
  await showDrafts(page);
});
