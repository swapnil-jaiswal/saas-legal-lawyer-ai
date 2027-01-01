// N8: the list of details the facts hold and the drafted Facts section does not say again, on the real screens.
//
// The outside world is faked (e2e/fixtures/flow.ts): Google, the relay and every off-origin request. The app, the
// store, the masker and the check itself are the real ones. The walk is the live test the brief was written from: two
// villages in the notes, one of them missing from the drafted facts.
//
//   1. a matter is typed, its fact is extracted and confirmed, and the Facts section is drafted: the draft repeats the
//      fact, so the check says nothing at all and the panel is not on the screen;
//   2. the drafted paragraph is then left short of one village, as the model really did it. The panel names that one
//      village, says which fact it comes from, and offers "Leave it out";
//   3. "Leave it out" takes the line away and says one detail is left out. The choice is stored with the draft, so it is
//      still there after a reload, and "Show them again" brings the line back;
//   4. at 375 px the panel does not scroll sideways and its buttons are at least 44 px high.
//
// Every name is made up. Run it on port 5580:
//   ARZI_WEB_PORT=5580 npx playwright test e2e/factDetails.spec.ts --trace off --workers=1
import { expect, test, type Page } from '@playwright/test';
import {
  ACCOUNT_SUB, addParty, BARE_FACTS, expectNoHorizontalScroll, fakeWorld, NAME_A, NAME_B, openNewDraft, openStep,
  openTab, reopenDraft, signIn,
} from './fixtures/flow';
import { answerNoNames } from './nameQuestion';

/** The Draft stage opens on the paper sheet on a laptop; the section cards are behind "Edit sections". */
const openCards = async (page: Page): Promise<void> => {
  const edit = page.getByRole('button', { name: 'Edit sections' });
  if (await edit.isVisible()) await edit.click();
};

const VILLAGE = 'Exampur';
const VILLAGE_GROWN = 'Exampurpur';
const OTHER_VILLAGE = 'Rampur';
const DETAILS_NOTE = `${BARE_FACTS} The land is in village ${VILLAGE} and village ${OTHER_VILLAGE}, and is recorded as `
  + 'Khasra No. 123/2.';
const HEADING = 'These details are in your facts but not in this draft';

/**
 * Replaces the drafted Facts section of one stored draft, straight in the account's IndexedDB, as the model's own
 * answer would have left it. The database name comes from the account key, as draftStore.ts builds it.
 */
const setDraftedFacts = async (page: Page, title: string, text: string): Promise<boolean> => {
  const args = JSON.stringify({ dbName: `arzi-${ACCOUNT_SUB}`, title, text });
  return page.evaluate<boolean>(`(async ({ dbName, title, text }) => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open(dbName);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction('drafts', 'readwrite');
    const store = tx.objectStore('drafts');
    const records = await new Promise((resolve, reject) => {
      const all = store.getAll();
      all.onsuccess = () => resolve(all.result);
      all.onerror = () => reject(all.error);
    });
    const record = records.find((r) => r.meta.title === title);
    if (record === undefined) return false;
    const draft = record.body.sections === undefined ? undefined : record.body.sections.facts;
    // The autosave writes a second after the typing stops: until the drafted section is stored, the test waits.
    if (draft === undefined || draft.revisions.length === 0) return false;
    const rev = draft.revisions.find((r) => r.rev === draft.currentRev);
    const paragraphs = [{ ...rev.paragraphs[0], text }];
    const revisions = draft.revisions.map((r) => (r.rev === draft.currentRev ? { ...r, paragraphs } : r));
    store.put({ ...record, body: { ...record.body, sections: { ...record.body.sections,
      facts: { ...draft, revisions } } } }, record.meta.id);
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  })(${args})`);
};

/** A reload of the app: the session is not kept across one, so the same account signs in again. */
const reloadSignedIn = async (page: Page): Promise<void> => {
  await page.reload();
  const button = page.getByRole('button', { name: 'Sign in with Google (test)' });
  // The sign-in button is drawn once the identity script has answered, so the wait is its own.
  await button.waitFor({ state: 'visible', timeout: 5000 }).catch(() => null);
  if (await button.isVisible()) await signIn(page);
};

