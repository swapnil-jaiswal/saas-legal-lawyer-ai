// One keyboard walk over the whole way, 1280 px: the test sign-in, a new draft, the Brief (the order and the facts,
// the questions about the case, the parties), the check what will be sent sheet, one drafted section, its approval,
// and Check and download. Every stop on the way is drawn and shows the focus, nothing is a trap, no focus is lost when
// a sheet closes or a step changes, and Escape closes the sheet on top. Invented data only; only the outside world is
// faked (fixtures/flow.ts).
import { stat } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { BARE_FACTS, fakeWorld, fillRequiredSections, NAME_A, NAME_B, NAME_PARTS, signedInReady } from './fixtures/flow';

const SIGN_IN_BUTTON = /Sign in with Google \(test\)/;
const SAME_STOP_LIMIT = 8;

interface Stop {
  index: number;
  what: string;
  ring: boolean;
  visible: boolean;
  innerFocus: boolean;
}

interface Walk {
  stops: Stop[];
  reached: boolean;
}

const focusedStop = (page: Page, index: number): Promise<Stop | null> =>
  page.evaluate<Stop | null>(`(() => {
    const el = document.activeElement;
    if (el === null) return { index: ${index}, what: '(nothing)', ring: false, visible: false, innerFocus: false };
    if (el === document.body) return { index: ${index}, what: '(body)', ring: false, visible: false, innerFocus: false };
    const css = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    const labelled = el.id === '' ? null : document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
    const labelIds = (el.getAttribute('aria-labelledby') || '').trim();
    const labelledBy = labelIds === ''
      ? ''
      : labelIds.split(' ').filter((id) => id !== '').map((id) => (document.getElementById(id) || {}).textContent || '').join(' ');
    const name = (el.getAttribute('aria-label') || labelledBy || (labelled && labelled.textContent) || el.textContent || '').trim();
    const outline = css.outlineStyle !== 'none' && css.outlineWidth !== '0px' && css.outlineWidth !== '';
    const ring = outline || (css.boxShadow !== '' && css.boxShadow !== 'none');
    const holder = el.tagName.toLowerCase() + (el.getAttribute('role') === null ? '' : '[role=' + el.getAttribute('role') + ']');
    return { index: ${index}, what: holder + ' "' + name.slice(0, 60) + '"',
      ring: ring, visible: box.width > 0 && box.height > 0 && css.visibility !== 'hidden',
      innerFocus: !el.matches(':focus') };
  })()`);

const walkTo = async (page: Page, name: RegExp, opts: { key?: 'Tab' | 'Shift+Tab'; max?: number } = {}): Promise<Walk> => {
  const key = opts.key ?? 'Tab';
  const max = opts.max ?? 400;
  const stops: Stop[] = [];
  let same = 0;
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press(key);
    const stop = await focusedStop(page, i);
    if (stop === null) break;
    if (stop.what !== '(body)') {
      expect(stop.visible, `${key} stop ${i} is drawn: ${stop.what}`).toBe(true);
      if (!stop.innerFocus) expect(stop.ring, `${key} stop ${i} shows the focus: ${stop.what}`).toBe(true);
    }
    stops.push(stop);
    if (stops.length > 1 && stops[stops.length - 2]?.what === stop.what) same += 1;
    else same = 0;
    expect(same, `the focus is stuck on ${stop.what} after ${same + 1} presses of ${key}`).toBeLessThan(SAME_STOP_LIMIT);
    if (name.test(stop.what)) return { stops, reached: true };
  }
  const trail = stops.slice(-25).map((stop) => stop.what).join(' -> ');
  throw new Error(`${key} never reached ${String(name)} in ${max} presses; last stops: ${trail}`);
};

// The focus is never lost after an action and its stop is drawn and shows the focus.
const expectFocusKept = async (page: Page, message: string): Promise<Stop> => {
  const stop = await focusedStop(page, 0);
  expect(stop?.what, message).not.toBe('(body)');
  expect(stop?.visible, `${message}: the stop is drawn`).toBe(true);
  if (stop?.innerFocus !== true) expect(stop?.ring, `${message}: the stop shows the focus`).toBe(true);
  return stop as Stop;
};

const openTabByKeyboard = async (page: Page, name: string): Promise<void> => {
  const tabs: readonly string[] = ['Brief', 'Draft', 'Authorities', 'Check and download'];
  const tabNow = async (): Promise<string> => (await focusedStop(page, 0))?.what ?? '';
  await walkTo(page, /^button\[role=tab\] "(Brief|Draft|Authorities|Check and download)"$/, { max: 300 });
  for (let i = 0; i < tabs.length; i += 1) {
    if ((await tabNow()) === `button[role=tab] "${name}"`) break;
    await page.keyboard.press('ArrowRight');
  }
  expect(await tabNow(), `the arrow keys reached the ${name} tab`).toBe(`button[role=tab] "${name}"`);
  await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true');
};

