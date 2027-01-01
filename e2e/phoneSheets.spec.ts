// Phone sheets (mobile review items 1 and 15) at 390 x 844. Only the outside world is faked (fixtures/flow.ts); the
// app, its masking and its sheets are the real ones.
//   Item 1: in the send sheet a word typed into "Word or name to hide" keeps "Confirm and send" off, with the line
//   that says why; Enter in the box presses "Hide this word"; the Confirm row is the sheet's own foot, outside the
//   part that scrolls, so it stays on screen and covers nothing. Nothing reaches the model until Confirm and send.
//   Item 15: a full-screen sheet adds one history entry; the system Back closes it and leaves the page behind where it
//   was; on the send sheet Back is Cancel and sends nothing, and a word left in the box is there again, still waiting,
//   when the sheet is opened again (review 15). On a laptop the sheet adds no entry.
import { expect, test, type Page } from '@playwright/test';
import {
  addParty, BARE_FACTS, expectNoHorizontalScroll, fakeWorld, NAME_A, NAME_B, openNewDraft, openStep, signIn,
  type World,
} from './fixtures/flow';
import { answerNoNames } from './nameQuestion';

const PHONE = { width: 390, height: 844 };
const PLACE_WORD = 'Kelvar';
// One word: a pair of unknown capitalised words is hidden by itself, and these tests are about a word hidden by hand.
const FACTS = `${BARE_FACTS} The order was passed at ${PLACE_WORD}.`;
const WAITS = 'Hide this word or clear the box before sending.';

const modelCalls = (world: World): number => world.sent.filter((s) => s.path === '/v1/model').length;

/** Signed in, a new draft with two parties and the facts typed in, on the step that sends them. */
const draftWithFacts = async (page: Page, title: string): Promise<World> => {
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, title);
  await addParty(page, NAME_A);
  await addParty(page, NAME_B, 'Respondent');
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(FACTS);
  return world;
};

const openSendSheet = async (page: Page) => {
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
  return sheet;
};

// Browser code is a string: the e2e programme has no DOM types (tsconfig.json), as in the other specs.

/** The system Back, as the phone's own Back gesture gives it. */
const systemBack = (page: Page): Promise<void> => page.evaluate<void>('void window.history.back()');

/** Whether the browser stands on a sheet's own history entry. */
const onSheetEntry = (page: Page): Promise<boolean> => page.evaluate<boolean>(`(() => {
  const state = window.history.state;
  return state !== null && typeof state === 'object' && typeof state.arziSheet === 'number';
})()`);

const scrollY = (page: Page): Promise<number> => page.evaluate<number>('window.scrollY');

/** Whether the element at the centre of the selector's box is that element (or inside it). */
const answersAtCentre = (page: Page, selector: string): Promise<boolean> => page.evaluate<boolean>(`((sel) => {
  const el = document.querySelector(sel);
  if (el === null) return false;
  const box = el.getBoundingClientRect();
  const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  return hit !== null && (hit === el || el.contains(hit));
})(${JSON.stringify(selector)})`);

