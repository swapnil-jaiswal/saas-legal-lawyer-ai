// End-to-end: the case diary of one draft, on the real screens and with the real store. Only the outside world is
// faked (fixtures/flow.ts): Google, the relay and every off-origin request. Stream S4A.
//
// What this file adds to the other specs:
//   1. the panel of the Entry tab is closed when a draft opens, then opens on a press;
//   2. an entry is added, typed into, kept across a tab change and a reload of the page;
//   3. the entry's words never reach the relay: no request leaves with the order note in it;
//   4. the tracker shows the matter once, with the diary's next date as its next date.
//
// Every name is invented and the only email is advocate@example.com, assembled in the fixtures. Labels come from the
// real screens: "Menu", "Drafts", "Title", "Create and open draft", the workspace tabs, "Case diary", "Add an entry",
// "Date of hearing", "Order in short", "Next date", "Delete" and the tracker column "Next date".
//
// Run it on port 5327:   ARZI_WEB_PORT=5327 npx playwright test e2e/diary.spec.ts --trace off --workers=1
import { expect, test, type Page } from '@playwright/test';
import { fakeWorld, openNewDraft, openStep, openTab, reopenDraft, showDrafts, signIn, type World } from './fixtures/flow';

const TITLE = 'Invented diary matter';
const HEARING = '2026-04-02';
const NOTE = 'Invented order, matter adjourned.';
const NEXT = '2026-05-20';

const fakeWorldAndOpen = async (page: Page): Promise<World> => {
  const world = await fakeWorld(page);
  await page.goto('/');
  return world;
};

const openDiary = async (page: Page): Promise<void> => {
  await openTab(page, 'Entry');
  // Stage 6: the diary panel lives in the Hearing diary step of the Brief.
  await openStep(page, 'Hearing diary');
  // The panel keeps its own open state while the draft stays mounted: open it only when it is closed.
  const toggle = page.getByRole('button', { name: 'Case diary', exact: true });
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await expect(page.getByRole('list', { name: 'Case diary entries' })).toBeVisible();
};

test('the diary of a draft stays with the draft and never reaches the relay', async ({ page }) => {
  const world = await fakeWorldAndOpen(page);
  await signIn(page);
  await openNewDraft(page, TITLE);

  // Closed by default: the diary step looks exactly as it did before this feature.
  await openTab(page, 'Entry');
  await openStep(page, 'Hearing diary');
  const toggle = page.getByRole('button', { name: 'Case diary', exact: true });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('list', { name: 'Case diary entries' })).toHaveCount(0);

  await openDiary(page);
  await page.getByRole('button', { name: 'Add an entry', exact: true }).click();
  const rows = page.getByRole('list', { name: 'Case diary entries' }).getByRole('listitem');
  await expect(rows).toHaveCount(1);
  await rows.last().getByLabel('Date of hearing').fill(HEARING);
  await rows.last().getByLabel('Order in short').fill(NOTE);
  await rows.last().getByLabel('Next date').fill(NEXT);
  await rows.last().getByLabel('What is to be done').fill('Invented next step.');

  // The panel is not a form of its own: the draft's own autosave keeps what was typed. Leaving the tab and coming
  // back reads it from the stored body.
  await openTab(page, 'Draft');
  await openDiary(page);
  await expect(rows.last().getByLabel('Order in short')).toHaveValue(NOTE);
  await expect(rows.last().getByLabel('Next date')).toHaveValue(NEXT);

  // A reload reads the same body from the store, so the entries are stored and not only on the screen. The session is
  // not persisted, so the page comes back on the sign-in screen: sign in again, as e2e/matter.spec.ts does.
  await page.reload();
  await signIn(page);
  await reopenDraft(page, TITLE);
  await openDiary(page);
  await expect(page.getByRole('list', { name: 'Case diary entries' }).getByRole('listitem').last()
    .getByLabel('Order in short')).toHaveValue(NOTE);

  // The tracker names the matter once and shows the diary's next date in its own column.
  await showDrafts(page);
  await page.getByRole('button', { name: 'Tracker', exact: true }).click();
  const tracked = page.getByRole('row', { name: new RegExp(TITLE) });
  await expect(tracked).toHaveCount(1);
  // The Due column shows the earlier of the due date and the next date, so the row holds the same day twice: only the
  // Next date cell is the one this test names.
  await expect(tracked.getByRole('cell', { name: NEXT, exact: true })).toBeVisible();

  // Nothing that left the browser carried the order note or the next step: the entries are client facts.
  for (const request of world.sent) {
    expect(request.body).not.toContain(NOTE);
    expect(request.body).not.toContain('Invented next step.');
  }
  expect(world.escaped).toEqual([]);
});

