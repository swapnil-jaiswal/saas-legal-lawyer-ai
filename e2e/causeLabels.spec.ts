// End-to-end: the party-label choice of a cause title, on the real Check and download screen of a first appeal.
// The draft starts as Automatic (Appellant and Respondent), the advocate chooses Plaintiff and Defendant, the
// choice is stored in the draft body through autosave, and after a reload the screen shows the saved choice.
// Only the outside world is faked (fixtures/flow.ts); the app, its store, autosave and screen are real.
//
// Run on port 4402:   ARZI_WEB_PORT=4402 npx playwright test e2e/causeLabels.spec.ts --workers=1 --trace off
import { expect, test, type Page } from '@playwright/test';
import { ACCOUNT_SUB, fakeWorld, openTab, reopenDraft, signIn, showDrafts } from './fixtures/flow';

const TITLE = 'Invented cause labels appeal';

const storedDrafts = (page: Page): Promise<string> => page.evaluate(`(async (dbName) => {
  const db = await new Promise((resolve, reject) => {
    const open = indexedDB.open(dbName);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  const records = await new Promise((resolve, reject) => {
    const all = db.transaction('drafts', 'readonly').objectStore('drafts').getAll();
    all.onsuccess = () => resolve(all.result);
    all.onerror = () => reject(all.error);
  });
  db.close();
  return JSON.stringify(records);
})(${JSON.stringify(`arzi-${ACCOUNT_SUB}`)})`);

test('a draft of another type saves the party-label choice and shows it after reload', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);

  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(TITLE);
  await page.getByRole('radio', { name: 'Other document types' }).check();
  await page.getByLabel('Document type', { exact: true }).selectOption('first_appeal');
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });

  // The choice sits with the paper choices on the Check and download screen, starting on Automatic.
  await openTab(page, 'Export');
  const choice = page.getByLabel('Party labels', { exact: true });
  await expect(choice).toBeVisible();
  await expect(choice).toHaveValue('automatic');
  await expect(choice.getByRole('option', { name: 'Automatic', exact: true })).toHaveCount(1);
  await expect(choice.getByRole('option', { name: 'Plaintiff and Defendant', exact: true })).toHaveCount(1);

  await choice.selectOption('plaintiff_defendant');
  await expect(choice).toHaveValue('plaintiff_defendant');
  await expect.poll(() => storedDrafts(page), { timeout: 20_000, message: 'the draft body holds the choice' })
    .toContain('"partyLabels":"plaintiff_defendant"');

  // After a reload the saved choice is what the screen shows, read back from the matter itself.
  await page.reload();
  await signIn(page);
  await reopenDraft(page, TITLE, 'Check and download');
  await expect(page.getByLabel('Party labels', { exact: true })).toHaveValue('plaintiff_defendant');
});
