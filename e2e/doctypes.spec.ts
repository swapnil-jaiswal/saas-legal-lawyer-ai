// End-to-end: a new draft of a document type other than the version 1 petition, from an empty draft to a downloaded
// .docx. Only the outside world is faked (fixtures/flow.ts): Google, the relay and the browser's save. The app's own
// store, masking, the document type definitions, the gate, the builder and the .docx writer are the real ones.
// Steps: sign in, start a draft as a notice, type one of the dates that type asks for, add a party, paste the facts,
// extract them, confirm them, draft a section of that type with the fake model, and download the file. The relay body
// carries the type and the section key, and no name leaves the browser.
// Labels come from the real screens: NewDraftForm "Title" and the DocTypePicker "Document type", the Entry date
// fields by their definition labels, "Bare facts", "Check what will be sent", "Confirm and send", the Document tab list and "Download".
//
// Run it on port 5327:   ARZI_WEB_PORT=5327 npx playwright test e2e/doctypes.spec.ts
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import {
  BARE_FACTS, NAME_A, NAME_B, NAME_PARTS, expectNoHorizontalScroll, expectNoNameSent, fakeWorld,
  fillRequiredSections, openStep, openTab, readDocxPart, signIn, showDrafts, wordText, type World,
} from './fixtures/flow';

/** Add a party with its role and address chosen: a party left without a role holds the export gate (piece K3), and a
 * notice is held back while its sender's or addressee's address is empty. */
const addPartyWithRole = async (page: Page, name: string, role: 'Petitioner' | 'Respondent' | 'Sender' | 'Addressee',
  address: string): Promise<void> => {
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await page.getByLabel('Choose the role').last().selectOption({ label: role });
  await page.getByLabel('Name', { exact: true }).last().fill(name);
  // The address sits in the sheet's "Address and other details" fold, closed at first.
  const addressBox = sheet.getByLabel('Address', { exact: true });
  if (!(await addressBox.isVisible())) {
    await sheet.getByRole('button', { name: 'Address and other details' }).click();
  }
  await addressBox.fill(address);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
};

const NOTICE = 'notice_tpa_106';
const NOTICE_TITLE = 'Notice under section 106 of the Transfer of Property Act';
const NOTICE_DATE = '2026-03-03';
const FILED_UNDER_ANSWER = 'Section 106 of the Transfer of Property Act, 1882';

/** Starts a draft as the given type: the picker the new-draft form shows, then the draft opened. */
const openDraftOfType = async (page: Page, title: string, docType: string): Promise<void> => {
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  // The stage 6 form names the petition and the stay as rows; every other type sits behind the third.
  await page.getByRole('radio', { name: 'Other document types' }).check();
  await page.getByLabel('Document type', { exact: true }).selectOption(docType);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
};

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