test.describe('phone sheets at 390 x 844', () => {
  test('send sheet: a waiting word keeps Confirm and send off, Enter hides it, the foot stays put', async ({ page }) => {
    await page.setViewportSize(PHONE);
    const world = await draftWithFacts(page, 'Invented phone send sheet');
    const sheet = await openSendSheet(page);
    await expectNoHorizontalScroll(page, PHONE.width, 'Send sheet');
    // The place word is asked about first; said to be no name, it is hidden by hand below.
    await answerNoNames(sheet);

    const confirm = sheet.getByRole('button', { name: 'Confirm and send' });
    const foot = sheet.locator('.side-sheet__foot');
    const body = sheet.locator('.side-sheet__body');
    // The Confirm row is the sheet's foot, not part of the scrolling body, and it is on screen from the start.
    await expect(foot.getByRole('button', { name: 'Confirm and send' })).toBeVisible();
    await expect(foot.getByRole('button', { name: 'Cancel' })).toBeVisible();
    await expect(body.getByRole('button', { name: 'Confirm and send' })).toHaveCount(0);
    await expect(confirm).toBeInViewport({ ratio: 1 });
    await expect(confirm).toBeEnabled();

    // A word in the box: Confirm is off, and the line says why, beside the button.
    const box = sheet.getByRole('textbox', { name: 'Word or name to hide' });
    await box.fill(PLACE_WORD);
    await expect(confirm).toBeDisabled();
    await expect(foot.getByText(WAITS)).toBeVisible();
    await confirm.click({ force: true });
    expect(modelCalls(world)).toBe(0);

    // The box and "Hide this word" are never under the foot: scrolled into view, each answers at its own centre.
    const hideButton = sheet.getByRole('button', { name: 'Hide this word' });
    await hideButton.scrollIntoViewIfNeeded();
    const hideBox = await hideButton.boundingBox();
    const footBox = await foot.boundingBox();
    expect(hideBox).not.toBeNull();
    expect(footBox).not.toBeNull();
    expect(hideBox!.y + hideBox!.height).toBeLessThanOrEqual(footBox!.y + 0.5);
    expect(await answersAtCentre(page, '.side-sheet__body input[type="text"]')).toBe(true);

    // The foot stays at the sheet's foot while the body scrolls under it.
    const confirmAt = (await confirm.boundingBox())!.y;
    await body.evaluate('(el) => { el.scrollTop = el.scrollHeight; }');
    expect((await confirm.boundingBox())!.y).toBe(confirmAt);
    await body.evaluate('(el) => { el.scrollTop = 0; }');
    expect((await confirm.boundingBox())!.y).toBe(confirmAt);
    const footBottom = footBox!.y + footBox!.height;
    expect(footBottom).toBeLessThanOrEqual(PHONE.height + 0.5);

    // Enter presses "Hide this word": the box empties, the word leaves the masked text, and once the preview is made
    // again Confirm comes back on. Still nothing has been sent.
    await box.focus();
    await page.keyboard.press('Enter');
    await expect(box).toHaveValue('');
    await expect(sheet.getByText(new RegExp(`${PLACE_WORD}`)).and(sheet.getByRole('status')).first()).toBeVisible();
    await expect(sheet.getByRole('region', { name: 'Masked text' })).not.toContainText(PLACE_WORD);
    await expect(foot.getByText(WAITS)).toHaveCount(0);
    await expect(confirm).toBeEnabled();
    expect(modelCalls(world)).toBe(0);

    // Clearing the box is the other way out: type, see it held, clear, and it is free again.
    await box.fill('Mandi');
    await expect(confirm).toBeDisabled();
    await box.fill('');
    await expect(confirm).toBeEnabled();

    await confirm.click();
    await expect(sheet).toBeHidden();
    await expect.poll(() => modelCalls(world)).toBe(1);
    expect(world.sent.filter((s) => s.path === '/v1/model').every((s) => !s.body.includes(PLACE_WORD))).toBe(true);
  });

  test('system Back closes a full-screen sheet, leaves the page as it was, and sends nothing', async ({ page }) => {
    await page.setViewportSize(PHONE);
    const world = await draftWithFacts(page, 'Invented phone back');

    // The party sheet: its own entry at the same address, closed by Back, the page and its place unchanged, the focus
    // back on the opener. (history.length cannot count it: a push drops the forward entries the closed sheets of
    // addParty left. The last Back below proves there was only one entry per sheet.)
    await openStep(page, 'Parties');
    const add = page.getByRole('button', { name: 'Add party' });
    await add.scrollIntoViewIfNeeded();
    const url = page.url();
    const before = await scrollY(page);
    expect(await onSheetEntry(page)).toBe(false);
    await add.click();
    const partySheet = page.getByRole('dialog');
    await expect(partySheet).toBeVisible();
    await expect.poll(() => onSheetEntry(page)).toBe(true);
    expect(page.url()).toBe(url);
    await systemBack(page);
    await expect(partySheet).toBeHidden();
    expect(await onSheetEntry(page)).toBe(false);
    expect(page.url()).toBe(url);
    await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
    // Back does what Close does: the focus goes back to the page (the new row's Edit button, as PartyRegister says).
    expect(await page.evaluate<boolean>(`(() => {
      const el = document.activeElement;
      return el !== null && el !== document.body && el.tagName === 'BUTTON' && el.closest('main') !== null;
    })()`)).toBe(true);
    expect(await scrollY(page)).toBe(before);

    // The send sheet: Back is Cancel. The sheet closes, nothing goes to the model, the facts stay as typed.
    await openStep(page, 'The order and the facts');
    const sendSheet = await openSendSheet(page);
    await sendSheet.getByRole('textbox', { name: 'Word or name to hide' }).fill(PLACE_WORD);
    await systemBack(page);
    await expect(sendSheet).toBeHidden();
    expect(page.url()).toBe(url);
    await expect(page.getByLabel('Bare facts')).toHaveValue(FACTS);
    await expect(page.getByRole('button', { name: 'Check what will be sent' })).toBeFocused();
    await page.waitForTimeout(300);
    expect(modelCalls(world)).toBe(0);

    // The word left in the box is held for this matter (review 15): reopened, the sheet shows it still waiting, with
    // Confirm and send off and the line that says why. Nothing was hidden or sent by itself; Cancel keeps it too.
    for (const shut of ['Back', 'Cancel'] as const) {
      const again = await openSendSheet(page);
      await expect(again.getByRole('textbox', { name: 'Word or name to hide' })).toHaveValue(PLACE_WORD);
      await expect(again.getByRole('button', { name: 'Confirm and send' })).toBeDisabled();
      await expect(again.locator('.side-sheet__foot').getByText(WAITS)).toBeVisible();
      await expect(again.getByRole('region', { name: 'Masked text' })).toContainText(PLACE_WORD);
      if (shut === 'Back') {
        await expect.poll(() => onSheetEntry(page)).toBe(true);
        await systemBack(page);
      } else {
        await again.getByRole('button', { name: 'Cancel' }).click();
      }
      await expect(again).toBeHidden();
      await expect.poll(() => onSheetEntry(page)).toBe(false);
      expect(page.url()).toBe(url);
    }
    expect(modelCalls(world)).toBe(0);

    // Each sheet took one entry and gave it back: the next Back is the app's own and leaves the draft.
    await systemBack(page);
    await expect.poll(() => page.url()).not.toBe(url);
    await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveCount(0);
    expect(modelCalls(world)).toBe(0);
  });

  test('a sheet closed by its own button leaves no step behind', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await draftWithFacts(page, 'Invented phone close');
    const url = page.url();
    const sheet = await openSendSheet(page);
    await sheet.getByRole('button', { name: 'Cancel' }).click();
    await expect(sheet).toBeHidden();
    await expect.poll(() => onSheetEntry(page)).toBe(false);
    expect(page.url()).toBe(url);
    // One Back now leaves the draft: no dead step was left by the closed sheet.
    await systemBack(page);
    await expect.poll(() => page.url()).not.toBe(url);
  });

  test('on a laptop the side sheet is not full-screen and adds no history entry', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 860 });
    await draftWithFacts(page, 'Invented laptop sheet');
    const url = page.url();
    const laptopSheet = await openSendSheet(page);
    await expect(page.getByRole('dialog')).toHaveAttribute('aria-modal', 'false');
    // The laptop layout is unchanged: the Confirm row stays in the sheet's body, and the foot stays empty.
    await expect(laptopSheet.locator('.side-sheet__body').getByRole('button', { name: 'Confirm and send' })).toBeVisible();
    await expect(laptopSheet.locator('.side-sheet__foot > *')).toHaveCount(0);
    await page.waitForTimeout(100);
    expect(await onSheetEntry(page)).toBe(false);
    expect(page.url()).toBe(url);
  });
});
