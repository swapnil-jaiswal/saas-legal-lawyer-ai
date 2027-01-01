// FX4: one paragraph id standing twice in ONE section is two copies, and a self-check frees the copy it hashed only.
//
// The draft is a real one, made on the real screens; only its Grounds section is written straight into the account's
// IndexedDB, because no screen of this app makes two paragraphs share an id (an imported or hand-edited draft does,
// which is where the finding came from). Everything after that is the app itself: the Authorities tab finds both
// plain citations, the advocate's own check is recorded for the first copy only, and the Export tab must still stop
// the download at the copy nobody checked. Before the fix the place named the section and the id alone, so the one
// record freed both texts and the download opened over a text no record had hashed.
//
// Labels are the real ones: tabs "Authorities" and "Export", "Check citations", "I checked this citation myself",
// the form's radio, "Page or paragraph", its tick and "Save my check", and the one "Download" button. The citation is
// assembled from parts, so no citation-shaped text is committed to this public repository.
import { expect, test, type Page } from '@playwright/test';
import {
  ACCOUNT_SUB, NAME_A, NAME_B, addParty, expectNoHorizontalScroll, expectNoNameSent, fakeWorld, openNewDraft,
  openTab, showDrafts, signIn,
} from './fixtures/flow';

const AT = '2026-12-13T10:00:00.000Z';
const CITE = ['(2032)', '9', 'ZQX', '13'].join(' ');
const FIRST_TEXT = `Relied on ${CITE} for the first point.`;
const SECOND_TEXT = `${CITE} was distinguished, and the appeal succeeded on that ground.`;
const GROUNDS = {
  sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'g-9', text: FIRST_TEXT, factIds: [], basis: null },
      { id: 'g-9', text: SECOND_TEXT, factIds: [], basis: null }] }],
};

/**
 * Writes one section straight into the stored draft, as an imported or hand-edited draft arrives, and says what it
 * found: 'patched' once the stored body is a whole matter, 'blank' while the draft's own save has not landed yet, and
 * 'missing' when no draft of that title is stored. The database name comes from the account key (the session's sub),
 * as draftStore.ts makes it.
 */
const setStoredSection = async (page: Page, title: string, section: unknown): Promise<string> => {
  const args = JSON.stringify({ dbName: `arzi-${ACCOUNT_SUB}`, title, section });
  return page.evaluate<string>(`(async ({ dbName, title, section }) => {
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
    if (record === undefined) { db.close(); return 'missing'; }
    if (record.body === undefined || record.body.kind === undefined) { db.close(); return 'blank'; }
    store.put({ ...record, body: { ...record.body, sections: { ...record.body.sections, grounds: section } } },
      record.meta.id);
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return 'patched';
  })(${args})`);
};

/** One check, entered in the form the screen offers and saved by its button. */
const recordCheck = async (page: Page, row: ReturnType<Page['getByRole']>): Promise<void> => {
  await row.getByRole('button', { name: 'I checked this citation myself' }).click();
  await expect(page.getByRole('heading', { name: 'Record your own check' })).toBeVisible();
  await page.getByRole('radio', { name: 'A printed report or book' }).check();
  await page.getByLabel('Page or paragraph').fill('page 14, para 9');
  await page.getByRole('checkbox', { name: /I have read this judgment myself/ }).check();
  await page.getByRole('button', { name: 'Save my check' }).click();
  await expect(page.getByRole('heading', { name: 'Record your own check' })).toHaveCount(0);
};

test('self-check: one id twice in one section, the copy nobody checked still stops the download', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 860 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  const title = 'Invented double copy writ';
  await openNewDraft(page, title);
  // A new draft's body is empty until something is entered, so the two parties are entered on the real screen first:
  // the draft is then a whole matter, and only its Grounds section is written into the store below.
  await addParty(page, NAME_A);
  await addParty(page, NAME_B);
  // The draft's own saves land a moment behind the typing, so the section is written once they have, and the draft is
  // then opened again from the store.
  await page.waitForTimeout(2000);
  expect(await setStoredSection(page, title, GROUNDS), 'the stored draft was patched').toBe('patched');
  await page.reload();
  await signIn(page);
  // The draft on its own: a stale copy may sit beside it, so the title is matched exactly.
  await showDrafts(page);
  await page.getByRole('button', { name: title, exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  // The workspace settles the draft it just opened (its own save runs once behind the open), so the tabs are clicked
  // after that pass rather than while the screen is still being rebuilt.
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);

  // The tab lists the citation once: the workspace reads one paragraph per id (matterBody.ts, allParagraphs), so the
  // second copy is never offered for a check. The export screen is where it shows.
  await openTab(page, 'Authorities');
  await page.getByRole('button', { name: 'Check citations' }).click();
  const rows = page.getByRole('list', { name: 'Citation checks' }).getByRole('listitem');
  await expect(rows).toHaveCount(1);
  await expect(rows.nth(0)).toContainText('first point');

  // The advocate checks the one copy the tab offers.
  await recordCheck(page, rows.nth(0));
  await expect(rows.nth(0).getByText('Checked by you, not by the app')).toBeVisible();

  // The export screen: the copy he checked no longer stops the file, the copy nobody checked still does. Before the
  // fix this screen said the download was open and let a text no record had hashed go out. On the shorter screen the
  // blocked block stands in the open at the top of Check and download, its blocker list naming the status and place.
  await openTab(page, 'Export');
  await expect(page.getByRole('list', { name: 'To fix before Download' })).toContainText('Blocked');
  await expect(page.getByText('Grounds, paragraph ii').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download Word file', exact: true })).toBeDisabled();
  await expectNoHorizontalScroll(page, 375, 'Export held at the second copy');

  // Nothing of the check, and no name, reached the relay.
  for (const s of world.sent) expect(s.body).not.toContain('page 14, para 9');
  expectNoNameSent({ sent: world.sent, escaped: world.escaped, meCalls: () => 0 });
  expect(world.escaped, 'no real network').toEqual([]);
});
