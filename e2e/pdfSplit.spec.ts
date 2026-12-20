// End-to-end "One PDF per application" (Q4): the petition with its own papers becomes one PDF and an application
// filed with it becomes a separate PDF, and the digital-signature notice is shown. The two input PDFs are built here
// with pdf-lib. Only the outside world is faked (shared flow fakes). Labels come from the real screens: tab
// "Check and download", panel "One PDF for e-filing", "One PDF per application", "The finished Word file, saved as
// PDF", "The file of ...", "Make the PDF"; the notice is the panel's own signing sentence.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import {
  ACCOUNT_SUB, expectNoHorizontalScroll, fakeWorld, openNewDraft, openStep, openTab, reopenDraft, signIn,
} from './fixtures/flow';

const NOTICE = 'Sign each PDF with your own digital signature before e-filing. Arzi does not sign files.';

const buildPdf = async (words: readonly string[]): Promise<Buffer> => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const word of words) doc.addPage([595.28, 841.89]).drawText(word, { x: 50, y: 700, size: 12, font });
  return Buffer.from(await doc.save());
};

const addAnnexures = async (page: Page): Promise<void> => {
  await openStep(page, 'Annexures');
  for (const description of ['Notice to Zorvan Quillfeather', 'Reply of Mirel Tandakar']) {
    await page.getByRole('button', { name: 'Add annexure' }).click();
    await page.getByLabel('Description', { exact: true }).last().fill(description);
  }
};

/** Marks the second annexure as filed with the stay application in the stored draft, as an older copy would carry it. */
const setSecondAnnexureApplication = async (page: Page, title: string, application: string): Promise<void> => {
  const args = JSON.stringify({ dbName: `arzi-${ACCOUNT_SUB}`, title, application });
  const done = await page.evaluate<boolean>(`(async ({ dbName, title, application }) => {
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
    if (record === undefined || !Array.isArray(record.body.annexures) || record.body.annexures.length < 2) return false;
    const annexures = record.body.annexures.map((entry, index) =>
      index === 1 ? { ...entry, application } : entry);
    store.put({ ...record, body: { ...record.body, annexures } }, record.meta.id);
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  })(${args})`);
  expect(done, 'the stored draft with two annexures was found').toBe(true);
};

test('One PDF per application makes separate files and the digital-signature notice is shown', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  const title = 'Invented split filing';
  await openNewDraft(page, title);
  await addAnnexures(page);

  // Leave the draft, mark the second annexure's application in storage, and open it again.
  await page.getByRole('button', { name: 'Back to drafts' }).click();
  await setSecondAnnexureApplication(page, title, 'stay');
  await page.reload();
  await signIn(page);
  await reopenDraft(page, title);

  await openTab(page, 'Check and download');
  const panel = page.getByRole('region', { name: 'One PDF for e-filing' });
  await page.getByRole('button', { name: 'One PDF for e-filing' }).click();
  await expect(page.getByRole('button', { name: 'One PDF for e-filing' })).toHaveAttribute('aria-expanded', 'true');
  await expect(panel.getByText(NOTICE)).toBeVisible();
  await expect(panel.getByLabel('One PDF per application')).not.toBeChecked();
  await panel.getByLabel('One PDF per application').check();
  await expect(panel.getByLabel('One PDF per application')).toBeChecked();
  await expectNoHorizontalScroll(page, 1280, 'PDF split');

  // The paper and the two invented annexures: the first stays in the petition, the second is in the stay application.
  const paper = panel.getByLabel('The finished Word file, saved as PDF');
  await paper.setInputFiles({ name: 'matter.pdf', mimeType: 'application/pdf', buffer: await buildPdf(['alphaone', 'alphatwo']) });
  const boxes = panel.getByLabel(/^The file of /);
  await expect(boxes).toHaveCount(2);
  await boxes.nth(0).setInputFiles({ name: 'one.pdf', mimeType: 'application/pdf', buffer: await buildPdf(['bravone']) });
  await boxes.nth(1).setInputFiles({ name: 'two.pdf', mimeType: 'application/pdf', buffer: await buildPdf(['chartwo']) });

  const make = panel.getByRole('button', { name: 'Make the PDF' });
  await expect(make).toBeEnabled();
  const downloads: { name: string; pages: number }[] = [];
  page.on('download', (download) => {
    // Recorded in save order as the browser hands them over.
    downloads.push({ name: download.suggestedFilename(), pages: 0 });
    void download.path().then(async (path) => {
      if (path === null) return;
      const doc = await PDFDocument.load(new Uint8Array(await readFile(path)));
      const entry = downloads.find((item) => item.name === download.suggestedFilename());
      if (entry !== undefined) entry.pages = doc.getPageCount();
    });
  });
  await make.click();
  await expect.poll(() => downloads.length, { timeout: 30_000 }).toBe(2);
  await expect.poll(() => downloads.map((item) => item.pages), { timeout: 30_000 }).toEqual([3, 1]);
  expect(downloads.map((item) => item.name)).toEqual(['invented-split-filing-1.pdf', 'invented-split-filing-2.pdf']);
  await expect(panel.getByText(NOTICE)).toBeVisible();
  expect(world.sent).toEqual([]);
  expect(world.escaped).toEqual([]);
});
