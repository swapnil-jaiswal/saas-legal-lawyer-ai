// End-to-end "One PDF per application" (Q4): the petition with its own papers becomes one PDF and an application
// filed with it becomes a separate PDF, and the digital-signature notice is shown. The two input PDFs are built here
// with pdf-lib. Only the outside world is faked (shared flow fakes). Labels come from the real screens: tab
// "Check and download", panel "One PDF for e-filing", "One PDF per application", "The finished Word file, saved as
// PDF", "The file of ...", "Make the PDF"; the notice is the panel's own signing sentence.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import {
  expectNoHorizontalScroll, fakeWorld, openMore, openNewDraft, openStep, openTab, signIn, waitForPdfFilesRead,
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
  // Q15: choose the stay application for the second annexure through the new "Filed with" control, not stored data.
  await page.getByLabel('Filed with', { exact: true }).last().selectOption({ label: 'Stay application' });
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

  await openTab(page, 'Check and download');
  await openMore(page);
  const panel = page.getByRole('region', { name: 'One PDF for e-filing' });
  await page.getByRole('button', { name: 'One PDF for e-filing' }).click();
  await expect(page.getByRole('button', { name: 'One PDF for e-filing' })).toHaveAttribute('aria-expanded', 'true');
  await expect(panel.getByText(NOTICE)).toBeVisible();
  await expect(panel.getByLabel('One PDF per application')).not.toBeChecked();
  await panel.getByLabel('One PDF per application').check();
  await expect(panel.getByLabel('One PDF per application')).toBeChecked();
  await expectNoHorizontalScroll(page, 1280, 'PDF split');

  // The paper and the two invented annexures: the first stays in the petition, the second names the stay application.
  const paper = panel.getByLabel('The finished Word file, saved as PDF');
  await paper.setInputFiles({ name: 'matter.pdf', mimeType: 'application/pdf', buffer: await buildPdf(['alphaone', 'alphatwo']) });
  await waitForPdfFilesRead(panel);
  const boxes = panel.getByLabel(/^The file of /);
  await expect(boxes).toHaveCount(2);
  await boxes.nth(0).setInputFiles({ name: 'one.pdf', mimeType: 'application/pdf', buffer: await buildPdf(['bravone']) });
  await waitForPdfFilesRead(panel);
  await boxes.nth(1).setInputFiles({ name: 'two.pdf', mimeType: 'application/pdf', buffer: await buildPdf(['chartwo']) });
  await waitForPdfFilesRead(panel);
  // The stay application's own principal paper: its packet is this paper plus the annexure filed with it.
  await panel.getByLabel(/^The principal paper of the Stay application/).setInputFiles({
    name: 'stay.pdf', mimeType: 'application/pdf', buffer: await buildPdf(['chartone']),
  });
  await waitForPdfFilesRead(panel);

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
  // Option (a): each application packet is its own principal paper plus the annexures filed with it. The petition
  // packet is the paper (2 pages) and the unassigned annexure (1 page), 3 pages; the stay packet is the stay paper
  // (1 page) and the annexure filed with the stay application (1 page), 2 pages. An annexure-only packet never exists.
  await expect.poll(() => downloads.length, { timeout: 30_000 }).toBe(2);
  await expect.poll(() => downloads.map((item) => item.pages), { timeout: 30_000 }).toEqual([3, 2]);
  expect(downloads.map((item) => item.name)).toEqual(['invented-split-filing-1.pdf', 'invented-split-filing-2.pdf']);
  await expect(panel.getByText(NOTICE)).toBeVisible();
  await expect(panel.getByRole('alert').filter({ hasText: 'have no application of their own' })).toBeVisible();
  expect(world.sent).toEqual([]);
  expect(world.escaped).toEqual([]);
});
