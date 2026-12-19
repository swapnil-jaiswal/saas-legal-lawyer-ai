// End-to-end: a new draft of a document type other than the version 1 petition, from an empty draft to a downloaded
// .docx. Only the outside world is faked (fixtures/flow.ts): Google, the relay and the browser's save. The app's own
// store, masking, the document type definitions, the gate, the builder and the .docx writer are the real ones.
// Steps: sign in, start a draft as a notice, type one of the dates that type asks for, add a party, paste the facts,
// extract them, confirm them, draft a section of that type with the fake model, and download the file. The relay body
// carries the type and the section key, and no name leaves the browser.
// Labels come from the real screens: NewDraftForm "Title" and the DocTypePicker "Document type", the Entry date
// fields by their definition labels, "Bare facts", "Review masked text", "Confirm and send", the Document tab list and "Download".
//
// Run it on port 5327:   ARZI_WEB_PORT=5327 npx playwright test e2e/doctypes.spec.ts
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import {
  BARE_FACTS, NAME_A, NAME_B, NAME_PARTS, addParty, expectNoHorizontalScroll, expectNoNameSent, fakeWorld, openTab,
  readDocxPart, signIn, showDrafts, wordText, type World,
} from './fixtures/flow';

const NOTICE = 'notice_tpa_106';
const NOTICE_TITLE = 'Notice under section 106 of the Transfer of Property Act';
const NOTICE_DATE = '2026-03-03';

/** Starts a draft as the given type: the picker the new-draft form shows, then the draft opened. */
const openDraftOfType = async (page: Page, title: string, docType: string): Promise<void> => {
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Title' }).fill(title);
  await page.getByLabel('Document type').selectOption(docType);
  await page.getByRole('button', { name: 'Create draft' }).click();
  await page.getByRole('button', { name: title }).click();
  await expect(page.getByRole('tab', { name: 'Entry' })).toHaveAttribute('aria-selected', 'true');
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

    // The Entry tab shows the dates this type asks for; the ordinary Entry form is still there under it.
    await expect(page.getByText('Dates this document type asks for')).toBeVisible();
    await page.getByLabel('Date of the notice').fill(NOTICE_DATE);
    await expect(page.getByLabel('Date of the notice')).toHaveValue(NOTICE_DATE);
    await expect(page.getByText(/does not work out limitation/)).toBeVisible();
    await expectNoHorizontalScroll(page, width, 'Entry');

    await addParty(page, NAME_A);
    await addParty(page, NAME_B);
    await page.getByLabel('Bare facts').fill(BARE_FACTS);

    // The facts are read out by the fake model after the preview is confirmed, then confirmed by the advocate.
    await page.getByRole('button', { name: 'Review masked text' }).click();
    await expect(page.getByRole('tab', { name: 'Preview' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('button', { name: 'Confirm and send' }).click();
    await expect.poll(() => modelCalls(world, 'extract')).toBe(1);
    await openTab(page, 'Entry');
    const facts = page.getByRole('list', { name: 'Facts' });
    await expect(facts.getByRole('button', { name: 'Confirm' }).first()).toBeVisible();
    while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
      await facts.getByRole('button', { name: 'Confirm' }).first().click();
    }

    // The Document tab list is the definition's own: one tab, named by the type, and no petition tab.
    await openTab(page, 'Sections');
    const documents = page.getByRole('tablist', { name: 'Document' });
    await expect(documents.getByRole('tab')).toHaveCount(1);
    await expect(documents.getByRole('tab', { name: NOTICE_TITLE })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name: 'Stay application' })).toHaveCount(0);
    await expectNoHorizontalScroll(page, width, 'Sections');

    // A section of this type is previewed first, and the body carries its type and its section key.
    const card = page.getByRole('region', { name: 'Subject of the notice' });
    await card.getByRole('button', { name: 'Generate' }).click();
    await expect(page.getByRole('region', { name: 'What will be sent' })).toBeVisible();
    expect(modelCalls(world, 'draft_section')).toBe(0);
    await page.getByRole('button', { name: 'Confirm and send' }).click();
    await expect.poll(() => modelCalls(world, 'draft_section')).toBe(1);
    const drafted = world.sent.find((s) => s.body.includes('"task":"draft_section"'));
    expect(drafted?.body).toContain(`"docType":"${NOTICE}"`);
    expect(drafted?.body).toContain('"sectionId":"notice_subject"');
    await expect(card).toContainText('dismissed by');
    await expectNoNameSent(world);

    // The export screen names this type, keeps its unconfirmed badge and offers the download.
    await openTab(page, 'Export');
    const exportPanel = page.locator('#panel-export');
    await expect(exportPanel.getByText(NOTICE_TITLE)).toBeVisible();
    await expect(exportPanel.getByText(/Not yet confirmed/)).toBeVisible();
    await expectNoHorizontalScroll(page, width, 'Export');
    const download = page.getByRole('button', { name: 'Download' });
    await expect(download).toBeEnabled();
    const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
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