test('a next date shows in the tracker at once when the draft is left through the menu', async ({ page }) => {
  const world = await fakeWorldAndOpen(page);
  await signIn(page);
  await openNewDraft(page, TITLE);
  await openDiary(page);
  await page.getByRole('button', { name: 'Add an entry', exact: true }).click();
  const row = page.getByRole('list', { name: 'Case diary entries' }).getByRole('listitem').last();
  await row.getByLabel('Date of hearing').fill(HEARING);
  await row.getByLabel('Next date').fill(NEXT);

  // Straight to the list, without the draft's own button back and without waiting for the save: the draft stays open
  // behind the list and the list follows what it stores.
  await page.getByRole('navigation').getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByRole('button', { name: 'Tracker', exact: true }).click();
  const tracked = page.getByRole('row', { name: new RegExp(TITLE) });
  await expect(tracked).toHaveCount(1);
  await expect(tracked.getByRole('cell', { name: NEXT, exact: true }).first()).toBeVisible();
  expect(world.escaped).toEqual([]);
});

// The last changed entry stands first among those of its date. The rows wait with that until the cursor leaves the
// list, since in a real browser a moved box can lose the cursor; every key is pressed one by one here.
test('typing in an entry whose date others share keeps every word and the cursor', async ({ page }) => {
  await fakeWorldAndOpen(page);
  await signIn(page);
  await openNewDraft(page, TITLE);
  await openDiary(page);
  const list = page.getByRole('list', { name: 'Case diary entries' });
  const rows = list.getByRole('listitem');
  for (const count of [1, 2, 3]) {
    await page.getByRole('button', { name: 'Add an entry', exact: true }).click();
    await expect(rows).toHaveCount(count);
  }
  // The rows keep their places while the cursor is in the list, so the three dates are filled from the top down.
  const dates = list.getByLabel('Date of hearing');
  for (const at of [0, 1, 2]) {
    await dates.nth(at).fill(HEARING);
    await expect(dates.nth(at)).toHaveValue(HEARING);
  }
  await page.getByRole('button', { name: 'Case diary', exact: true }).focus();
  for (const words of ['First invented order.', 'Second invented order.', 'Third invented order.']) {
    await rows.last().getByLabel('Order in short').click();
    await page.keyboard.type(words, { delay: 15 });
    await expect(rows.last().getByLabel('Order in short')).toHaveValue(words);
    await expect(rows.last().getByLabel('Order in short')).toBeFocused();
    await page.getByRole('button', { name: 'Case diary', exact: true }).focus();
    await expect(rows.first().getByLabel('Order in short')).toHaveValue(words);
  }
  await expect(rows.nth(1).getByLabel('Order in short')).toHaveValue('Second invented order.');
  await expect(rows.last().getByLabel('Order in short')).toHaveValue('First invented order.');
});

test('a hearing date typed key by key is stored as typed, and a deleted entry comes back', async ({ page }) => {
  await fakeWorldAndOpen(page);
  await signIn(page);
  await openNewDraft(page, TITLE);
  await openDiary(page);
  const list = page.getByRole('list', { name: 'Case diary entries' });
  const rows = list.getByRole('listitem');
  const dates = list.getByLabel('Date of hearing');
  const leave = () => page.getByRole('button', { name: 'Case diary', exact: true }).focus();
  for (const day of ['2026-04-20', '2026-04-10']) {
    await page.getByRole('button', { name: 'Add an entry', exact: true }).click();
    await dates.last().fill(day);
    await leave();
  }
  await expect(dates.first()).toHaveValue('2026-04-20');
  // Month, then the day in two keys: after the first one the date is 1 April, below the other entry.
  await dates.first().focus();
  await page.keyboard.type('0415', { delay: 60 });
  await expect(dates.first()).toHaveValue('2026-04-15');
  await leave();
  await expect(dates.first()).toHaveValue('2026-04-15');
  await expect(dates.last()).toHaveValue('2026-04-10');

  await rows.last().getByLabel('Order in short').fill(NOTE);
  await rows.last().getByRole('button', { name: /^Delete/ }).click();
  await expect(rows).toHaveCount(1);
  await page.getByRole('button', { name: /^Undo delete/ }).click();
  await expect(rows).toHaveCount(2);
  await expect(rows.last().getByLabel('Order in short')).toHaveValue(NOTE);
});
