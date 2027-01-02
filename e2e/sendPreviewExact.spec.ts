// End-to-end: the exact body the send preview shows is byte for byte the body the app then sends, in English and in
// Hindi, the typed answer reaches it masked, and a writ petition's stay section names the stay as shown here only,
// not sent. Only the outside world is faked (fixtures/flow.ts). Invented names only.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { UI_CATALOGUE, translate } from '../packages/core/src/i18n';
import { addParty, fakeWorld, NAME_A, openSettings, openStep, openTab, showDrafts, signIn } from './fixtures/flow';

const DOC = 'substitution_application';
const ANSWER = `The heir of ${NAME_A} is the applicant.`;
// The fact is a different sentence, so the answer's own masked line is what the checks below find.
const FACT = 'The suit was filed in the invented year 2091 and is pending.';
const QUESTION = 'Who should take the place of that party?';
const MASKED_ANSWER = /^The heir of \[\[PARTY_\d+\]\] is the applicant\.$/u;

/** The Hindi words of an English label, read from the app's own catalogue. */
const hi = (en: string): string => {
  const entry = Object.values(UI_CATALOGUE).find((one) => one.en === en);
  if (entry === undefined) throw new Error(`no catalogue entry for ${en}`);
  return entry.hi;
};

/** Puts one fact in the Brief, reads it in and confirms it: a section is drafted only from confirmed facts. */
const confirmOneFact = async (page: Page, world: Awaited<ReturnType<typeof fakeWorld>>): Promise<void> => {
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(FACT);
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => world.sent.filter((s) => s.body.includes('"task":"extract"')).length).toBe(1);
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  const facts = page.getByRole('list', { name: 'Facts' });
  await expect(facts.getByRole('button', { name: 'Confirm' }).first()).toBeVisible();
  while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
    await facts.getByRole('button', { name: 'Confirm' }).first().click();
  }
  await expect(facts.getByText('Confirmed').first()).toBeVisible();
};

const draftOfType = async (page: Page, world: Awaited<ReturnType<typeof fakeWorld>>, title: string): Promise<void> => {
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await page.getByRole('radio', { name: 'Other document types' }).check();
  await page.getByLabel('Document type', { exact: true }).selectOption(DOC);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
  await addParty(page, NAME_A, 'Applicant');
  await openStep(page, 'Questions about the case');
  await page.getByRole('region', { name: 'Questions this document type asks' })
    .getByLabel('Who should take the place of that party?').fill(ANSWER);
  await confirmOneFact(page, world);
  await openTab(page, 'Sections');
  const edit = page.getByRole('button', { name: 'Edit sections' });
  if (await edit.isVisible()) await edit.click();
};

/** Opens the preview, reads its exact body, sends it, and returns the preview's body and the body that went out. */
const previewAndSend = async (page: Page, world: Awaited<ReturnType<typeof fakeWorld>>, lang: 'en' | 'hi',
  again = false): Promise<{ shown: string; sent: string }> => {
  const t = (key: string): string => translate(lang, key);
  const before = world.sent.filter((s) => s.body.includes('"task":"draft_section"')).length;
  await page.getByRole('button', { name: t('stagesix_paper.draft_section') }).first().click();
  if (again) {
    // The section was drafted once and nothing changed since: the card asks inline before the preview (1.61.0).
    const ask = page.getByRole('group', { name: t('stagesix_paper.draft_again_ask') });
    await ask.getByRole('button', { name: t('stagesix_paper.draft_again_go'), exact: true }).click();
  }
  const preview = page.getByRole('region', { name: t('sections.preview.heading') });
  await expect(preview).toBeVisible();
  await preview.getByRole('button', { name: t('stagesix_sheet.exact_body') }).click();
  const shown = (await preview.getByLabel(t('sections.preview.body')).textContent()) ?? '';
  await preview.getByRole('button', { name: t('sections.preview.confirm') }).click();
  await expect.poll(() => world.sent.filter((s) => s.body.includes('"task":"draft_section"')).length).toBe(before + 1);
  const sent = world.sent.filter((s) => s.body.includes('"task":"draft_section"'))[before]?.body ?? '';
  return { shown, sent };
};

/** The typed answer reaches the body under its own question, masked exactly; no part of the name is sent. */
const expectMasked = (body: string): void => {
  for (const word of NAME_A.split(' ')) expect(body, `${word} is hidden`).not.toContain(word);
  const parsed = JSON.parse(body) as { matter?: { answers?: { question: string; answer: string }[] } };
  const entry = (parsed.matter?.answers ?? []).find((one) => one.question === QUESTION);
  expect(entry, 'the answer is sent under its question').toBeDefined();
  expect(entry?.answer ?? '').toMatch(MASKED_ANSWER);
};

test('the preview body is the sent body, in English and in Hindi, with the answer masked', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await draftOfType(page, world, 'Invented exact preview draft');

  const english = await previewAndSend(page, world, 'en');
  expect(english.sent).toBe(english.shown);
  expectMasked(english.sent);

  await openSettings(page);
  await page.getByRole('radiogroup').first().getByRole('radio', { name: 'हिन्दी' }).check();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  const menu = page.getByRole('button', { name: hi('Menu') });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation').first().getByRole('button', { name: hi('Drafts'), exact: true }).click();
  await page.getByRole('button', { name: 'Invented exact preview draft' }).click();
  await page.getByRole('tab', { name: hi('Draft'), exact: true }).click();
  const hindi = await previewAndSend(page, world, 'hi', true);
  expect(hindi.sent).toBe(hindi.shown);
  expectMasked(hindi.sent);
  expect(world.escaped, 'no real network').toEqual([]);
});

test('a stay section of a writ petition names the stay as shown here only, not sent', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill('Invented writ with stay');
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
  await addParty(page, NAME_A);
  await confirmOneFact(page, world);
  await openTab(page, 'Sections');
  const edit = page.getByRole('button', { name: 'Edit sections' });
  if (await edit.isVisible()) await edit.click();
  await page.getByRole('tablist', { name: 'Document' }).getByRole('tab', { name: 'Stay application', exact: true }).click();
  await page.getByRole('button', { name: 'Draft this section' }).first().click();
  const preview = page.getByRole('region', { name: 'What will be sent' });
  await expect(preview).toBeVisible();
  const line = preview.locator('.sent-content__not-sent');
  await expect(line).toContainText('shown here only, not sent');
  await expect(line).toContainText(/stay/i);
  await expect(line).not.toContainText(/writ/i);
  // The request now carries today's date, which is listed under "Also sent"; the stay type is not among what is sent.
  const alsoHeading = preview.getByRole('heading', { level: 3, name: 'Also sent' });
  await expect(alsoHeading).toHaveCount(1);
  const also = alsoHeading.locator('xpath=ancestor::section[1]');
  // The whole list, exactly: the date in words and nothing else.
  const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const todayWords = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric',
    timeZone: 'Asia/Kolkata' }).format(new Date());
  expect(todayIso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await expect(also.getByRole('listitem')).toHaveText([todayWords]);
  expect(world.escaped, 'no real network').toEqual([]);
});
