// The send sheet of a later section has "Confirm and send" at the top and at the foot. Each of the two sends the
// previewed request exactly once. Invented data only; the relay is faked (fixtures/flow.ts).
import { expect, test, type Page } from '@playwright/test';
import { NAME_A, fakeWorld, openNewDraft, openStep, openTab, signIn, type World } from './fixtures/flow';

const calls = (world: World): number =>
  world.sent.filter((one) => one.path === '/v1/model' && one.body.includes('"task":"draft_section"')).length;

const openPreview = async (page: Page): Promise<void> => {
  await openTab(page, 'Draft');
  const edit = page.getByRole('button', { name: 'Edit sections' });
  if (await edit.isVisible()) await edit.click();
  await page.getByRole('button', { name: 'Draft this section', disabled: false }).first().click();
};

for (const place of ['top', 'foot'] as const) {
  test(`the ${place} Confirm and send of a later section sends once`, async ({ page }) => {
    const world = await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    await openNewDraft(page, `Invented two buttons ${place}`);
    await openStep(page, 'Parties');
    await page.getByRole('button', { name: 'Add party' }).click();
    await page.getByLabel('Choose the role').last().selectOption({ label: 'Petitioner' });
    await page.getByLabel('Name', { exact: true }).last().fill(NAME_A);
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    await openPreview(page);
    const both = page.getByRole('region', { name: 'What will be sent' }).getByRole('button', { name: 'Confirm and send', exact: true });
    await expect(both).toHaveCount(2);
    await expect(both.first()).toBeEnabled();
    await expect(both.last()).toBeEnabled();
    expect(calls(world)).toBe(0);
    await (place === 'top' ? both.first() : both.last()).click();
    await expect.poll(() => calls(world)).toBe(1);
    await page.waitForTimeout(500);
    expect(calls(world)).toBe(1);
  });
}