for (const width of [375, 1280]) {
  test(`a draft of another type: a date, a drafted section and a downloaded file (${width}px)`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 860 });
    const world = await fakeWorld(page);
    await page.goto('/');
    await signIn(page);

    const title = `Invented notice ${width}`;
    await openDraftOfType(page, title, NOTICE);

    // The Court and counsel step shows the dates this type asks for.
    await openStep(page, 'Court and counsel');
    await expect(page.getByText('Dates this document type asks for')).toBeVisible();
    await page.getByLabel('Date of the notice').fill(NOTICE_DATE);
    await expect(page.getByLabel('Date of the notice')).toHaveValue(NOTICE_DATE);
    await expect(page.getByText(/does not work out limitation/)).toBeVisible();
    await expectNoHorizontalScroll(page, width, 'Entry');

    await addPartyWithRole(page, NAME_A, 'Sender', 'Invented Sender Lane 1');
    await addPartyWithRole(page, NAME_B, 'Addressee', 'Invented Addressee Lane 2');
    await openStep(page, 'The order and the facts');
    await page.getByLabel('Bare facts').fill(BARE_FACTS);

    // The facts are read out by the fake model after the preview is confirmed, then confirmed by the advocate.
    await page.getByRole('button', { name: 'Check what will be sent' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
    await sheet.getByRole('button', { name: 'Confirm and send' }).first().click();
    await expect(sheet).toBeHidden();
    await expect.poll(() => modelCalls(world, 'extract')).toBe(1);
    await openTab(page, 'Entry');
    await openStep(page, 'Check facts and dates');
    const facts = page.getByRole('list', { name: 'Facts' });
    await expect(facts.getByRole('button', { name: 'Confirm' }).first()).toBeVisible();
    while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
      await facts.getByRole('button', { name: 'Confirm' }).first().click();
    }

    // The Document tab list is the definition's own: one tab, named by the type, and no petition tab.
    await openTab(page, 'Sections');
    const editSections = page.getByRole('button', { name: 'Edit sections' });
    if (await editSections.isVisible()) await editSections.click();
    const documents = page.getByRole('tablist', { name: 'Document' });
    await expect(documents.getByRole('tab')).toHaveCount(1);
    await expect(documents.getByRole('tab', { name: NOTICE_TITLE })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name: 'Stay application' })).toHaveCount(0);
    await expectNoHorizontalScroll(page, width, 'Sections');

    // A section of this type is previewed first, and the body carries its type and its section key.
    const card = page.getByRole('region', { name: 'Subject of the notice' });
    await card.getByRole('button', { name: 'Draft this section' }).click();
    await expect(page.getByRole('region', { name: 'What will be sent' })).toBeVisible();
    expect(modelCalls(world, 'draft_section')).toBe(0);
    await page.getByRole('button', { name: 'Confirm and send' }).first().click();
    await expect.poll(() => modelCalls(world, 'draft_section')).toBe(1);
    const drafted = world.sent.find((s) => s.body.includes('"task":"draft_section"'));
    expect(drafted?.body).toContain(`"docType":"${NOTICE}"`);
    expect(drafted?.body).toContain('"sectionId":"notice_subject"');
    await expect(card).toContainText('dismissed by');
    await expectNoNameSent(world);

    // A new draft stops while a required section is empty; give the empty required sections text, then reopen it.
    // The drafted section already holds text, so it keeps its unapproved state.
    await fillRequiredSections(page, title);

    // The export screen names this type, keeps its unconfirmed badge and offers the download.
    await openTab(page, 'Export');
    const exportPanel = page.locator('#panel-check');
    await expect(exportPanel.getByText(NOTICE_TITLE)).toBeVisible();
    await expect(exportPanel.getByText(/Template not yet confirmed/)).toBeVisible();
    await expectNoHorizontalScroll(page, width, 'Export');
    // A section 106 notice pre-fills Filed under, so the gate does not block yet. The drafted section is
    // unapproved, so the paper stands open: the screen offers the deliberate "Download anyway" and no plain button.
    const plain = page.getByRole('button', { name: 'Download Word file', exact: true });
    const download = page.getByRole('button', { name: 'Download anyway', exact: true });
    await expect(plain).toHaveCount(0);
    await expect(download).toBeEnabled();
    // Clear the prefilled Filed under on Brief: a notice is filed under a provision, so the gate blocks again.
    await openTab(page, 'Brief');
    await openStep(page, 'Questions about the case');
    const filedUnder = page.getByLabel('Filed under (section, order or rule, and the Act)');
    await expect(filedUnder).toHaveValue(FILED_UNDER_ANSWER);
    await filedUnder.fill('');
    await openTab(page, 'Export');
    // While the gate blocks, the one download control is the plain button, disabled, and nothing offers a way past it.
    await expect(plain).toBeDisabled();
    await expect(download).toHaveCount(0);
    await expectNoHorizontalScroll(page, width, 'Export');
    await openTab(page, 'Brief');
    await openStep(page, 'Questions about the case');
    await page.getByLabel('Filed under (section, order or rule, and the Act)').fill(FILED_UNDER_ANSWER);
    await openTab(page, 'Export');
    // The drafted section is unapproved, so the paper still stands open: the deliberate "Download anyway".
    await expect(plain).toHaveCount(0);
    await expect(download).toBeEnabled();
    const [file] = await Promise.all([page.waitForEvent('download'), (async () => {
      await download.click();
      const ask = page.getByRole('region', { name: 'Download anyway?' });
      await expect(ask).toBeVisible();
      await ask.getByRole('button', { name: 'Yes, download anyway' }).click();
    })()]);
    expect(file.suggestedFilename()).toMatch(/\.docx$/);
    for (const part of NAME_PARTS) expect(file.suggestedFilename()).not.toContain(part);

    const bytes = new Uint8Array(await readFile(await file.path()));
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const xml = await readDocxPart(bytes, 'word/document.xml');
    expect(xml).not.toBeNull();
    const text = wordText(xml ?? '');
    // The file is the layout of this type: the drafted section is printed and no petition section is invented.
    expect(text).toContain('dismissed by');
    expect(text).not.toContain('SYNOPSIS');
    expect(text).not.toContain('GROUNDS');
    expect(text).not.toMatch(/\{\{/);
    expect(world.escaped, 'no real network').toEqual([]);
  });
}
