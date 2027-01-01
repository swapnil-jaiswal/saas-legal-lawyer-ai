// Browser proof of four scan fixes on the real screens. The outside world is faked with the shared flow fakes, and
// every body that reaches the relay is recorded. Labels come from the real screens: tabs "Brief", "Entry", "Sections",
// "Authorities", "Export"; "Add annexure", "Remove", "Description"; "Add date", "Date as written", "Date"; the citation
// list "Citation checks"; the contradiction list "Contradictions".
// Left out: the Hindi warning of the dates fix (dropped after two attempts; the Hindi Drafts link and the reopened
// draft did not reach the warning), and the .docx layout-tab fix (no spec builds or uploads a .docx to import).
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import {
  BARE_FACTS, NAME_A, NAME_B, addParty, fakeWorld, fillRequiredSections, openNewDraft, openStep, openTab, readDocxPart, signIn, wordText,
} from './fixtures/flow';

// Invented numbers, joined from parts so that no citation-shaped text sits in this file.
const COLON_CITE = ['2031', 'DHC', '912'].join(':');
const SLASH_CITE = ['2032', 'KER', '431'].join('/');
const CASE_DETAILS: readonly { label: string; value: string }[] = [
  { label: 'Court', value: 'Invented Court Line' },
  { label: 'Bench', value: 'Invented Bench Line' },
  { label: 'Case number', value: 'Invented Case 42' },
  { label: 'Advocate name', value: 'Invented Advocate Name' },
  { label: 'Advocate enrolment', value: 'ENR-0-0' },
  { label: 'Counsel for', value: 'Invented Side' },
  { label: 'Deponent', value: 'Invented Deponent Name' },
  { label: 'Place', value: 'Invented Town' },
  { label: 'Date', value: '1 of Invented Month, 2030' },
];
const EN_WARNING = 'The date as written and the date chosen are different days.';

/** Parties, the bare facts, and the one confirmed fact the model drafts from (copied from manualCitation.spec.ts). */
const enterMatter = async (page: Page): Promise<void> => {
  await addParty(page, NAME_A, 'Petitioner');
  await addParty(page, NAME_B, 'Respondent');
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await openStep(page, 'Questions about the case');
  await expect(page.getByRole('heading', { name: 'The interview' })).toBeVisible();
  await page.getByRole('button', { name: 'Not applicable' }).click();
  await openStep(page, 'The order and the facts');
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(sheet).toBeHidden();
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  const facts = page.getByRole('list', { name: 'Facts' });
  await expect(facts.getByRole('button', { name: 'Confirm' }).first()).toBeVisible();
  while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
    await facts.getByRole('button', { name: 'Confirm' }).first().click();
  }
};

