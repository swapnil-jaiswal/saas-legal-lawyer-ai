// N7 at the screen: a failed model call leaves the draft uncounted, and the meter reads the relay again with no page
// reload. The relay here is a fake, and it answers /v1/me with the two numbers a month turns over: the drafts that
// answered before, and the same number after a call that failed, because a failed call counts nothing.
import { expect, test, type Page } from '@playwright/test';
import { openSettings, BARE_FACTS, NAME_A, NAME_B, addParty, fakeWorld, openNewDraft, openStep, showDrafts, signIn } from './fixtures/flow';

const MONTH = '2026-12';

/** What /v1/me answers: the same two counted drafts every time, since nothing that fails may add one. */
const me = (used: number) => ({
  email: ['advocate', 'example.com'].join('@'),
  month: MONTH,
  usage: {
    month: MONTH,
    drafts: { used, limit: 10, remaining: 10 - used },
    summaryReview: { used: 0, limit: 15, remaining: 15 },
  },
  limits: { pagesPerDocument: 40, followUpsPerDocument: 10, followUpWarnRemaining: 3 },
});

/** The meter's one sentence for the drafts of the month. */
const meter = (page: Page) => page.getByText(/\d+ of 10 drafts/);

test('a failed call counts no draft, and the meter is read again with no reload', async ({ page }) => {
  // Two drafts answered earlier this month, so the meter has a number to keep.
  await fakeWorld(page);
  let meCalls = 0;
  let modelCalls = 0;
  let loads = 0;
  page.on('load', () => { loads += 1 });
  await page.route('**/v1/me', async (route) => {
    meCalls += 1;
    const origin = (await route.request().headerValue('origin')) ?? 'http://127.0.0.1:5570';
    await route.fulfill({
      status: 200,
      headers: { 'Access-Control-Allow-Origin': origin, 'Content-Type': 'application/json', Vary: 'Origin' },
      body: JSON.stringify(me(2)),
    });
  });
  // The model fails: an upstream error after the call was made.
  await page.route('**/v1/model', async (route) => {
    modelCalls += 1;
    const origin = (await route.request().headerValue('origin')) ?? 'http://127.0.0.1:5570';
    await route.fulfill({
      status: 502,
      headers: { 'Access-Control-Allow-Origin': origin, 'Content-Type': 'application/json', Vary: 'Origin' },
      body: JSON.stringify({ error: { code: 'upstream_error', message: 'The model could not answer this request.' } }),
    });
  });

  await page.goto('/');
  await signIn(page);
  // Final design polish: the meter lives in Settings.
  await openSettings(page);
  await expect(meter(page)).toContainText('2 of 10 drafts');

  // One draft, one call that fails.
  await openNewDraft(page, 'Notice of the invented appeal');
  await addParty(page, NAME_A);
  await addParty(page, NAME_B);
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await openStep(page, 'Questions about the case');
  await expect(page.getByRole('heading', { name: 'The interview' })).toBeVisible();
  await page.getByRole('button', { name: 'Not applicable' }).click();
  await page.getByRole('button', { name: 'Next topic' }).click();
  await openStep(page, 'The order and the facts');
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  // Stage 6 shows the confirmation as the "Check what will be sent" sheet, not a tab.
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm and send' }).click();

  // The call was made and the relay was asked about the month again, without the page being loaded again.
  await expect.poll(() => modelCalls).toBe(1);
  await expect.poll(() => meCalls).toBeGreaterThan(1);
  expect(loads).toBe(1);

  // Back in the list the meter shows the relay's own number for the month: the failed call added nothing.
  await showDrafts(page);
  await openSettings(page);
  await expect(meter(page)).toContainText('2 of 10 drafts');
});
