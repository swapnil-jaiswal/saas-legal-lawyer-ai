// The selected-paragraphs basis panel on the real Draft screen: tick one sworn paragraph, choose one basis, see the
// verification preview and apply it; the panel then clears. Only the outside world is faked (fixtures/flow.ts).
import { expect, test, type Page } from '@playwright/test';
import {
  BARE_FACTS, NAME_A, addParty, fakeWorld, openNewDraft, openStep, openTab, signIn, type World,
} from './fixtures/flow';

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

const draftFacts = async (page: Page, world: World): Promise<void> => {
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented selected paragraphs basis draft');
  await addParty(page, NAME_A, 'Petitioner');
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await openStep(page, 'Questions about the case');
  await expect(page.getByRole('heading', { name: 'The interview' })).toBeVisible();
  await page.getByRole('button', { name: 'Not applicable' }).click();
  await openStep(page, 'The order and the facts');
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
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
  await openTab(page, 'Sections');
  const edit = page.getByRole('button', { name: 'Edit sections' });
  if (await edit.isVisible()) await edit.click();
  const card = page.getByRole('region', { name: 'Facts', exact: true });
  await card.getByRole('button', { name: 'Draft this section' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).click();
  await expect.poll(() => modelCalls(world, 'draft_section')).toBe(1);
  await expect(card).toContainText(NAME_A);
};

test('one basis applied to a ticked paragraph on the Draft screen', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1366, height: 900 });
  const world = await fakeWorld(page);
  await draftFacts(page, world);
  const group = page.getByRole('group', { name: 'Give selected paragraphs one basis' });
  await expect(group).toBeVisible();
  const list = group.getByRole('list', { name: 'Sworn paragraphs in this document' });
  const box = list.getByRole('checkbox').first();
  await expect(box).toBeEnabled();
  await box.check();
  const pick = group.getByRole('combobox', { name: 'Basis for the selected paragraphs' });
  await pick.selectOption('records');
  await expect(group.getByText('Verification will read: are true as per records')).toBeVisible();
  const apply = group.getByRole('button', { name: 'Apply to selected paragraphs' });
  await expect(apply).toBeEnabled();
  await apply.click();
  await expect(box).not.toBeChecked();
  await expect(pick).toHaveValue('');
  await expect(apply).toBeDisabled();
  expect(world.escaped, 'no real network').toEqual([]);
});