/** Drafts the Facts section from the confirmed fact, then replaces its paragraph with the given text. */
const draftFactsWith = async (page: Page, text: string): Promise<void> => {
  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  const card = page.getByRole('region', { name: 'Facts', exact: true });
  await card.getByRole('button', { name: 'Draft this section' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(card).toContainText(NAME_A);
  await card.getByRole('button', { name: 'Edit' }).click();
  await card.getByRole('textbox', { name: 'Paragraph text' }).fill(text);
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(card).toContainText(text.slice(0, 20));
};

test('a neutral citation with the court code DHC or KER is listed in the citation check, with a colon and with a slash', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented neutral citation writ');
  await enterMatter(page);
  await draftFactsWith(page, `The invented order is reported in ${COLON_CITE}, and again in ${SLASH_CITE}.`);

  await openTab(page, 'Authorities');
  const list = page.getByRole('list', { name: 'Citation checks' });
  // One check row for each citation: the slash form is a citation only with the fix, so only one row shows without it.
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(list).toContainText(/2031\s*:\s*DHC\s*:\s*912/);
  await expect(list).toContainText(/2032\s*[:/]\s*KER\s*[:/]\s*431/);
  expect(world.escaped, 'no real network').toEqual([]);
});

test('a list-of-dates row with only a calendar date is printed, and a row whose words name another day shows the warning beside it', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const world = await fakeWorld(page);
  const title = 'Invented dates writ';
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, title);
  await addParty(page, NAME_A, 'Petitioner');
  await addParty(page, NAME_B, 'Respondent');
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await page.getByLabel('Bare facts').blur();
  await openStep(page, 'Court and counsel');
  const form = page.getByRole('region', { name: 'Case details' });
  // The Court and the Bench start filled from the profile: each shows a line "Court: ..." with a Change button
  // that opens its box again, one box open at a time.
  const changeAndFill = async (label: string, value: string): Promise<void> => {
    const line = form.locator('p', { hasText: `${label}:` });
    if (await line.count() > 0) await line.first().locator('xpath=following-sibling::button').first().click();
    await form.getByLabel(label, { exact: true }).fill(value);
  };
  // The Bench is typed before the Court: leaving a changed Court box empties a Bench still holding the template's.
  await changeAndFill('Bench', 'Invented Bench Line');
  for (const { label, value } of CASE_DETAILS) {
    if (label === 'Bench') continue;
    if (label === 'Court') await changeAndFill('Court', value);
    else await form.getByLabel(label, { exact: true }).fill(value);
  }

  // Row one: a calendar date and an event, no words written for the date.
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  const dates = page.locator('#chronology-list');
  await dates.getByRole('button', { name: 'Add date', exact: true }).click();
  await dates.locator('input[type="date"]').nth(0).fill('2026-03-03');
  await dates.locator('textarea').nth(0).fill('Invented filing on the calendar date');
  await expect(dates.getByRole('status')).toHaveCount(0);

  // Row two: the words name 5 March 2026 while the calendar holds 3 March 2026.
  await dates.getByRole('button', { name: 'Add date', exact: true }).click();
  await dates.getByLabel('Date as written', { exact: true }).nth(1).fill('5 March 2026');
  await dates.locator('input[type="date"]').nth(1).fill('2026-03-03');
  await dates.locator('textarea').nth(1).fill('Invented second event');
  await expect(dates.getByRole('status')).toHaveCount(1);
  await expect(dates.getByRole('status')).toHaveText(EN_WARNING);

  // A new draft stops while a required section is empty; give the required sections text, leaving one drafted and
  // not approved, then reopen it.
  await fillRequiredSections(page, title, { leaveOneUnapproved: true });
  // The printed list holds the calendar date of row one, which the advocate wrote no words for.
  await openTab(page, 'Export');
  // One filled section is not approved yet, so the paper stands open: the check screen offers "Download anyway", which
  // asks once, naming the same open points, and writes the file on "Yes, download anyway". Blank case details do not
  // keep a paper open.
  const anyway = page.getByRole('button', { name: 'Download anyway', exact: true });
  await expect(page.getByRole('button', { name: 'Download Word file', exact: true })).toHaveCount(0);
  await expect(anyway).toBeEnabled();
  const pressed = (async () => {
    await anyway.click();
    const ask = page.getByRole('region', { name: 'Download anyway?' });
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: 'Yes, download anyway' }).click();
  })();
  const [file] = await Promise.all([page.waitForEvent('download'), pressed]);
  const bytes = new Uint8Array(await readFile(await file.path()));
  const text = wordText((await readDocxPart(bytes, 'word/document.xml')) ?? '');
  expect(text).toContain('Invented filing on the calendar date');
  expect(text).toMatch(/03\.03\.2026|3 March 2026|03\/03\/2026/);

  expect(world.escaped, 'no real network').toEqual([]);
});

test('after the first of three annexures is removed, the paragraph naming it is reported and the remaining No. 3 is not', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented annexure removal writ');
  await enterMatter(page);

  await openTab(page, 'Brief');
  await openStep(page, 'Annexures');
  for (const description of ['Notice to Zorvan Quillfeather', 'Reply of Mirel Tandakar', 'Order of the invented court']) {
    await page.getByRole('button', { name: 'Add annexure' }).click();
    await page.getByLabel('Description', { exact: true }).last().fill(description);
  }
  // The first annexure is the row whose Description box holds the notice; its own Remove button goes.
  await page.getByLabel('Description', { exact: true }).first().locator('xpath=ancestor::li[1]')
    .getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.getByLabel('Description', { exact: true })).toHaveCount(2);

  // A paragraph calls the removed No. 1 and the remaining No. 3: only No. 1 is reported.
  await draftFactsWith(page, 'The invented notice is Annexure No. 1, and the order is Annexure No. 3.');
  await page.locator('.questions-in-draft__head').click();
  const contradictions = page.getByRole('list', { name: 'Contradictions' });
  await expect(contradictions).toContainText('calls the document Annexure No. 1, which is not an annexure label');
  await expect(contradictions.getByRole('listitem')).toHaveCount(1);
  await expect(contradictions).not.toContainText('No. 3');
  expect(world.escaped, 'no real network').toEqual([]);
});
