// End-to-end own registry-defect checks (Q6): an own check added in Settings is shown at the end of the pre-download
// checklist, and switching it off in Settings hides it. Only the outside world is faked (shared flow fakes). Labels
// come from the real screens: Main navigation "Settings", region "Registry defect checks" with "Short title",
// "Description", "Add check" and the list "Your own defect checks"; the Export tab's region "Before filing".
import { expect, test, type Page } from '@playwright/test';
import { fakeWorld, openNewDraft, openSettings, openTab, reopenDraft, signIn } from './fixtures/flow';

const OWN_TITLE = 'Invented registry defect check';
const OWN_DESCRIPTION = 'Check that the invented index carries a page number on every page.';

const ownCheckbox = (panel: ReturnType<Page['getByRole']>, title: string) =>
  panel.getByRole('list', { name: 'Your own defect checks' }).getByRole('checkbox', { name: title });

// The shorter check screen keeps the before-filing checklist in its one fold; one press opens it (and it stays open
// while the draft stays on screen).
const openMore = async (page: Page): Promise<void> => {
  const more = page.getByRole('button', { name: 'More checks and settings' });
  // The fold stays open while the draft stays on screen, so a revisit finds it already open.
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
};

// The panel sits inside the closed "Court formats (advanced)" fold, so open the fold first when it is shut.
const openDefectChecks = async (page: Page): Promise<ReturnType<Page['getByRole']>> => {
  await openSettings(page);
  const panel = page.getByRole('region', { name: 'Registry defect checks' });
  if (!(await panel.isVisible())) await page.getByText('Court formats (advanced)', { exact: true }).click();
  await expect(panel).toBeVisible();
  return panel;
};

test('an own defect check appears at the end of the pre-download checklist and switching it off hides it', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);

  const settingsPanel = await openDefectChecks(page);
  await settingsPanel.getByLabel('Short title', { exact: true }).fill(OWN_TITLE);
  await settingsPanel.getByLabel('Description', { exact: true }).fill(OWN_DESCRIPTION);
  await settingsPanel.getByRole('button', { name: 'Add check' }).click();
  const ownList = settingsPanel.getByRole('list', { name: 'Your own defect checks' });
  await expect(ownList).toContainText(OWN_TITLE);
  await expect(ownList).toContainText(OWN_DESCRIPTION);
  await expect(ownCheckbox(settingsPanel, OWN_TITLE)).toBeChecked();

  const draftTitle = 'Invented defect checklist writ';
  await openNewDraft(page, draftTitle);
  await openTab(page, 'Check and download');
  await openMore(page);
  const checklist = page.getByRole('region', { name: 'Before filing' });
  await expect(checklist).toBeVisible();
  const boxes = checklist.getByRole('checkbox');
  const ownBox = checklist.getByRole('checkbox', { name: OWN_TITLE });
  await expect(ownBox).toBeVisible();
  const count = await boxes.count();
  expect(count).toBeGreaterThan(1);
  await expect(boxes.nth(count - 1)).toHaveAttribute('aria-label', OWN_TITLE);
  await expect(checklist).toContainText(OWN_DESCRIPTION);
  await expect(checklist).toContainText('Your own check');

  // Switching the own check off in Settings hides it from the pre-download checklist.
  const offPanel = await openDefectChecks(page);
  await ownCheckbox(offPanel, OWN_TITLE).uncheck();
  await expect(ownCheckbox(offPanel, OWN_TITLE)).not.toBeChecked();

  await reopenDraft(page, draftTitle, 'Check and download');
  await openTab(page, 'Check and download');
  await openMore(page);
  const checklistAgain = page.getByRole('region', { name: 'Before filing' });
  await expect(checklistAgain).toBeVisible();
  await expect(checklistAgain.getByRole('checkbox', { name: OWN_TITLE })).toHaveCount(0);
});
