// End-to-end at 1280 px: closing the app and coming back the next day. The start page shows the last draft and its
// stage, Continue opens it at the Brief step and scroll place it was left at, and the court and My details already
// known are shown as filled lines, never asked again. Every name is made up; the only email is advocate@example.com.
import { expect, test } from '@playwright/test';
import { fakeWorld, openNewDraft, openStep, setCaseDetail, signIn } from './fixtures/flow';

const TITLE = 'Invented return visit writ';

test.setTimeout(60000);
test('coming back the next day: start page, same place, nothing known asked again', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 500 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, TITLE);

  // Court and My details are filled in the draft; the court starts from the template and is kept as a filled line.
  await openStep(page, 'Court and counsel');
  await setCaseDetail(page, 'Advocate name', 'Adv. I. Returnfield');
  await expect(page.getByText(/^Court: Allahabad High Court/)).toBeVisible();

  // Type the facts on the order step, then leave the draft on the Check facts and dates step, scrolled down to it.
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill('Invented facts typed on the first day.');
  await openStep(page, 'Check facts and dates');
  await page.evaluate('window.scrollTo(0, 300)');
  await page.waitForTimeout(300);

  // The place is kept on this device under the draft's own id.
  const hash = new URL(page.url()).hash;
  const id = /^#\/draft\/([A-Za-z0-9_-]+)\//.exec(hash)?.[1] ?? '';
  expect(id).not.toBe('');
  const kept = await page.evaluate<string>(`window.localStorage.getItem('arzi.place.${id}')`);
  expect(kept).toContain('"step":"facts"');
  expect(kept).toContain('"scrollTarget":"step-facts"');
  const savedY = (JSON.parse(kept ?? '{}') as { scrollY?: number }).scrollY ?? 0;
  expect(savedY).toBeGreaterThan(60);

  // Close the app and open the start page again the next day.
  await page.goto('/');
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Dates due' })).toBeVisible();
  await expect(page.getByText(TITLE).first()).toBeVisible();
  await page.getByRole('button', { name: /^Continue · Brief$/ }).click();

  // The same place: the Facts step and the scroll target it was left at.
  await expect(page.locator('.entry-steps__pane:not([hidden])')).toHaveAttribute('id', 'step-facts');
  await expect.poll(() => page.evaluate<number>('(() => Math.round(window.scrollY))()')).toBeGreaterThanOrEqual(savedY - 2);

  // Nothing already known is asked again: Court and the advocate's name show as filled lines, never blank boxes.
  await openStep(page, 'Court and counsel');
  await expect(page.getByText(/^Court: Allahabad High Court/)).toBeVisible();
  await expect(page.getByText(/^Advocate name: Adv\. I\. Returnfield$/)).toBeVisible();
  await expect(page.getByLabel('Court', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Advocate name', { exact: true })).toHaveCount(0);
  // The typed facts are still there too.
  await openStep(page, 'The order and the facts');
  await expect(page.getByLabel('Bare facts')).toHaveValue('Invented facts typed on the first day.');
});