test('keyboard only: sign in, new draft, facts, questions, one section, approve, Check and download', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  const world = await fakeWorld(page);
  await page.goto('/');

  // 1. The test sign-in, by keyboard.
  await expect(page.getByRole('button', { name: SIGN_IN_BUTTON })).toBeVisible();
  await walkTo(page, SIGN_IN_BUTTON, { max: 5 });
  await page.keyboard.press('Enter');
  await signedInReady(page);

  // 2. A new draft from the Drafts screen, by keyboard.
  await walkTo(page, /^button "Drafts"$/, { max: 20 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Drafts', exact: true })).toBeVisible();
  await walkTo(page, /^input "Case title"$/, { max: 20 });
  const title = 'Invented keyboard walk writ';
  await page.keyboard.type(title);
  await walkTo(page, /^button "Create and open draft"$/, { max: 20 });
  await page.keyboard.press('Space');
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: title, exact: true }).first()).toBeVisible();

  // 3. The Brief: the order and the facts step from the rail, the bare facts typed.
  await walkTo(page, /^button "The order and the facts/, { max: 120 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: /^The order and the facts/ }).first()).toBeVisible();
  await walkTo(page, /^textarea "Bare facts"$/, { max: 60 });
  await page.keyboard.type(BARE_FACTS);

  // 4. Two parties, each from its own sheet, one on each side; Escape closes the sheet and the focus returns to the
  //    button that opened it.
  for (const [index, name] of [NAME_A, NAME_B].entries()) {
    await walkTo(page, /^button "Parties/, { max: 120 });
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: /^Parties/ }).first()).toBeVisible();
    await walkTo(page, /^button "Add another person"$/, { max: 40 });
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await expect(page.getByLabel('Name', { exact: true }).last()).toBeFocused();
    await page.keyboard.type(name);
    await page.keyboard.press('Tab');
    const role = page.getByLabel('Choose the role').last();
    await expect(role).toBeFocused();
    for (let n = 0; n <= index; n += 1) await page.keyboard.press('ArrowDown');
    await expect(role).toHaveValue(index === 0 ? 'petitioner' : 'respondent');
    if (index === 0) {
      // Enter closes the sheet (its own Close button is reached with Shift+Tab); the focus stays on the page, drawn.
      await walkTo(page, /^button "Close"$/, { key: 'Shift+Tab', max: 10 });
      await page.keyboard.press('Enter');
      await expect(sheet).toBeHidden();
      const back = await focusedStop(page, 0);
      expect(back?.what, 'closing the sheet keeps the focus on a button of the page').toMatch(/^button /);
      expect(back?.ring, 'the focus is drawn after the sheet closes').toBe(true);
    } else {
      // Escape closes the sheet too, and never leaves the keyboard on the body.
      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();
      const back = await focusedStop(page, 0);
      expect(back?.what, 'Escape keeps the focus on a button of the page').toMatch(/^button /);
      expect(back?.ring, 'the focus is drawn after Escape closes the sheet').toBe(true);
    }
  }

  // 5. The questions about the case: one topic answered, the next topic shown, the focus kept on a drawn button.
  await walkTo(page, /^button "Questions about the case/, { max: 120 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'The interview' })).toBeVisible();
  await walkTo(page, /^button "Next topic"$/, { max: 120 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('navigation', { name: 'Topics' })
    .getByRole('button', { name: 'Maintainability and alternative remedy' })).toHaveAttribute('aria-current', 'true');
  const afterTopic = await focusedStop(page, 0);
  expect(afterTopic?.what, 'the focus stays drawn after the topic changes').toMatch(/^button /);
  expect(afterTopic?.ring).toBe(true);

  // 6. Send from the order step: the preview sheet takes the focus, Escape closes it and gives the focus back, then
  //    Enter on the same button again, Tab to Confirm and send and Enter: the model is called once.
  await walkTo(page, /^button "The order and the facts/, { max: 200 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: /^The order and the facts/ }).first()).toBeVisible();
  await walkTo(page, /^button "Check what will be sent"$/, { max: 120 });
  await page.keyboard.press('Enter');
  const preview = page.getByRole('dialog');
  await expect(preview).toBeVisible();
  await expect(page.getByRole('region', { name: 'Masked text' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(preview).toBeHidden();
  expect((await focusedStop(page, 0))?.what, 'Escape on the preview gives the focus back')
    .toBe('button "Check what will be sent"');
  await page.keyboard.press('Enter');
  await expect(preview).toBeVisible();
  await walkTo(page, /^button "Confirm and send"$/, { max: 60 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect.poll(() => world.sent.filter((s) => s.path === '/v1/model').length).toBe(1);

  // 7. The fact is confirmed from the Facts list, by keyboard.
  await walkTo(page, /^button "Open Check facts and dates"$/, { max: 400 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: /^Check facts and dates/ }).first()).toBeVisible();
  await walkTo(page, /^button "Confirm this fact"/, { max: 200 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('list', { name: 'Facts' }).getByText('Confirmed').first()).toBeVisible();

  // 7b. A row removed with the keyboard hands the focus on: Delete puts it on the note with Undo, Undo brings the
  //     row back with the focus on it, and the fact is still confirmed.
  await walkTo(page, /^button "Delete"$/, { max: 20 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('list', { name: 'Facts' }).getByText(BARE_FACTS)).toHaveCount(0);
  await walkTo(page, /^button "Undo delete"$/, { max: 10 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('list', { name: 'Facts' }).getByText('Confirmed').first()).toBeVisible();
  const restored = await expectFocusKept(page, 'Undo puts the focus back on the restored row');
  expect(restored.what, 'Undo puts the focus back on the restored row').toMatch(/^li /);

  // 8. One section drafted on the Draft stage, with the keyboard only: the preview panel holds the focus, Confirm and
  //    send calls the model, and the card shows the section.
  await openTabByKeyboard(page, 'Draft');
  // The section cards sit behind "Edit sections": reached with Tab, opened with Enter, and it then says it is pressed.
  await walkTo(page, /^button "Edit sections"$/, { max: 200 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Edit sections' })).toHaveAttribute('aria-pressed', 'true');
  await walkTo(page, /^button "Draft this section \S.*"$/, { max: 120 });
  await page.keyboard.press('Enter');
  const panel = page.getByRole('region', { name: 'What will be sent' });
  await expect(panel).toBeVisible();
  const inside = await page.evaluate<boolean>(`(() => {
    const region = [...document.querySelectorAll('[role="region"]')]
      .find((el) => (el.textContent || '').startsWith('What will be sent'));
    return region !== undefined && region.contains(document.activeElement);
  })()`);
  expect(inside, 'the preview panel holds the focus when it opens').toBe(true);
  await walkTo(page, /^button "Confirm and send"$/, { max: 8 });
  await page.keyboard.press('Enter');
  await expect.poll(() => world.sent.filter((s) => s.path === '/v1/model').length).toBe(2);
  await expect.poll(async () => (await focusedStop(page, 0))?.what ?? '', { timeout: 15_000 }).not.toBe('(body)');
  await expectFocusKept(page, 'the focus stays after Confirm and send');

  // 9. The section is approved with the keyboard, and its own state says so in a word.
  await walkTo(page, /^button "Approve/, { max: 120 });
  await page.keyboard.press('Enter');
  await expect.poll(async () => page.getByRole('button', { name: /^Approved/ }).count(), { timeout: 15_000 })
    .toBeGreaterThan(0);
  await expectFocusKept(page, 'the focus is not lost when the section is approved');

  // 10. Check and download, reached by arrow keys on the tab list; the Word file downloads with Enter. The paper
  // still stands open (one filled section is left drafted and not approved), so the screen offers the deliberate
  // "Download anyway", which asks once before it makes the file; a ready paper offers the plain "Download Word file"
  // instead. A new draft stops while a required section is empty; give the required sections text, one unapproved.
  // Blank case details do not keep a paper open.
  await fillRequiredSections(page, title, { leaveOneUnapproved: true });
  await openTabByKeyboard(page, 'Check and download');
  await expect(page.getByRole('heading', { name: 'Export', exact: true })).toBeVisible();
  await walkTo(page, /^button "Download anyway"$/, { max: 80 });
  await expect(page.getByRole('button', { name: 'Download Word file', exact: true })).toHaveCount(0);
  const [file] = await (async () => {
    await page.keyboard.press('Enter');
    const ask = page.getByRole('region', { name: 'Download anyway?' });
    await expect(ask).toBeVisible();
    await expect(ask).toContainText('This paper still stands open:');
    await walkTo(page, /^button "Yes, download anyway"$/, { max: 8 });
    return Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
  })();
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  const path = await file.path();
  expect(path, 'the browser saved the file').not.toBeNull();
  expect((await stat(String(path))).size, 'the file is not empty').toBeGreaterThan(0);

  for (const s of world.sent) for (const n of NAME_PARTS) expect(s.body, `${s.path} carries no name`).not.toContain(n);
  expect(world.escaped, 'no request left the fakes').toEqual([]);
});
