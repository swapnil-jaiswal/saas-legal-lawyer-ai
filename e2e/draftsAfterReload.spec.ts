// After a reload the draft named in the address waits for the list of drafts. A press on Drafts while it waits, or in
// the very moment the list arrives, is the advocate's latest wish: the waiting draft must not come in front of the
// list again. The press is made at each of the first changes of the page in turn, so no moment is left to chance.
import { expect, test, type Page } from '@playwright/test';
import { fakeWorld, openNewDraft, signIn } from './fixtures/flow';

const TITLE = 'Invented quick press';
const MOMENTS = 8;

// Runs in the page. Presses Drafts at the chosen change, and notes every place the button stands at.
const IN_PAGE = `(() => {
  window.changes = 0;
  window.pressed = false;
  window.places = [];
  const moment = Number(window.sessionStorage.getItem('test-press-moment') || '-1');
  const button = () => Array.from(document.querySelectorAll('nav[aria-label="Main"] button'))
    .find((one) => (one.textContent || '').trim() === 'Drafts');
  const note = () => {
    const nav = button();
    if (nav !== undefined) {
      const box = nav.getBoundingClientRect();
      const place = Math.round(box.x) + ' wide ' + Math.round(box.width);
      if (window.places[window.places.length - 1] !== place) window.places.push(place);
    }
    window.requestAnimationFrame(note);
  };
  window.requestAnimationFrame(note);
  new MutationObserver(() => {
    const nav = button();
    if (nav === undefined || document.querySelector('main h1') === null) return;
    const now = window.changes;
    window.changes += 1;
    if (now !== moment || window.pressed) return;
    window.pressed = true;
    nav.click();
  }).observe(document, { childList: true, subtree: true, attributes: true });
})()`;

const signInAgain = async (page: Page): Promise<void> => {
  const gsi = page.getByRole('button', { name: 'Sign in with Google (test)' });
  const one = page.getByRole('button', { name: 'Continue with Google' });
  await expect(gsi.or(one).first()).toBeVisible({ timeout: 15_000 });
  if (await gsi.isVisible()) await gsi.click();
  else await one.click();
};

const openedDraft = async (page: Page): Promise<string> => {
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, TITLE);
  await expect(page).toHaveURL(/#\/draft\//);
  await page.addInitScript(IN_PAGE);
  return new URL(page.url()).hash;
};

test('a press on Drafts right after a reload keeps the list in front, whatever the moment', async ({ page }) => {
  test.slow();
  const address = await openedDraft(page);
  for (let moment = 0; moment < MOMENTS; moment += 1) {
    await page.evaluate(`window.sessionStorage.setItem('test-press-moment', '${String(moment)}');
      window.history.replaceState(window.history.state, '', ${JSON.stringify(address)});`);
    await page.reload();
    await signInAgain(page);
    await expect.poll(() => page.evaluate<boolean>('window.pressed')).toBe(true);
    // Long enough for a late opening to show itself.
    await page.waitForTimeout(700);
    await expect(page.getByRole('tablist', { name: 'Workspace' }), `pressed at change ${String(moment)}`).toBeHidden();
    await expect(page.getByRole('main').getByRole('button', { name: TITLE }).first()).toBeVisible();
  }
});

test('on a laptop the Drafts button does not move sideways while the draft opens after a reload', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openedDraft(page);
  await page.reload();
  await signInAgain(page);
  await expect(page.getByRole('tablist', { name: 'Workspace' })).toBeVisible();
  await page.waitForTimeout(300);
  expect(await page.evaluate<string[]>('window.places')).toHaveLength(1);
});
