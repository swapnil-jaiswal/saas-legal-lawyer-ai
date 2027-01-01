// Browser checks for the layout controls of a draft: the paper of a new writ petition, the per-document margins
// beside the paper size with their reset, and the stay application title lines beside the stay application section
// with their reset. The outside world is faked with the shared flow fakes; the downloaded .docx is read with the
// app's own zip reader and its word/document.xml is checked for the page margins and paper size.
// Labels come from the real screens: "More choices", "Paper size", "Margins (inches)" with Top, Bottom, Left, Right,
// "Reset to court default", "Edit sections", the Document tab list, "Title of the stay application", "Line 1",
// "This draft prints the court default title." and "This draft prints the title edited here."
import { readFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { readZipEntry } from '../apps/web/src/export/zip';
import {
  addParty, BARE_FACTS, fakeWorld, fillRequiredSections, NAME_A, NAME_B, openNewDraft, openStep, openTab, signIn,
} from './fixtures/flow';

const inflate = async (b: Uint8Array): Promise<Uint8Array> => new Uint8Array(inflateRawSync(b));
const entryText = async (zip: Uint8Array, name: string): Promise<string | null> => {
  const bytes = await readZipEntry(zip, name, inflate);
  return bytes === null ? null : new TextDecoder().decode(bytes);
};

const openPaperFold = async (page: Page): Promise<void> => {
  // The paper size and the margins sit in the one closed fold of the shorter check screen: one press opens it.
  const more = page.getByRole('button', { name: 'More checks and settings' });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
};

const downloadDocument = async (page: Page): Promise<string> => {
  await openTab(page, 'Check and download');
  // One filled section is left drafted and not approved, so the paper still stands open and the deliberate
  // "Download anyway" asks once; blank case details do not keep a paper open.
  const button = page.getByRole('button', { name: 'Download anyway', exact: true });
  await expect(page.getByRole('button', { name: 'Download Word file', exact: true })).toHaveCount(0);
  await expect(button).toBeEnabled();
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    (async () => {
      await button.click();
      const ask = page.getByRole('region', { name: 'Download anyway?' });
      await expect(ask).toBeVisible();
      await ask.getByRole('button', { name: 'Yes, download anyway' }).click();
    })(),
  ]);
  const zip = new Uint8Array(await readFile(await file.path()));
  return (await entryText(zip, 'word/document.xml')) ?? '';
};

const openCards = async (page: Page): Promise<void> => {
  const edit = page.getByRole('button', { name: 'Edit sections' });
  if (await edit.isVisible()) await edit.click();
};

test('a new writ petition defaults to Legal paper and A4 can still be chosen', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented legal default writ');
  // The download waits for complete party names and the facts the paper needs.
  await addParty(page, NAME_A, 'Petitioner');
  await addParty(page, NAME_B, 'Respondent');
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await page.getByLabel('Bare facts').blur();
  // A new draft stops while a required section is empty; give the required sections text, leaving one drafted and
  // not approved so the paper still stands open (blank case details do not keep a paper open).
  await fillRequiredSections(page, 'Invented legal default writ', { leaveOneUnapproved: true });

  // A new writ petition starts on Legal, the standard paper of a new document, on the screen and in the file.
  await openTab(page, 'Check and download');
  await openPaperFold(page);
  await expect(page.getByLabel('Paper size')).toHaveValue('legal');
  const legalDoc = await downloadDocument(page);
  expect(legalDoc).toContain('<w:pgSz w:w="12240" w:h="20160"/>');

  // A4 is still a per-document choice and reaches both the screen and the file.
  await page.getByLabel('Paper size').selectOption({ label: 'A4' });
  await expect(page.getByLabel('Paper size')).toHaveValue('A4');
  const a4Doc = await downloadDocument(page);
  expect(a4Doc).toContain('<w:pgSz w:w="11906" w:h="16838"/>');
});

