// End-to-end manual citation confirmation (Q5). The outside world is faked with the shared flow fakes; every request
// is watched with page.on('request') so the pasted passage can be shown never to leave the browser. Labels come from
// the real screens: tab "Authorities", button "Confirm a judgment manually", the form's "Citation", "Supporting
// passage", "Paragraph number", "Source link (https)", the affirmation box and "Save confirmation", then the badge
// "Confirmed by advocate" in the "Authorities" list and the download on "Check and download".
import { expect, test, type Page } from '@playwright/test';
import {
  BARE_FACTS, NAME_A, NAME_B, addParty, fakeWorld, fillRequiredSections, openNewDraft, openStep, openTab, signIn,
} from './fixtures/flow';

const CITE = ['(2031)', '4', 'ZQX', '912'].join(' ');
const SOURCE_URL = 'https://example.com/invented-report';
const PASTED_PASSAGE = 'The invented judgment says a dismissal made without notice is void.';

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

/** Drafts the Facts section from the confirmed fact, then types an invented citation into its paragraph. */
const draftFactsWithCitation = async (page: Page): Promise<void> => {
  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  const card = page.getByRole('region', { name: 'Facts', exact: true });
  await card.getByRole('button', { name: 'Draft this section' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(card).toContainText(NAME_A);
  await card.getByRole('button', { name: 'Edit' }).click();
  await card.getByRole('textbox', { name: 'Paragraph text' }).fill(`The invented order is reported in ${CITE}.`);
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(card).toContainText(CITE);
};

test('a citation confirmed by hand marks the authority and opens the download, and the passage never reaches the relay', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const world = await fakeWorld(page);
  const requests: { url: string; body: string; headers: string }[] = [];
  page.on('request', (request) => {
    requests.push({ url: request.url(), body: request.postData() ?? '', headers: JSON.stringify(request.headers()) });
  });

  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented manual citation writ');
  await enterMatter(page);
  await draftFactsWithCitation(page);
  // A new draft stops while a required section is empty; give the required sections text (the drafted Facts keeps
  // its unapproved state), then reopen it.
  await fillRequiredSections(page, 'Invented manual citation writ');

  // The citation is in the draft but not yet confirmed: the download is stopped. The blocked paper names its
  // blockers at the top of the check screen, in the list "To fix before Download", each with the word Blocked.
  await openTab(page, 'Export');
  const download = page.getByRole('button', { name: 'Download Word file', exact: true });
  await expect(page.getByRole('list', { name: 'To fix before Download' })).toContainText('Blocked');
  await expect(download).toBeDisabled();

  await openTab(page, 'Authorities');
  await page.getByRole('button', { name: 'Confirm a judgment manually' }).click();
  await expect(page.getByRole('heading', { name: 'Confirm a judgment that is not on Indian Kanoon' })).toBeVisible();
  const form = page.getByRole('form', { name: 'Confirm a judgment that is not on Indian Kanoon' });
  await form.getByLabel('Citation', { exact: true }).fill(CITE);
  await form.getByLabel('Supporting passage').fill(PASTED_PASSAGE);
  await form.getByLabel('Paragraph number').fill('12');
  await form.getByLabel('Source link (https)').fill('http://example.com/invented-report');
  await form.getByRole('checkbox', { name: /I have read this passage in the judgment/ }).check();

  // A non-https source link is refused and nothing is saved.
  await form.getByRole('button', { name: 'Save confirmation' }).click();
  await expect(form.getByRole('alert')).toContainText('Enter an https source link.');
  await expect(page.getByText('Confirmed by advocate')).toHaveCount(0);

  await form.getByLabel('Source link (https)').fill(SOURCE_URL);
  await form.getByRole('button', { name: 'Save confirmation' }).click();
  await expect(page.getByRole('heading', { name: 'Confirm a judgment that is not on Indian Kanoon' })).toHaveCount(0);

  const list = page.getByRole('list', { name: 'Authorities' });
  await expect(list).toContainText(CITE);
  await expect(list).toContainText('Confirmed by advocate');
  await expect(list).toContainText('Paragraph 12');
  await expect(list.getByRole('link', { name: 'Open source' })).toHaveAttribute('href', SOURCE_URL);

  // The confirmed citation lets the download go ahead. The drafted Facts section is still unapproved, so the paper
  // still stands open: the screen offers the deliberate "Download anyway", which asks once before it makes the file.
  await openTab(page, 'Export');
  const anyway = page.getByRole('button', { name: 'Download anyway', exact: true });
  await expect(download).toHaveCount(0);
  await expect(anyway).toBeEnabled();
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    (async () => {
      await anyway.click();
      const ask = page.getByRole('region', { name: 'Download anyway?' });
      await expect(ask).toBeVisible();
      await ask.getByRole('button', { name: 'Yes, download anyway' }).click();
    })(),
  ]);
  expect(file.suggestedFilename()).toMatch(/\.docx$/);

  // No request to the relay carried the pasted passage.
  const relayRequests = requests.filter((request) => request.url.includes('/v1/'));
  expect(relayRequests.length).toBeGreaterThan(0);
  for (const request of requests) {
    expect(JSON.stringify(request), request.url).not.toContain(PASTED_PASSAGE);
  }
  expect(world.escaped, 'no real network').toEqual([]);
  expect(world.sent.every((sent) => !sent.body.includes(PASTED_PASSAGE))).toBe(true);
});