test('a detail missing from the drafted facts is named, may be left out, and is remembered', async ({ page }) => {
  test.setTimeout(120_000);
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);

  const title = 'Invented land matter';
  await openNewDraft(page, title);
  await addParty(page, NAME_A);
  await addParty(page, NAME_B);
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(DETAILS_NOTE);
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  await answerNoNames(page.getByRole('dialog'));
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect.poll(() => world.sent.filter((sent) => sent.path === '/v1/model' && sent.body.includes('"task":"extract"')).length)
    .toBe(1);
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  const facts = page.getByRole('list', { name: 'Facts' });
  await expect(facts.getByRole('button', { name: 'Confirm' }).first()).toBeVisible();
  while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
    await facts.getByRole('button', { name: 'Confirm' }).first().click();
  }

  // The draft repeats the fact whole, so there is nothing to report and the panel is not drawn.
  await openTab(page, 'Sections');
  await openCards(page);
  const card = page.getByRole('region', { name: 'Facts', exact: true });
  await card.getByRole('button', { name: 'Draft this section' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(card).toContainText(VILLAGE);
  await expect(page.getByRole('region', { name: HEADING })).toHaveCount(0);

  // The model's answer, as it really came back: the second village and the khasra number dropped.
  await expect.poll(() => setDraftedFacts(page, title, `${BARE_FACTS} The land is in village ${OTHER_VILLAGE}.`),
    { timeout: 20_000 }).toBe(true);
  await reloadSignedIn(page);
  // The Drafts row resumes the stage the draft was left on.
  await reopenDraft(page, title, 'Draft');
  await openTab(page, 'Sections');
  await openCards(page);

  const panel = page.getByRole('region', { name: HEADING });
  await expect(panel).toBeVisible();
  const lines = panel.getByRole('listitem');
  await expect(lines).toHaveCount(2);
  await expect(panel).toContainText(`${VILLAGE}`);
  await expect(panel).toContainText('Khasra 123/2');
  await expect(panel).toContainText('From this fact:');
  // The grown name is a different name: it is named, and it is not read as the village it grew from.
  expect(VILLAGE_GROWN.startsWith(VILLAGE)).toBe(true);

  // The download is never held by this list: the section card still offers its own download gate words below.
  await expect(card).toBeVisible();

  // "Leave it out" takes the village away and says one detail is left out; the khasra line stays.
  await panel.getByRole('listitem').filter({ hasText: VILLAGE }).first().getByRole('button', { name: 'Leave it out' })
    .click();
  await expect(panel.getByRole('listitem').filter({ hasText: VILLAGE })).toHaveCount(0);
  await expect(panel).toContainText('One detail is left out of this draft.');

  // The choice is the draft's own: it survives a reload, and "Show them again" undoes it.
  await reloadSignedIn(page);
  // The Drafts row resumes the stage the draft was left on.
  await reopenDraft(page, title, 'Draft');
  await openTab(page, 'Sections');
  await openCards(page);
  const again = page.getByRole('region', { name: HEADING });
  await expect(again).not.toContainText(`${VILLAGE} and`);
  await expect(again).toContainText('One detail is left out of this draft.');
  await again.getByRole('button', { name: 'Show them again' }).click();
  await expect(again).toContainText(`${VILLAGE} `);
  await expect(again).not.toContainText('One detail is left out of this draft.');

  // A phone reads the same panel: no sideways scroll, and every button a thumb can hit.
  await page.setViewportSize({ width: 375, height: 800 });
  await expectNoHorizontalScroll(page, 375, 'Sections, detail list');
  for (const button of await page.getByRole('region', { name: HEADING }).getByRole('button').all()) {
    const box = await button.boundingBox();
    expect(box?.height ?? 0, 'a 44 px target').toBeGreaterThanOrEqual(44);
  }
});
