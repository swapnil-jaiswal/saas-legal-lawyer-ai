// The main path of piece N1 in a real browser at port 5510: a drafted paragraph is changed by hand, the change is
// marked as the advocate's own, the section's approval lapses, one step of undo puts the model's words back, a new
// draft by the model asks before it replaces the advocate's words, and the mark is still there after the draft is
// closed and opened again. Only the outside world is faked (Google and the relay, see fixtures/flow.ts).
import { expect, test, type Page } from '@playwright/test';
import {
  BARE_FACTS, NAME_A, expectNoHorizontalScroll, fakeWorld, openNewDraft, openStep, openTab, showDrafts, signIn,
  type World,
} from './fixtures/flow';

const WIDTH = 375;
const MINE = 'The dismissal stands, as I state it in my own words.';

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

/** Entry, one interview topic, the send preview and the extracted fact confirmed: enough for a drafted section. */
const enterMatter = async (page: Page, world: World): Promise<void> => {
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await page.getByLabel('Name', { exact: true }).last().fill(NAME_A);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await openStep(page, 'Questions about the case');
  await expect(page.getByRole('heading', { name: 'The interview' })).toBeVisible();
  await page.getByLabel('Not applicable').first().check();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText(/^Topic 2 of \d+$/)).toBeVisible();
  await openStep(page, 'The order and the facts');
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Confirm and send' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => modelCalls(world, 'extract')).toBe(1);
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  const facts = page.getByRole('list', { name: 'Facts' });
  while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
    await facts.getByRole('button', { name: 'Confirm' }).first().click();
  }
  await expect(facts.getByText('Confirmed').first()).toBeVisible();
};

/** The Facts section of the petition, drafted by the fake model from the confirmed fact. */
const draftFacts = async (page: Page, world: World): Promise<void> => {
  await openTab(page, 'Sections');
  // Stage 6: the Draft stage opens on the paper sheet; the section cards sit behind "Edit sections".
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  const card = page.getByRole('region', { name: 'Facts', exact: true });
  await card.getByRole('button', { name: 'Draft this section' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).click();
  await expect.poll(() => modelCalls(world, 'draft_section')).toBe(1);
  await expect(card).toContainText(NAME_A);
};

const editAndSave = async (page: Page, text: string): Promise<void> => {
  const card = page.getByRole('region', { name: 'Facts', exact: true });
  await card.getByRole('button', { name: 'Edit' }).click();
  await card.getByRole('textbox', { name: 'Paragraph text' }).fill(text);
  await card.getByRole('button', { name: 'Save' }).click();
};

test('a drafted paragraph is edited by hand, and the model asks before it replaces it (375px)', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: WIDTH, height: 860 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  const title = 'Invented paragraph edit writ';
  await openNewDraft(page, title);

  await enterMatter(page, world);
  await draftFacts(page, world);
  const card = page.getByRole('region', { name: 'Facts', exact: true });
  const drafted = (await card.getByRole('listitem').first().innerText()).trim();

  // Stage 6 reading view: the paragraph is selectable text, with a visible Edit paragraph button named for it; the
  // button opens the section cards with that paragraph's editor open and the focus in its text box, in one press
  // (review 7); the paper mounts no editor of its own.
  await page.getByRole('button', { name: 'Reading view' }).click();
  const sheet = page.getByRole('article', { name: 'Reading view' });
  await expect(sheet).toContainText(NAME_A);
  expect(await sheet.getByText(NAME_A).first().evaluate((el) => el.closest('button') === null)).toBe(true);
  await expect(sheet.getByRole('textbox')).toHaveCount(0);
  const editParagraph = sheet.getByRole('button', { name: 'Edit paragraph 1' });
  await expect(editParagraph).toBeVisible();
  await editParagraph.click();
  const opened = card.getByRole('textbox', { name: 'Paragraph text' });
  await expect(opened).toBeFocused();
  await expect(opened).toHaveValue(new RegExp(NAME_A.replace(' ', '\\s')));
  await expect.poll(() => page.evaluate<string>('document.activeElement?.closest("li")?.id ?? ""')).toMatch(/^paragraph-/);
  // Back on the paper, the same paragraph takes the focus again; the cards then hold the closed paragraph.
  await opened.press('Escape');
  await page.getByRole('button', { name: 'Reading view' }).click();
  await expect(page.getByRole('article', { name: 'Reading view' }).getByRole('button', { name: 'Edit paragraph 1' })).toBeFocused();
  await page.getByRole('button', { name: 'Edit sections' }).click();

  // An approved section. The approval is what the edit must take away.
  await card.getByRole('button', { name: 'Approve' }).click();
  await expect(card.getByRole('button', { name: 'Approved' })).toBeVisible();

  // The box holds the draft's own words, with the real name in them.
  await card.getByRole('button', { name: 'Edit' }).click();
  const box = card.getByRole('textbox', { name: 'Paragraph text' });
  await expect(box).toHaveValue(new RegExp(NAME_A.replace(' ', '\\s')));
  await box.fill(MINE);
  await card.getByRole('button', { name: 'Save' }).click();

  // The advocate's own words, marked, and the approval gone.
  await expect(card).toContainText(MINE);
  await expect(card.getByText('Edited by you')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Approve' })).toBeVisible();
  await expectNoHorizontalScroll(page, WIDTH, 'Sections after an edit');

  // One step of undo puts the model's words back, mark and all.
  await card.getByRole('button', { name: 'Undo' }).click();
  await expect(card).not.toContainText(MINE);
  await expect(card).toContainText(drafted.split('\n').slice(-1)[0] ?? '');
  await expect(card.getByText('Edited by you')).toHaveCount(0);

  // The mark is stored: close the draft, open it again, and it is still there.
  await editAndSave(page, MINE);
  await page.waitForTimeout(1600);
  await showDrafts(page);
  // The workspace keeps the tab it was left on, so the draft is opened by its name and the Sections tab is pressed.
  await page.getByRole('button', { name: title }).click();
  await openTab(page, 'Sections');
  // The Draft stage opens on the paper sheet again; the cards sit behind "Edit sections".
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  const reopened = page.getByRole('region', { name: 'Facts', exact: true });
  await expect(reopened).toContainText(MINE);
  await expect(reopened.getByText('Edited by you')).toBeVisible();

  // A new draft by the model never replaces it without asking.
  const before = modelCalls(world, 'draft_section');
  await reopened.getByRole('button', { name: 'Draft this section' }).click();
  await expect(reopened).toContainText('will replace the paragraphs you wrote');
  await expect(reopened).toContainText(MINE);
  await reopened.getByRole('button', { name: 'Keep my words' }).click();
  await expect(reopened).toContainText(MINE);
  expect(modelCalls(world, 'draft_section')).toBe(before);

  // Answered, it goes ahead: the masked body is shown before anything is sent, as before.
  await reopened.getByRole('button', { name: 'Draft this section' }).click();
  await reopened.getByRole('button', { name: 'Go ahead' }).click();
  await expect(page.getByRole('heading', { name: 'What will be sent' })).toBeVisible();
  const sent = world.sent.filter((s) => s.path === '/v1/model' && s.body.includes('"task":"draft_section"'));
  expect(sent.at(-1)?.body ?? '').not.toContain(MINE);
});