test('changing margins and Reset to court default works, and the Word file carries the changed margins', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented margins writ');
  await addParty(page, NAME_A, 'Petitioner');
  await addParty(page, NAME_B, 'Respondent');
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await page.getByLabel('Bare facts').blur();
  // A new draft stops while a required section is empty; give the required sections text, leaving one drafted and
  // not approved so the paper still stands open (blank case details do not keep a paper open).
  await fillRequiredSections(page, 'Invented margins writ', { leaveOneUnapproved: true });

  await openTab(page, 'Check and download');
  await openPaperFold(page);
  const margins = page.getByRole('group', { name: 'Margins (inches)' });
  await expect(margins).toBeVisible();
  await expect(margins.getByLabel('Top', { exact: true })).toHaveValue('1.5');
  await expect(margins.getByLabel('Bottom', { exact: true })).toHaveValue('1');
  await expect(margins.getByLabel('Left', { exact: true })).toHaveValue('1.75');
  await expect(margins.getByLabel('Right', { exact: true })).toHaveValue('0.5');

  // Change all four sides: 1.25, 0.75, 1.5 and 0.25 inches.
  await margins.getByLabel('Top', { exact: true }).fill('1.25');
  await margins.getByLabel('Bottom', { exact: true }).fill('0.75');
  await margins.getByLabel('Left', { exact: true }).fill('1.5');
  await margins.getByLabel('Right', { exact: true }).fill('0.25');
  await expect(margins.getByLabel('Top', { exact: true })).toHaveValue('1.25');

  const changed = await downloadDocument(page);
  expect(changed).toContain(
    '<w:pgMar w:top="1800" w:right="360" w:bottom="1080" w:left="2160" w:header="720" w:footer="720" w:gutter="0"/>',
  );

  // Reset restores the four court defaults on the screen and in the next downloaded file.
  await margins.getByRole('button', { name: 'Reset to court default' }).click();
  await expect(margins.getByLabel('Top', { exact: true })).toHaveValue('1.5');
  await expect(margins.getByLabel('Bottom', { exact: true })).toHaveValue('1');
  await expect(margins.getByLabel('Left', { exact: true })).toHaveValue('1.75');
  await expect(margins.getByLabel('Right', { exact: true })).toHaveValue('0.5');

  const reset = await downloadDocument(page);
  expect(reset).toContain(
    '<w:pgMar w:top="2160" w:right="720" w:bottom="1440" w:left="2520" w:header="720" w:footer="720" w:gutter="0"/>',
  );
});

test('editing the stay application title lines and resetting them works', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented stay title writ');

  await openTab(page, 'Draft');
  await openCards(page);
  const documents = page.getByRole('tablist', { name: 'Document' });
  await documents.getByRole('tab', { name: 'Stay application', exact: true }).click();
  const editor = page.getByRole('region', { name: 'Title of the stay application' });
  await expect(editor).toBeVisible();
  await expect(editor.getByText('This draft prints the court default title.')).toBeVisible();
  // The editor sits folded behind "Change title" until the advocate opens it.
  await editor.getByRole('button', { name: 'Change title' }).click();

  const line2 = editor.getByRole('textbox', { name: 'Line 2' });
  await expect(editor.getByRole('textbox', { name: 'Line 1' })).toHaveValue('{{court}}');
  await expect(line2).toHaveValue('{{bench}}');
  await expect(editor.getByRole('textbox', { name: 'Line 3' }))
    .toHaveValue('Civil Misc. Stay Application No. {{application_number}}');

  // Edit one title line: the editor says it is the draft's own and offers the reset.
  await line2.fill('Invented Bench Title');
  await expect(line2).toHaveValue('Invented Bench Title');
  await expect(editor.getByText('This draft prints the title edited here.')).toBeVisible();
  const reset = editor.getByRole('button', { name: 'Reset to court default' });
  await expect(reset).toBeVisible();

  // The edit stays while the advocate switches document and comes back.
  await documents.getByRole('tab', { name: 'Petition', exact: true }).click();
  await documents.getByRole('tab', { name: 'Stay application', exact: true }).click();
  // The editor comes back folded, so open it again before reading the lines.
  await editor.getByRole('button', { name: 'Change title' }).click();
  await expect(editor.getByRole('textbox', { name: 'Line 2' })).toHaveValue('Invented Bench Title');

  // Reset brings back the court default lines and takes the reset button away.
  await editor.getByRole('button', { name: 'Reset to court default' }).click();
  await expect(editor.getByRole('textbox', { name: 'Line 2' })).toHaveValue('{{bench}}');
  await expect(editor.getByText('This draft prints the court default title.')).toBeVisible();
  await expect(editor.getByRole('button', { name: 'Reset to court default' })).toHaveCount(0);
});
