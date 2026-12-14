// N3: one section beside the text it came from, on the real screens. A revision is compared with the one before it
// word by word, and a conflict copy of the draft is compared with the draft; a paragraph of the copy is taken into
// the draft with one press, and the copy keeps every word of its own.
//
// The outside world is faked (Google sign in and the relay, e2e/fixtures/flow.ts) and every other off-origin request
// is refused. The draft and its copy are written into the account's IndexedDB before the app opens them, as a sync
// would have left them: a draft with two revisions of the grounds, and one conflict copy of that draft whose grounds
// hold a changed paragraph and a further one. The app, its store, its autosave and the comparison are the real ones.
// Labels: the Sections tab, and the words of packages/core/src/i18n-areas/compare.ts.
import { expect, test } from '@playwright/test'
import { expectNoHorizontalScroll, fakeWorld, openTab, signIn, showDrafts } from './fixtures/flow'

const TITLE = 'Invented compare writ'
const DB_NAME = 'arzi-sub-e2e-0001'
const AT = '2026-12-13T09:00:00.000Z'

const paragraph = (id: string, text: string): { id: string; text: string; factIds: string[]; basis: null } =>
  ({ id, text, factIds: [], basis: null })

const revision = (rev: number, paragraphs: { id: string; text: string; factIds: string[]; basis: null }[]) =>
  ({ rev, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs })

const grounds = (paras: { id: string; text: string; factIds: string[]; basis: null }[], rev = 1): unknown => ({
  sectionId: 'grounds', status: 'drafted', currentRev: rev, staleBecause: null,
  revisions: rev === 1
    ? [revision(1, paras)]
    : [revision(1, [paragraph('p0', 'The notice was served on the petitioner.')]), revision(2, paras)],
})

const matterBody = (section: unknown): Record<string, unknown> => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'An invented fact.',
  reliefSought: '', stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [],
  annexures: [], interview: [], sections: { grounds: section }, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
})

const metaOf = (id: string, title: string): Record<string, unknown> => ({
  id, title, status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '', paperSize: 'A4',
  createdAt: AT, updatedAt: AT, versions: { [id]: 1 }, revision: 1, deleted: false,
})

/** Writes the draft and its copy straight into the account's store, as a sync from another device would leave them. */
const seed = async (page: import('@playwright/test').Page): Promise<void> => {
  const args = JSON.stringify({
    dbName: DB_NAME,
    draft: { schemaVersion: 1, meta: metaOf('draft-compare-1', TITLE), body: matterBody(grounds([
      paragraph('p0', 'The notice was delivered on the petitioner twice.'),
      paragraph('p1', 'The order was not complied with.'),
    ], 2)) },
    copy: { schemaVersion: 1, meta: metaOf('copy-compare-1', `${TITLE} (conflict copy)`), body: matterBody(grounds([
      paragraph('p0', 'The notice was served on the petitioner.'),
      paragraph('p1', 'The copy holds a further ground.'),
    ])) },
  })
  const done = await page.evaluate<boolean>(`(async ({ dbName, draft, copy }) => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open(dbName, 1);
      open.onupgradeneeded = () => { if (!open.result.objectStoreNames.contains('drafts')) open.result.createObjectStore('drafts'); };
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction('drafts', 'readwrite');
    tx.objectStore('drafts').put(draft, draft.meta.id);
    tx.objectStore('drafts').put(copy, copy.meta.id);
    await new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
    db.close();
    return true;
  })(${args})`)
  expect(done).toBe(true)
}

/** The stored revisions of the grounds, and the text the copy still holds: read back from the real store. */
const stored = async (page: import('@playwright/test').Page): Promise<{ revs: number; copyText: string }> =>
  page.evaluate<{ revs: number; copyText: string }>(`(async (dbName) => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open(dbName);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction('drafts', 'readonly');
    const store = tx.objectStore('drafts');
    const records = await new Promise((resolve, reject) => {
      const all = store.getAll();
      all.onsuccess = () => resolve(all.result);
      all.onerror = () => reject(all.error);
    });
    db.close();
    const draft = records.find((ones) => ones.meta.id === 'draft-compare-1');
    const copy = records.find((ones) => ones.meta.id === 'copy-compare-1');
    return {
      revs: draft.body.sections.grounds.revisions.length,
      copyText: copy.body.sections.grounds.revisions[0].paragraphs.map((one) => one.text).join(' | '),
    };
  })(${JSON.stringify(DB_NAME)})`)

test('a section is compared with its earlier revision and with a conflict copy, and a paragraph of the copy is taken', async ({ page }) => {
  const world = await fakeWorld(page)
  await page.goto('/')
  await signIn(page)
  await seed(page)
  // The signed-in session lives in memory only, so a reload signs the advocate out and the sign-in is repeated.
  await page.reload()
  await signIn(page)
  await showDrafts(page)
  await page.getByRole('button', { name: TITLE, exact: true }).click()
  await openTab(page, 'Sections')

  const compare = page.getByRole('heading', { name: 'Compare', exact: true }).locator('..')
  await expect(compare).toBeVisible()
  // How the marks read, said in words and not left to a colour.
  await expect(compare.getByText(/Removed words are struck through and added words are underlined/)).toBeVisible()

  // The revision on the screen against the one before it: the changed word is struck through, the new word underlined.
  await expect(compare.locator('del').first()).toContainText('served')
  await expect(compare.locator('ins').first()).toContainText('delivered')
  await expect(compare.getByText(/words added, .* words removed/)).toBeVisible()

  // The draft beside its conflict copy: the changed paragraph, and the paragraph only the copy holds.
  await compare.getByRole('radio', { name: 'A conflict copy of this draft' }).check()
  await expect(compare.getByText(/The copy stays as it is and every earlier revision is kept/)).toBeVisible()
  await expect(compare.locator('ins').filter({ hasText: 'copy holds a further ground' })).toHaveCount(1)

  // One paragraph of the copy into the draft: a new revision, and the copy keeps every word of its own.
  await compare.getByRole('button', { name: 'Take this paragraph into the draft' }).first().click()
  await expect(page.getByText('The paragraph was added to the draft as a new revision.')).toBeVisible()
  await expect.poll(async () => (await stored(page)).revs, { timeout: 10_000 }).toBe(3)
  const after = await stored(page)
  expect(after.copyText).toContain('The copy holds a further ground.')
  expect(after.copyText).toContain('The notice was served on the petitioner.')

  // Nothing was sent anywhere: the comparison and the take stay in the browser.
  expect(world.sent).toHaveLength(0)
  expect(world.escaped).toEqual([])

  // A phone width keeps the comparison inside the page.
  await page.setViewportSize({ width: 375, height: 800 })
  await expect(compare).toBeVisible()
  await expectNoHorizontalScroll(page, 375, 'Compare')
})
