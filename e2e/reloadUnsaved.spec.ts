// Words typed just before a reload are not lost without a question, and the Hide button of the send preview is large enough for a thumb.
// Every name here is made up.
import { expect, test, type Page } from '@playwright/test';
import { fakeWorld, signIn, openNewDraft, openStep, addParty, NAME_A } from './fixtures/flow';
const stored = (page: Page) => page.evaluate<string>(`(async () => { const db = await new Promise((r) => { const o = indexedDB.open('arzi-sub-e2e-0001'); o.onsuccess = () => r(o.result); }); const a = await new Promise((r) => { const q = db.transaction('drafts').objectStore('drafts').getAll(); q.onsuccess = () => r(q.result); }); db.close(); return a.map((d) => d.body.bareFacts).join('|'); })()`);

const typeFacts = async (page: Page, wait: number): Promise<void> => {
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented reload writ');
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').click();
  await page.keyboard.type('Saved first sentence.');
  await expect.poll(() => stored(page)).toContain('Saved first sentence.');
  await page.keyboard.type(' Then more words typed just before reload.');
  await page.waitForTimeout(wait);
};

for (const wait of [0, 200]) {
  test(`a reload ${wait} ms after typing asks first, and staying keeps the words`, async ({ page }) => {
    await typeFacts(page, wait);
    const asked: string[] = [];
    page.on('dialog', (dialog) => { asked.push(dialog.type()); void dialog.dismiss(); });
    await page.reload({ timeout: 2000 }).catch(() => undefined);
    expect(asked).toEqual(['beforeunload']);
    await expect.poll(() => stored(page)).toContain('just before reload');
    await expect(page.getByLabel('Bare facts')).toHaveValue(/just before reload/);
  });
}

test('a reload after the words are stored asks nothing', async ({ page }) => {
  await typeFacts(page, 0);
  await expect.poll(() => stored(page)).toContain('just before reload');
  await page.waitForTimeout(300);
  const asked: string[] = [];
  page.on('dialog', (dialog) => { asked.push(dialog.type()); void dialog.accept(); });
  await page.reload();
  expect(asked).toEqual([]);
  expect(await stored(page)).toContain('just before reload');
});

test('the Hide button for a still-visible name is 44 px high on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented hide writ');
  await addParty(page, NAME_A + ' Vellankondan');
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill('Quillfeather was removed from service.');
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const hide = page.getByRole('dialog').locator('button[data-word]').first();
  const box = await hide.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
});
