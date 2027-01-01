// End-to-end f7-orphan-c: an application with only its principal paper makes its own output in one-PDF-per-application
// mode, and the ticked impugned order of an appeal is blocked from another application's packet in that mode.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import {
  expectNoHorizontalScroll, fakeWorld, openMore, openStep, openTab, showDrafts, signIn, waitForPdfFilesRead,
} from './fixtures/flow';

const buildPdf = async (words: readonly string[]): Promise<Buffer> => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const word of words) doc.addPage([595.28, 841.89]).drawText(word, { x: 50, y: 700, size: 12, font });
  return Buffer.from(await doc.save());
};

const createDraft = async (page: Page, title: string, appeal: boolean): Promise<void> => {
  await showDrafts(page);
  const newDraft = page.getByRole('button', { name: '+ New draft' });
  if (await newDraft.isVisible()) await newDraft.click();
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  if (appeal) {
    await page.getByRole('radio', { name: 'Other document types', exact: true }).check();
    await page.getByLabel('Document type', { exact: true }).selectOption('first_appeal');
  }
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
};

const addAnnexures = async (page: Page, descriptions: readonly string[]): Promise<void> => {
  await openStep(page, 'Annexures');
  for (const description of descriptions) {
    await page.getByRole('button', { name: 'Add annexure' }).click();
    await page.getByLabel('Description', { exact: true }).last().fill(description);
  }
};

test('makes a paper-only application packet and blocks an appeal impugned order filed elsewhere', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 375, height: 900 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);

  // 1. A petition at 375 px: add a stay application paper that no annexure names, choose its file and make both PDFs.
  await createDraft(page, 'Invented paper only filing', false);
  await openTab(page, 'Check and download');
  await openMore(page);
  const panel = page.getByRole('region', { name: 'One PDF for e-filing' });
  await page.getByRole('button', { name: 'One PDF for e-filing' }).click();
  await panel.getByLabel('One PDF per application').check();
  await panel.getByLabel('Add an application paper').selectOption('stay');
  await expect(panel.getByRole('heading', { name: 'Stay application', exact: true })).toBeVisible();
  await expectNoHorizontalScroll(page, 375, 'paper-only panel');

  const paper = panel.getByLabel('The finished Word file, saved as PDF');
  await paper.setInputFiles({ name: 'matter.pdf', mimeType: 'application/pdf', buffer: await buildPdf(['alphaone', 'alphatwo']) });
  await waitForPdfFilesRead(panel);
  await expect(panel.getByRole('button', { name: 'Make the PDF' })).toBeDisabled();
  await expect(panel.getByText(/choose the file of every annexure and of the main paper first/)).toBeVisible();
  await panel.getByLabel('The principal paper of the Stay application, saved as PDF').setInputFiles({
    name: 'stay.pdf', mimeType: 'application/pdf', buffer: await buildPdf(['stayone']),
  });
  await waitForPdfFilesRead(panel);
  const make = panel.getByRole('button', { name: 'Make the PDF' });
  await expect(make).toBeEnabled();
  const downloads: { name: string; pages: number }[] = [];
  page.on('download', (download) => {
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
  await expect.poll(() => downloads.map((item) => item.pages), { timeout: 30_000 }).toEqual([2, 1]);

  // 2. An appeal: tick the impugned order, assign it to condonation of delay, and see Make blocked in split mode.
  await createDraft(page, 'Invented appeal block', true);
  await addAnnexures(page, ['Impugned decree', 'Reply of Mirel Tandakar']);
  await page.getByLabel('This is the impugned order or decree').first().check();
  await page.getByLabel('Filed with', { exact: true }).first().selectOption({ label: 'Condonation of delay' });
  await openTab(page, 'Check and download');
  await openMore(page);
  const appealPanel = page.getByRole('region', { name: 'One PDF for e-filing' });
  await page.getByRole('button', { name: 'One PDF for e-filing' }).click();
  await appealPanel.getByLabel('One PDF per application').check();
  const boxes = appealPanel.getByLabel(/^The file of /);
  await expect(boxes).toHaveCount(2);
  await appealPanel.getByLabel('The finished Word file, saved as PDF').setInputFiles({
    name: 'appeal.pdf', mimeType: 'application/pdf', buffer: await buildPdf(['appealpage']),
  });
  await waitForPdfFilesRead(appealPanel);
  await boxes.nth(0).setInputFiles({ name: 'one.pdf', mimeType: 'application/pdf', buffer: await buildPdf(['orderpage']) });
  await waitForPdfFilesRead(appealPanel);
  await boxes.nth(1).setInputFiles({ name: 'two.pdf', mimeType: 'application/pdf', buffer: await buildPdf(['replypage']) });
  await waitForPdfFilesRead(appealPanel);
  await appealPanel.getByLabel(/^The principal paper of the Condonation of delay/).setInputFiles({
    name: 'cond.pdf', mimeType: 'application/pdf', buffer: await buildPdf(['condpage']),
  });
  await waitForPdfFilesRead(appealPanel);
  const blocked = appealPanel.getByRole('button', { name: 'Make the PDF' });
  await expect(blocked).toBeDisabled();
  await expect(appealPanel.getByText(/is filed with another application/).first()).toBeVisible();
  await expect(appealPanel.getByText(/change Filed with for it to the application of the appeal's main paper/)).toBeVisible();

  expect(world.sent).toEqual([]);
  expect(world.escaped).toEqual([]);
});
