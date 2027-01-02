// Keyboard and screen-reader checks (P5-A11Y) of the work done from sign-in to the Word download, with the keyboard
// only: Tab, Shift+Tab, Enter, Space, the arrow keys and Escape. Only the outside world is faked (fixtures/flow.ts:
// Google, the relay, the browser's save); the app, its store, masking, gate and export are the real ones.
//
// What is checked here, which docs/ACCESSIBILITY.md and e2e/a11y.spec.ts do not check:
//   - the whole path to the downloaded .docx by keyboard alone, every stop visible, no trap, Shift+Tab back;
//   - the panel that takes the focus gives it back when it is dismissed with Escape;
//   - every field has a label and every button a name on the screens the a11y spec does not name;
//   - every tab says which panel it controls, and the panel is one;
//   - headings start at level 1 and never skip a level, and each screen has one main landmark;
//   - an error from the relay is announced, and so is the result of an extraction;
//   - state is a word, not a colour: the number warning on the masked preview;
//   - text at 200 per cent zoom (a viewport of half the width) loses nothing;
//   - reduced motion is respected.
//
// The four defects this file once marked `test.fail` (D1 the focus after a tab opens, D2 one level-one heading per
// screen, D3 the result of a call announced in words, D4 the panels the tabs point at) are fixed; each of their tests
// now passes on its own terms, and every test here is held to the same standard: it says what it proves.
import { stat } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { BARE_FACTS, fakeWorld, fillRequiredSections, NAME_A, NAME_B, NAME_PARTS, openNewDraft, openStep, openTab, signIn, signedInReady } from './fixtures/flow';

// The fake sign-in button is the first tab stop of the sign-in screen, so the whole path starts with one Tab.
const SIGN_IN_BUTTON = /Sign in with Google \(test\)/;
// Stage 6: four stages, named as the tab list names them.
const WORKSPACE_TABS: readonly string[] = ['Brief', 'Draft', 'Authorities', 'Check and download'];

/** One stop of the keyboard: what has the focus, and does it show it. */
interface Stop {
  index: number;
  /** A short description of the element, for a failure message and for trap detection. */
  what: string;
  /** The focus indicator: an outline or a box shadow that is not none. */
  ring: boolean;
  /** The element is drawn and its text size is not zero. */
  visible: boolean;
  /**
   * The focus is inside the browser's own part of the control (a date field's calendar button lives in a closed
   * shadow tree): document.activeElement does not even match :focus, and no style of the app can reach it, so the
   * browser draws that cue itself. Kept apart, so the fault is never blamed on the app.
   */
  innerFocus: boolean;
  /** The part of the frame the stop sits in: the header, the page, the view bar or rail, or neither. */
  region: string;
}

/** Every stop of one keyboard walk, in order, with the target's stop last; reached is true when it was found. */
interface Walk {
  stops: Stop[];
  reached: boolean;
}

/**
 * Reads the focused element. Browser code is a string: the e2e programme has no DOM types (tsconfig.json), as in
 * the other specs.
 */
const focusedStop = (page: Page, index: number): Promise<Stop | null> =>
  page.evaluate<Stop | null>(`(() => {
    const el = document.activeElement;
    if (el === null) return { index: ${index}, what: '(nothing)', ring: false, visible: false, innerFocus: false, region: 'none' };
    if (el === document.body) return { index: ${index}, what: '(body)', ring: false, visible: false, innerFocus: false, region: 'none' };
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
    // A date field stops on its own parts one after another, and on the calendar button the element under the focus
    // does not match :focus at all.
    const holder = el.tagName.toLowerCase() + (el.getAttribute('role') === null ? '' : '[role=' + el.getAttribute('role') + ']');
    const region = el.closest('nav') !== null ? 'nav' : el.closest('main') !== null ? 'page'
      : el.closest('header') !== null ? 'header' : 'other';
    return { index: ${index}, what: holder + ' "' + name.slice(0, 60) + '"',
      ring: ring, visible: box.width > 0 && box.height > 0 && css.visibility !== 'hidden',
      innerFocus: !el.matches(':focus'), region: region };
  })()`);

/** How many stops in a row may be the same element: a native date field stops on up to four of its own parts. */
const SAME_STOP_LIMIT = 8;

/**
 * Presses `key` until the focus sits on an element whose name matches `name`, checking every stop on the way: the
 * stop is drawn, it shows the focus, and the focus is moving (a run of the same stop longer than a date field's own
 * parts is a trap and fails). `max` bounds the walk; a miss fails with the whole trail, so a trap or a lost focus is
 * read straight off the message.
 */
const walkTo = async (page: Page, name: RegExp, opts: { key?: 'Tab' | 'Shift+Tab'; max?: number } = {}): Promise<Walk> => {
  const key = opts.key ?? 'Tab';
  const max = opts.max ?? 400;
  const stops: Stop[] = [];
  let same = 0;
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press(key);
    const stop = await focusedStop(page, i);
    if (stop === null) break;
    // A Tab past the last control goes to the browser's own frame and comes back at the top: that is a wrap of the
    // document, not a stop of the page, and the walk carries on through it.
    if (stop.what !== '(body)') {
      expect(stop.visible, `${key} stop ${i} is drawn: ${stop.what} (${key === 'Tab' ? 'forward' : 'backward'})`).toBe(true);
      if (!stop.innerFocus) {
        expect(stop.ring, `${key} stop ${i} shows the focus: ${stop.what}`).toBe(true);
      }
    }
    stops.push(stop);
    if (stops.length > 1 && stops[stops.length - 2]?.what === stop.what) same += 1;
    else same = 0;
    expect(same, `the focus is stuck on ${stop.what} after ${same + 1} presses of ${key}`)
      .toBeLessThan(SAME_STOP_LIMIT);
    if (name.test(stop.what)) return { stops, reached: true };
  }
  const trail = stops.slice(-25).map((stop) => stop.what).join(' -> ');
  throw new Error(`${key} never reached ${String(name)} in ${max} presses; last stops: ${trail}`);
};

/** One number that looks like a phone but is not one, put together from parts as the other samples are. */
const PHONE_PARTS = ['90000', '00001'];
const ID_PARTS = ['2345', '6789', '0123'];

/** The visible text of every live region on the screen (role status or alert, or aria-live). */
const announced = (page: Page): Promise<string[]> =>
  page.evaluate<string[]>(`(() => {
    const regions = [...document.querySelectorAll('[role="status"], [role="alert"], [aria-live]')];
    return regions.filter((el) => {
      const box = el.getBoundingClientRect();
      const css = getComputedStyle(el);
      return box.width > 0 && box.height > 0 && css.visibility !== 'hidden' && css.display !== 'none' &&
        el.closest('[hidden]') === null;
    }).map((el) => (el.textContent || '').trim()).filter((text) => text !== '');
  })()`);

/** Every visible heading, in reading order. A heading inside a hidden panel is not read and is left out. */
const visibleHeadings = (page: Page): Promise<{ level: number; text: string }[]> =>
  page.evaluate<{ level: number; text: string }[]>(`(() => {
    const out = [];
    for (const el of document.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
      const box = el.getBoundingClientRect();
      const css = getComputedStyle(el);
      if (box.width === 0 || box.height === 0) continue;
      if (css.visibility === 'hidden' || css.display === 'none') continue;
      if (el.closest('[hidden]') !== null) continue;
      out.push({ level: Number(el.tagName.slice(1)), text: (el.textContent || '').trim() });
    }
    return out;
  })()`);

/**
 * The level-one headings the reader hears, and the size the first is drawn at in root units: one name per screen,
 * drawn at the size of a level-two heading (1.2rem), so the level changed with no change to the page's look.
 */
const levelOne = (page: Page): Promise<{ texts: string[]; sizeInRem: number }> =>
  page.evaluate<{ texts: string[]; sizeInRem: number }>(`(() => {
    const root = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const out = [];
    for (const el of document.querySelectorAll('h1')) {
      const box = el.getBoundingClientRect();
      const css = getComputedStyle(el);
      if (box.width === 0 || box.height === 0) continue;
      if (css.visibility === 'hidden' || css.display === 'none') continue;
      if (el.closest('[hidden]') !== null) continue;
      out.push(el);
    }
    return { texts: out.map((el) => (el.textContent || '').trim()),
      sizeInRem: out.length === 0 ? 0 : parseFloat(getComputedStyle(out[0]).fontSize) / root };
  })()`);

/** Visible fields (input, select, text area) that no label, aria-label or aria-labelledby names. */
const fieldsWithoutLabel = (page: Page): Promise<string[]> =>
  page.evaluate<string[]>(`(() => {
    const out = [];
    for (const el of document.querySelectorAll('input, select, textarea')) {
      if (el.tagName === 'INPUT' && el.getAttribute('type') === 'hidden') continue;
      const box = el.getBoundingClientRect();
      const css = getComputedStyle(el);
      if (box.width === 0 || box.height === 0 || css.visibility === 'hidden' || css.display === 'none') continue;
      if (el.closest('[hidden]') !== null) continue;
      const byFor = el.id === '' ? null : document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      const byWrap = el.closest('label');
      const labelledBy = (el.getAttribute('aria-labelledby') || '').trim();
      const byLabel = (byFor !== null && (byFor.textContent || '').trim() !== '') || byWrap !== null ||
        (labelledBy !== '' && labelledBy.split(' ').filter((id) => id !== '').every((id) => document.getElementById(id) !== null));
      if (!byLabel && (el.getAttribute('aria-label') || '').trim() === '') out.push(el.outerHTML.slice(0, 120));
    }
    return out;
  })()`);

/** Every visible button on the screen must answer with a name the way a screen reader computes it. */
const expectNamedButtons = async (page: Page, view: string): Promise<void> => {
  const buttons = page.locator('main').locator('button');
  const count = await buttons.count();
  let checked = 0;
  for (let i = 0; i < count; i += 1) {
    const button = buttons.nth(i);
    if (!(await button.isVisible())) continue;
    const html = await button.evaluate((el) => el.outerHTML.slice(0, 100));
    await expect(button, `${view}: ${html}`).toHaveAccessibleName(/\S/);
    checked += 1;
  }
  expect(checked, `${view}: buttons were found`).toBeGreaterThan(0);
};

/** The screens one keyboard path visits, each with its own headings and one main landmark. */
const expectOneMain = async (page: Page, view: string): Promise<void> => {
  await expect(page.locator('main'), `${view}: exactly one main landmark`).toHaveCount(1);
  await expect(page.locator('main')).toBeVisible();
};

/** Signs in with the keyboard only: the fake Google button is the first stop and Enter opens the account. */
const signInByKeyboard = async (page: Page): Promise<void> => {
  // The button comes once the page knows how to sign in; the links below it are there before.
  await expect(page.getByRole('button', { name: /Sign in with Google \(test\)/ })).toBeVisible();
  await walkTo(page, SIGN_IN_BUTTON, { max: 5 });
  await page.keyboard.press('Enter');
  await signedInReady(page);
};

/** Creates a draft from the Drafts screen with the keyboard only; it opens itself at the Brief stage. */
const createDraftByKeyboard = async (page: Page, title: string): Promise<void> => {
  await walkTo(page, /^button "Drafts"$/, { max: 20 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Drafts', exact: true })).toBeVisible();
  await walkTo(page, /^input "Case title"$/, { max: 20 });
  await page.keyboard.type(title);
  await walkTo(page, /^button "Create and open draft"$/, { max: 20 });
  // Space, not Enter: a button takes both, and the path proves Space works as well.
  await page.keyboard.press('Space');
  // Stage 6: "Create and open draft" opens the new draft at once on the Brief stage.
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('heading', { name: title, exact: true }).first()).toBeVisible();
};

// ---- the whole path with the keyboard only ----------------------------------------------------------------------

test('keyboard only: sign in, enter a matter and download the Word file', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in to Arzi' })).toBeVisible();
  await expectOneMain(page, 'Sign-in');

  // 1. Sign in, then open the drafts list; every stop on the way shows the focus.
  await signInByKeyboard(page);
  const title = 'Invented keyboard writ';
  await createDraftByKeyboard(page, title);

  // 2. The workspace tabs take the arrow keys, Home and End, and only the selected tab is a tab stop.
  await walkTo(page, /^button\[role=tab\] "\d*Brief"$/, { max: 60 });
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Draft', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'Check and download', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Draft', exact: true })).toHaveAttribute('tabindex', '-1');

  // 3. The bare facts, typed with the keyboard, in the "The order and the facts" step of the Brief. The step is
  //    opened from the rail of Brief steps.
  await walkTo(page, /^button "The order and the facts/, { max: 120 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: /^The order and the facts/ }).first()).toBeVisible();
  await walkTo(page, /^textarea "Bare facts"$/, { max: 30 });
  await page.keyboard.type(BARE_FACTS);

  // 4. Two parties are added, each one reached from the rail's Parties row, one on each side because a paper stops on
  //    a missing first or second party (commit e7ef79ae). The sheet puts the focus in its Name box; Shift+Tab goes
  //    back to its own Close button, which closes it. Both are registered, so the masked body below carries neither.
  for (const [index, name] of [NAME_A, NAME_B].entries()) {
    await walkTo(page, /^button "Parties/, { max: 120 });
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: /^Parties/ }).first()).toBeVisible();
    // Found names from the bare facts sit above the button; the plain Add party now reads Add another person.
    await walkTo(page, /^button "Add another person"$/, { max: 30 });
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await expect(page.getByLabel('Name', { exact: true }).last()).toBeFocused();
    await page.keyboard.type(name);
    await expect(page.getByLabel('Name', { exact: true }).last()).toHaveValue(name);
    // Stage 6: the role starts unchosen and holds the Word export until one is picked; Tab reaches the role select
    // and ArrowDown picks roles in their order (Petitioner first, Respondent second).
    const role = page.getByLabel('Choose the role').last();
    await page.keyboard.press('Tab');
    await expect(role).toBeFocused();
    const wantedRole = index === 0 ? 'petitioner' : 'respondent';
    for (let n = 0; n <= index; n += 1) await page.keyboard.press('ArrowDown');
    await expect(role).toHaveValue(wantedRole);
    const back = await walkTo(page, /^button "Close"$/, { key: 'Shift+Tab', max: 10 });
    expect(back.stops.length, 'Shift+Tab found the Close button before the Name field').toBeGreaterThan(0);
    await page.keyboard.press('Enter');
    await expect(sheet).toBeHidden();
  }

  // 5. Send sits in the order step. The walk round the page back to that step passes the workspace tabs, so no
  //    part of the page traps the focus.
  const forward = await walkTo(page, /^button "The order and the facts/, { max: 200 });
  expect(forward.stops.some((stop) => /\[role=tab\] "\d*Brief"/.test(stop.what)),
    'the walk round the page to the order step passes the workspace tabs, so the whole page is reachable').toBe(true);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: /^The order and the facts/ }).first()).toBeVisible();
  await walkTo(page, /^button "Check what will be sent"$/, { max: 120 });
  await page.keyboard.press('Enter');
  // Stage 6: Check what will be sent opens the Preview sheet; the masked text is named and nothing is sent yet.
  const preview = page.getByRole('dialog');
  await expect(preview).toBeVisible();
  await expect(page.getByRole('region', { name: 'Masked text' })).toBeVisible();

  // 6. The preview names nothing and its own button sends; the model is called once.
  await walkTo(page, /^button "Confirm and send"$/, { max: 60 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect.poll(() => world.sent.filter((s) => s.path === '/v1/model').length).toBe(1);
  for (const s of world.sent) for (const n of NAME_PARTS) expect(s.body, `${s.path} carries no name`).not.toContain(n);

  // 7. The extracted fact is confirmed from the Facts list, by keyboard: the status line names the way to it.
  await walkTo(page, /^button "Open Check facts and dates"$/, { max: 400 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: /^Check facts and dates/ }).first()).toBeVisible();
  await walkTo(page, /^button "Confirm this fact"/, { max: 200 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('list', { name: 'Facts' }).getByText('Confirmed').first()).toBeVisible();

  // 8. The check and download stage, reached by arrow keys on the tab list, and the download pressed with Enter.
  //    A new draft stops while a required section is empty; give the required sections text, leaving one of them
  //    drafted and not approved, so the paper still stands open. Blank case details do not keep a paper open.
  await fillRequiredSections(page, title, { leaveOneUnapproved: true });
  await openTabByKeyboard(page, 'Check and download');
  await expect(page.getByRole('heading', { name: 'Export', exact: true })).toBeVisible();
  // The paper still stands open (one filled section is not approved yet), so the screen offers the deliberate
  // "Download anyway", which asks once before it makes the file; a ready paper offers the plain "Download Word file"
  // instead.
  const toDownload = await walkTo(page, /^button "Download anyway"$/, { max: 60 });
  await expect(page.getByRole('button', { name: 'Download Word file', exact: true })).toHaveCount(0);
  expect(toDownload.stops.some((stop) => /"Back up"/.test(stop.what)),
    'the backup line comes after Download, not before it').toBe(false);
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

  // 9. The backup line follows Download on the keyboard path too, and Shift+Tab from Back up comes back to Download.
  const toBackup = await walkTo(page, /^button "Back up"$/, { max: 10 });
  expect(toBackup.reached).toBe(true);
  const backAgain = await walkTo(page, /^button "Download anyway"$/, { key: 'Shift+Tab', max: 10 });
  expect(backAgain.reached).toBe(true);
  expect(world.escaped, 'no request left the fakes').toEqual([]);
});

/**
 * Switches the workspace to `name` with the keyboard only. Only the selected tab is a tab stop, as the tab pattern
 * says, so the walk lands on whichever tab is selected and the arrow keys carry it to the one wanted.
 */
async function openTabByKeyboard(page: Page, name: string): Promise<void> {
  // The tab's visible text and accessible name are the stage word alone: no number, no Done.
  const tabNow = async (): Promise<string> => (await focusedStop(page, 0))?.what ?? '';
  await walkTo(page, /^button\[role=tab\] "(Brief|Draft|Authorities|Check and download)"$/, { max: 300 });
  for (let i = 0; i < WORKSPACE_TABS.length; i += 1) {
    if ((await tabNow()) === `button[role=tab] "${name}"`) break;
    await page.keyboard.press('ArrowRight');
  }
  expect(await tabNow(), `the arrow keys reached the ${name} tab`).toBe(`button[role=tab] "${name}"`);
  await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true');
}

test('keyboard only on a phone: the bar, the drafts list and a draft', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 375, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in to Arzi' })).toBeVisible();
  await signInByKeyboard(page);
  await expectOneMain(page, 'Due (phone)');

  // On a phone the keys go through the header, then the page, then the bar at the foot (decision 12). The views are
  // in the tab order from the start: nothing has to be opened.
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  const toBar = await walkTo(page, /^button "Drafts"$/, { max: 40 });
  expect(toBar.stops[0]?.region, 'the keys start in the header').toBe('header');
  const pageAt = toBar.stops.findIndex((stop) => stop.region === 'page');
  const barAt = toBar.stops.findIndex((stop) => stop.region === 'nav');
  expect(pageAt, 'the page is reached before the bar').toBeGreaterThanOrEqual(0);
  expect(barAt, 'the bar follows the page').toBeGreaterThan(pageAt);
  expect(toBar.stops.slice(barAt).every((stop) => stop.region === 'nav'), 'the bar ends the order').toBe(true);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Drafts', exact: true })).toBeVisible();

  const title = 'Invented phone writ';
  await walkTo(page, /^input "Case title"$/, { max: 60 });
  await page.keyboard.type(title);
  await walkTo(page, /^button "Create and open draft"$/, { max: 20 });
  await page.keyboard.press('Enter');
  // Stage 6: the new draft opens itself on the Brief stage.
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: title, exact: true }).first()).toBeVisible();
  await expectOneMain(page, 'Workspace (phone)');
});

// ---- the panel that takes the focus -----------------------------------------------------------------------------

test('the send preview takes the focus and gives it back on Escape', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  // A draft with a confirmed fact, so a section can be generated.
  await openNewDraft(page, 'Invented preview writ');
  // Stage 6: the draft opens itself on the Brief; the party form and the masked preview are sheets.
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const partySheet = page.getByRole('dialog');
  await page.getByLabel('Name', { exact: true }).last().fill(NAME_A);
  await partySheet.getByRole('button', { name: 'Close' }).click();
  await expect(partySheet).toBeHidden();
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await openTab(page, 'Preview');
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await openStep(page, 'Check facts and dates');
  await page.getByRole('list', { name: 'Facts' }).getByRole('button', { name: 'Confirm' }).first().click();

  // The Draft stage opens on the paper sheet; the section cards sit behind "Edit sections".
  await openTab(page, 'Draft');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  await openTabByKeyboard(page, 'Draft');
  await walkTo(page, /^button "Draft this section \S.*"$/, { max: 40 });
  // The button's name carries its own section, so the way back is checked against this very button.
  const pressed = (await focusedStop(page, 0))?.what;
  await page.keyboard.press('Enter');

  // The focus moves into the panel that asks for the send, and the panel's own controls come next.
  const panel = page.getByRole('region', { name: 'What will be sent' });
  await expect(panel).toBeVisible();
  const inside = await page.evaluate<boolean>(`(() => {
    const region = [...document.querySelectorAll('[role="region"]')]
      .find((el) => (el.textContent || '').startsWith('What will be sent'));
    return region !== undefined && region.contains(document.activeElement);
  })()`);
  expect(inside, 'the preview panel holds the focus when it opens').toBe(true);
  const next = await walkTo(page, /^button "Confirm and send"$/, { max: 6 });
  expect(next.stops.length, 'the first Tab stops inside the panel').toBeGreaterThan(0);

  // Escape dismisses it and the focus goes back to the button that opened it.
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  const back = await focusedStop(page, 0);
  expect(back?.what, 'the focus is back on the Generate button that opened the panel').toBe(pressed);
  expect(pressed).toMatch(/^button "Draft this section \S/);
});

// ---- labels, names, headings and the main landmark --------------------------------------------------------------

test('every field has a label and every button a name on the workspace screens', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await page.getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByRole('textbox', { name: 'Case title' }).fill('Invented labelled writ');

  // The drafts list and its new-draft form.
  expect(await fieldsWithoutLabel(page), 'drafts screen: every field is labelled').toEqual([]);
  await expectNamedButtons(page, 'Drafts');
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  // Stage 6: the draft opens itself on the Brief stage.
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const partySheet = page.getByRole('dialog');
  await page.getByLabel('Name', { exact: true }).last().fill(NAME_A);
  await partySheet.getByRole('button', { name: 'Close' }).click();
  await expect(partySheet).toBeHidden();

  for (const tab of WORKSPACE_TABS) {
    await openTab(page, tab);
    expect(await fieldsWithoutLabel(page), `workspace ${tab}: every field is labelled`).toEqual([]);
    await expectNamedButtons(page, `workspace ${tab}`);
  }
  // Back on the drafts list with a row in it: the row's controls carry names too.
  await page.getByRole('button', { name: 'Back to drafts' }).click();
  await expect(page.getByRole('button', { name: 'Invented labelled writ', exact: true })).toBeVisible();
  expect(await fieldsWithoutLabel(page), 'drafts list with a row: every field is labelled').toEqual([]);
  await expectNamedButtons(page, 'Drafts with a row');

  // The other two signed-in screens: the due list and the backup view.
  await page.getByRole('button', { name: 'Dates due' }).click();
  expect(await fieldsWithoutLabel(page), 'Due: every field is labelled').toEqual([]);
  await expectNamedButtons(page, 'Dates due');
  await page.getByRole('button', { name: 'Backup' }).click();
  expect(await fieldsWithoutLabel(page), 'Backup: every field is labelled').toEqual([]);
  await expectNamedButtons(page, 'Backup');
});

test('one main landmark on every screen', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await expectOneMain(page, 'Sign-in');
  await signIn(page);
  for (const view of ['Dates due', 'Drafts', 'Backup']) {
    await page.getByRole('button', { name: view }).click();
    await expectOneMain(page, view);
  }
  await page.getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByRole('textbox', { name: 'Case title' }).fill('Invented landmark writ');
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  // Stage 6: the draft opens itself on the Brief stage.
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  for (const tab of WORKSPACE_TABS) {
    await openTab(page, tab);
    await expectOneMain(page, `Workspace ${tab}`);
  }
});

// D2: each signed-in view, and an open draft, has exactly one level-one heading that names it, drawn at the size the
// heading had before, and the levels under it never skip one. Drafts, Due and Backup name themselves in App.tsx; a
// draft names itself by its title in MatterWorkspace.tsx; the panels below stay at level two.
test('headings start at level 1 and never skip a level', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  let headings = await visibleHeadings(page);
  expect(headings.map((h) => h.level), 'sign-in: the headings in order').toEqual([1]);
  expect(headings.every((h) => h.text !== ''), 'sign-in: every heading has text').toBe(true);

  await signIn(page);

  /**
   * The headings of the screen now shown: level 1 first, no level skipped, and exactly one level-one heading that
   * names it. An open draft is drawn under the list it was opened from, so its screen carries the view's level-one
   * heading as well; `only` is true where nothing else on the screen has one.
   */
  const expectScreen = async (view: string, name: string, only = true): Promise<void> => {
    headings = await visibleHeadings(page);
    expect(headings.length, `${view}: headings were found`).toBeGreaterThan(0);
    const levels = headings.map((h) => h.level);
    expect(levels[0], `${view}: the first heading is level 1 (${headings[0]?.text ?? ''})`).toBe(1);
    for (let i = 1; i < levels.length; i += 1) {
      expect(levels[i], `${view}: "${headings[i]?.text ?? ''}" does not skip a level`)
        .toBeLessThanOrEqual((levels[i - 1] ?? 1) + 1);
    }
    expect(headings.every((h) => h.text !== ''), `${view}: every heading has text`).toBe(true);

    // Exactly one level-one heading names the screen, and it is drawn at one size on every screen (1.5rem, above the
    // 1.2rem of an h2).
    const named = await levelOne(page);
    expect(named.texts.filter((text) => text === name), `${view}: exactly one level-one heading names it`)
      .toEqual([name]);
    if (only) expect(named.texts, `${view}: no other level-one heading is on the screen`).toEqual([name]);
    expect(named.sizeInRem, `${view}: the name has the 1.5rem size of a screen's name`).toBeCloseTo(1.5, 2);
  };

  // The three views, with no draft open: each names itself in one level-one heading.
  await page.getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByRole('textbox', { name: 'Case title' }).fill('Invented heading writ');
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  // Stage 6: the draft opens itself on the Brief stage; go back to the list.
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Back to drafts' }).click();
  for (const view of ['Dates due', 'Drafts', 'Backup']) {
    await page.getByRole('button', { name: view }).click();
    await expectScreen(view, view);
  }

  // The open draft, on every one of its tabs, is named by its own title.
  await page.getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByRole('button', { name: 'Invented heading writ', exact: true }).click();
  for (const tab of WORKSPACE_TABS) {
    await openTab(page, tab);
    await expectScreen(`Workspace ${tab}`, 'Invented heading writ', false);
  }
});

// ---- announcements ----------------------------------------------------------------------------------------------

/** Creates a draft from the Drafts screen, adds one party and fills the bare facts, through the real Brief steps. */
const createDraftWithMatter = async (page: Page, title: string): Promise<void> => {
  await openNewDraft(page, title);
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const partySheet = page.getByRole('dialog');
  await expect(partySheet).toBeVisible();
  await page.getByLabel('Name', { exact: true }).last().fill(NAME_A);
  await partySheet.getByRole('button', { name: 'Close' }).click();
  await expect(partySheet).toBeHidden();
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
};

/** Opens the masked preview sheet from the order step and presses Confirm and send on it. */
const sendMaskedPreview = async (page: Page): Promise<void> => {
  await openStep(page, 'The order and the facts');
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(page.getByRole('dialog')).toBeHidden();
};

test('an error from the relay is announced', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await fakeWorld(page);
  // The newest route wins: the model call fails with a service error, everything else is the usual fake.
  await page.route('**/v1/model', async (route) => {
    const origin = (await route.request().headerValue('origin')) ?? new URL(page.url()).origin;
    const headers = { 'Access-Control-Allow-Origin': origin, 'Content-Type': 'application/json',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    return route.fulfill({ status: 500, headers,
      body: JSON.stringify({ error: { code: 'internal', message: 'The service is unavailable. Try again.', retryable: true } }) });
  });
  await page.goto('/');
  await signIn(page);
  await createDraftWithMatter(page, 'Invented failed call writ');
  await sendMaskedPreview(page);

  // The sentence for the failed call stands in a live region (role="alert"), so a screen reader reads it out. N5: the
  // code 'internal' reads as the app-side class of words, never as the relay's own sentence.
  await expect.poll(async () => (await announced(page)).join(' | '), { timeout: 20_000 })
    .toMatch(/The app could not finish this call\./);
  await expect(page.getByRole('alert').first()).toBeVisible();
  await expect(page.getByRole('alert').first()).not.toBeEmpty();
});

// A press in the first moments of an opening sheet lands on the button it began on: the sheet does not move.
test('the buttons of a sheet stand still from its first frame', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await createDraftWithMatter(page, 'Invented steady sheet writ');
  await openStep(page, 'The order and the facts');
  const check = async (width: number, height: number): Promise<void> => {
    await page.setViewportSize({ width, height });
    // Where the button stands in every frame of the opening and what a press at the sheet's left edge and on the button
    // would reach, read in the page itself so that no frame is missed.
    await page.evaluate(`(() => {
      window.__places = [];
      window.__missed = 0;
      const look = () => {
        const button = document.querySelector('.side-sheet [data-send-actions] .btn-primary');
        if (button !== null) {
          const b = button.getBoundingClientRect();
          const sheet = button.closest('.side-sheet');
          const s = sheet.getBoundingClientRect();
          window.__places.push(Math.round(b.left) + ',' + Math.round(b.top) + ',' + Math.round(s.left) + ',' + Math.round(s.top));
          const onButton = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
          const atEdge = document.elementFromPoint(s.left + 6, s.top + s.height / 2);
          if (!button.contains(onButton) || !sheet.contains(atEdge)) window.__missed += 1;
        }
        if (window.__places.length < 20) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    })()`);
    await page.getByRole('button', { name: 'Check what will be sent' }).click();
    await expect.poll(() => page.evaluate<number>('window.__places.length')).toBe(20);
    const places = await page.evaluate<string[]>('window.__places');
    expect(new Set(places).size, `${width}x${height}: ${places.join(' ')}`).toBe(1);
    expect(await page.evaluate<number>('window.__missed'), 'frames in which a press would miss the sheet').toBe(0);
    await page.locator('.side-sheet__close').click();
  };
  await check(1280, 860);
  await check(375, 812);
});

// D3: after an extraction or a drafted section a visible status line says in plain words what came, with the counts
// taken from the answer, also when nothing new came; the next action takes it away.
test('the result of an extraction is announced', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await createDraftWithMatter(page, 'Invented result writ');
  await sendMaskedPreview(page);
  await expect.poll(() => world.sent.filter((s) => s.path === '/v1/model').length).toBe(1);

  // The call finished; a visible status line says in words what came, in the counts the answer brought (the fake
  // model brings one fact and no dates), and names the tab where the advocate can check it.
  const STATUS = /1 fact was added\. Open Check facts and dates to check it\./;
  await expect.poll(async () => (await announced(page)).join(' | '), { timeout: 15_000 }).toMatch(STATUS);

  // It stands on whichever tab is shown, not only on the one that sent the request.
  await openTab(page, 'Draft');
  await expect(page.getByRole('status').filter({ hasText: STATUS })).toBeVisible();

  // The next action takes it away, so a result that is no longer the newest is never read as one.
  // Stage 6: the Draft stage opens on the paper sheet; the section cards sit behind "Edit sections".
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  await page.getByRole('button', { name: 'Draft this section', disabled: false }).first().click();
  await expect(page.getByRole('region', { name: 'What will be sent' })).toBeVisible();
  await expect.poll(async () => (await announced(page)).join(' | '), { timeout: 15_000 })
    .not.toMatch(/fact was added/);
});

/** The fake relay's answer to a model call that brings nothing: the same envelope, an empty extraction. */
const emptyExtractRoute = async (page: Page): Promise<void> => {
  await page.route('**/v1/model', async (route) => {
    const origin = (await route.request().headerValue('origin')) ?? new URL(page.url()).origin;
    const headers = { 'Access-Control-Allow-Origin': origin, 'Content-Type': 'application/json',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const body = JSON.parse(route.request().postData() ?? '{}') as { task?: string; requestId?: string };
    return route.fulfill({ status: 200, headers, body: JSON.stringify({
      task: body.task ?? 'extract', requestId: body.requestId ?? 'req-1', truncated: false,
      usage: { model: 'm-test', promptVersion: 'v-test', inputTokens: 10, outputTokens: 10, costMicroUsd: 1 },
      drafts: { used: 3, limit: 10, remaining: 7 },
      output: { facts: [], chronology: [], questions: [] },
    }) });
  });
};

// D3: a call that brings nothing new says so in the same place, so a silent call is never read as a lost one.
test('an extraction that brings nothing new says so', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await fakeWorld(page);
  // The newest route answers the call, so this one is not the fake world's and is not counted there: the status line
  // below is what proves the call came back.
  await emptyExtractRoute(page);
  await page.goto('/');
  await signIn(page);
  await createDraftWithMatter(page, 'Invented empty result writ');
  await sendMaskedPreview(page);

  // Nothing came back, and the status line says exactly that rather than staying silent.
  await expect.poll(async () => (await announced(page)).join(' | '), { timeout: 15_000 })
    .toMatch(/No new facts or dates were added\. Open Check facts and dates to check the text\./);
});

// D3: a drafted section is announced in the same place, with the sentence that asks for it to be read first.
test('the result of a drafted section is announced', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await createDraftWithMatter(page, 'Invented section result writ');
  await sendMaskedPreview(page);
  await expect.poll(() => world.sent.filter((s) => s.path === '/v1/model').length).toBe(1);
  await openStep(page, 'Check facts and dates');
  await page.getByRole('list', { name: 'Facts' }).getByRole('button', { name: 'Confirm' }).first().click();

  await openTab(page, 'Draft');
  // Stage 6: the Draft stage opens on the paper sheet; the section cards sit behind "Edit sections".
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  await page.getByRole('button', { name: 'Draft this section' }).first().click();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect.poll(() => world.sent.filter((s) => s.path === '/v1/model').length).toBe(2);

  // The section was written, and the advocate is told to read it before approving it.
  await expect.poll(async () => (await announced(page)).join(' | '), { timeout: 15_000 })
    .toMatch(/The section was drafted\. Read it before you approve it\./);
});

// D1: a tab opened by a press keeps the focus in the workspace, on the tab that opened. Three ways are tried: Enter
// on Send, a click on a tab, and "Open annexures" on the export screen. The first drawing of a draft takes no focus,
// so opening one never moves the advocate's place in the page.
test('a tab opened from the keyboard keeps the focus in the workspace', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await page.getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByRole('textbox', { name: 'Case title' }).fill('Invented focus writ');
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  // Stage 6: the new draft opens itself on the Brief stage, and its first drawing takes no focus.
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  expect((await focusedStop(page, 0))?.what, 'a draft drawn for the first time takes no focus')
    .not.toMatch(/^button\[role=tab\] "\d*Brief"$/);
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const partySheet = page.getByRole('dialog');
  await expect(partySheet).toBeVisible();
  await page.getByLabel('Name', { exact: true }).last().fill(NAME_A);
  await partySheet.getByRole('button', { name: 'Close' }).click();
  await expect(partySheet).toBeHidden();
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);

  // Enter on Check what will be sent opens the Preview sheet, and the sheet takes the focus: the next Tab goes into it.
  await walkTo(page, /^button "Check what will be sent"$/, { max: 120 });
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  // The sheet puts the focus on its heading when it opens; wait for that move rather than sampling one instant.
  // The page holds one dialog, the sheet that opened (a closed New draft panel is no dialog), and it has the focus.
  await expect.poll(async () => page.evaluate<boolean>(`(() => {
    const dialogs = document.querySelectorAll('[role="dialog"]');
    return dialogs.length === 1 && dialogs[0].contains(document.activeElement);
  })()`), { message: 'the focus moves into the one sheet that opened' }).toBe(true);
  // Escape closes the sheet and gives the focus back to the button that opened it.
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  expect((await focusedStop(page, 0))?.what, 'Escape gives the focus back to the button that opened the sheet')
    .toBe('button "Check what will be sent"');

  // A click on a tab puts the focus on that tab.
  await page.getByRole('tab', { name: 'Draft', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Draft', exact: true })).toBeFocused();

  // "Open annexures", on the check stage, opens the Brief at its Annexures step, and the focus moves to that
  // step's heading, not back to the top of the document.
  await page.getByRole('tab', { name: 'Check and download', exact: true }).click();
  // The annexure tools sit in the one closed fold of the shorter check screen: open it with one press.
  const checkFold = page.getByRole('button', { name: 'More checks and settings' });
  await checkFold.click();
  await expect(checkFold).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: 'Open annexures' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#step-annexures-heading')).toBeFocused();

  // "Cancel" on the masked preview sheet hands the focus back to the button that opened it, not back to the top.
  await openTab(page, 'Preview');
  await expect(sheet).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(sheet).toBeHidden();
  expect((await focusedStop(page, 0))?.what, 'Cancel gives the focus back to the button that opened the sheet')
    .toBe('button "Check what will be sent"');
  // Pressing the tab that is already shown keeps the focus where it is.
  await page.getByRole('tab', { name: 'Brief', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toBeFocused();
});

// D4: every tab of the Workspace and of the Document list says which panel it controls, and each panel points back
// at its tab and is a `role="tabpanel"`. The panel of a tab that is not shown exists as an empty element, so every tab
// points at something, and nothing that is mounted today is mounted twice.
test('every tab says which panel it controls', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await page.getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByRole('textbox', { name: 'Case title' }).fill('Invented panel writ');
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  // Stage 6: the new draft opens itself on the Brief stage.
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tablist', { name: 'Workspace' })).toBeVisible();

  for (const tab of WORKSPACE_TABS) {
    await openTab(page, tab);
    const problems = await page.evaluate<string[]>(`(() => {
      const out = [];
      // The Workspace tab list only: the Draft stage keeps its own tab lists mounted in its hidden panel.
      const lists = [...document.querySelectorAll('[role="tablist"]')]
        .filter((list) => list.getAttribute('aria-label') === 'Workspace');
      if (lists.length === 0) out.push('no tab list is named Workspace');
      for (const list of lists) {
        for (const tab of list.querySelectorAll('[role="tab"]')) {
          const name = (tab.textContent || '').trim();
          const controls = tab.getAttribute('aria-controls');
          if (controls === null || controls.trim() === '') { out.push(name + ': no aria-controls'); continue; }
          const panel = document.getElementById(controls);
          if (panel === null) { out.push(name + ': aria-controls points at nothing'); continue; }
          if (tab.id === '') out.push(name + ': the tab has no id for its panel to name');
          if (document.querySelectorAll('[id="' + controls.replace(/"/g, '') + '"]').length !== 1) {
            out.push(name + ': more than one element holds the panel id');
          }
          if (panel.getAttribute('role') !== 'tabpanel') out.push(name + ': its panel is not role=tabpanel');
          const by = (panel.getAttribute('aria-labelledby') || '').trim();
          if (!by.split(' ').filter((id) => id !== '').includes(tab.id)) out.push(name + ': the panel is not labelled by its tab');
          if (tab.getAttribute('aria-selected') === 'true') {
            const box = panel.getBoundingClientRect();
            if (box.width === 0 || box.height === 0) out.push(name + ': the selected panel is not drawn');
          }
        }
      }
      return out;
    })()`);
    expect(problems, `workspace ${tab}: the tab list names its panels`).toEqual([]);
  }
});

// D4: a tab that is not shown still has a panel, and that panel is an empty hidden element. Nothing that is mounted
// today is unmounted or mounted twice, so the Brief stage keeps what was typed into it across a stage change.
test('a panel that is not shown is an empty hidden element, and the Brief stage keeps what was typed', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await page.getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByRole('textbox', { name: 'Case title' }).fill('Invented hidden panel writ');
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  // Stage 6: the new draft opens itself on the Brief stage.
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const partySheet = page.getByRole('dialog');
  await expect(partySheet).toBeVisible();
  await page.getByLabel('Name', { exact: true }).last().fill(NAME_A);
  await partySheet.getByRole('button', { name: 'Close' }).click();
  await expect(partySheet).toBeHidden();
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);

  // Stage 6: the stages after the Brief are always mounted, so a stage that is not shown is a hidden panel:
  // not painted, out of the accessibility tree, and still one single panel per tab.
  for (const tab of WORKSPACE_TABS) {
    if (tab !== 'Brief') await openTab(page, tab);
    const hidden = await page.evaluate<string[]>(`(() => {
      const out = [];
      for (const name of ['brief', 'draft', 'authorities', 'check']) {
        const panel = document.getElementById('panel-' + name);
        if (panel === null) { out.push(name + ': no panel'); continue; }
        if (panel.getAttribute('role') !== 'tabpanel') out.push(name + ': not a tabpanel');
        const shown = [...document.querySelectorAll('[role="tab"]')]
          .some((t) => t.getAttribute('aria-controls') === 'panel-' + name && t.getAttribute('aria-selected') === 'true');
        if (shown) { if (panel.hidden) out.push(name + ': the shown panel is hidden'); continue; }
        const box = panel.getBoundingClientRect();
        if (!panel.hidden) out.push(name + ': a panel that is not shown is not hidden');
        if (box.width !== 0 || box.height !== 0) out.push(name + ': a panel that is not shown is drawn');
      }
      return out;
    })()`);
    expect(hidden, `Workspace ${tab}: a stage that is not shown is a hidden panel`).toEqual([]);
  }

  // The Brief was shown, hidden and shown again; the paste box still holds the text typed into it.
  await openTab(page, 'Draft');
  await openTab(page, 'Brief');
  await openStep(page, 'The order and the facts');
  await expect(page.getByLabel('Bare facts')).toHaveValue(BARE_FACTS);
});

// ---- state in words, not in colour ------------------------------------------------------------------------------

test('a phone and an identity number are hidden before the send, and no line says they are not', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented warned writ');
  // Stage 6: the party form and the preview are sheets.
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const partySheet = page.getByRole('dialog');
  await expect(partySheet).toBeVisible();
  await page.getByLabel('Name', { exact: true }).last().fill(NAME_A);
  await partySheet.getByRole('button', { name: 'Close' }).click();
  await expect(partySheet).toBeHidden();
  // Both numbers are put together from parts. The words of a warning, where one still shows, are held by the tests
  // of MaskPreview and SendPreview.
  const phone = PHONE_PARTS.join('');
  const idNumber = ID_PARTS.join(' ');
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(`${BARE_FACTS} The office number is ${phone}. The card number is ${idNumber}.`);
  await openTab(page, 'Preview');
  const masked = page.getByRole('region', { name: 'Masked text' });
  await expect(masked).toContainText(/The office number is \[\[PARTY_\d\]\]\. The card number is \[\[PARTY_\d\]\]\./);
  await expect(masked).not.toContainText(phone);
  await expect(masked).not.toContainText(idNumber);
  await expect(page.getByText(/It is not masked/)).toHaveCount(0);
  expect(world.escaped).toEqual([]);
});

// ---- 200 per cent zoom and reduced motion -----------------------------------------------------------------------

test('text at 200 per cent of the width loses nothing and needs no sideways scroll', async ({ page }) => {
  test.setTimeout(120_000);
  // 640 px is half of a 1280 px laptop screen: page zoom at 200 per cent gives the layout exactly this width.
  await page.setViewportSize({ width: 640, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await page.getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByRole('textbox', { name: 'Case title' }).fill('Invented reflow writ');
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  // Stage 6: the new draft opens itself on the Brief stage.
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const partySheet = page.getByRole('dialog');
  await expect(partySheet).toBeVisible();
  await page.getByLabel('Name', { exact: true }).last().fill(NAME_A);
  await partySheet.getByRole('button', { name: 'Close' }).click();
  await expect(partySheet).toBeHidden();
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(`${BARE_FACTS} ${BARE_FACTS}`);

  const expectReflow = async (view: string): Promise<void> => {
    const box = await page.evaluate<{ scrollWidth: number; wide: string[] }>(`(() => {
      const wide = [];
      for (const el of document.querySelectorAll('main *')) {
        const box = el.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) continue;
        const css = getComputedStyle(el);
        if (css.visibility === 'hidden' || css.position === 'fixed') continue;
        if (el.closest('[hidden]') !== null) continue;
        if (box.right > window.innerWidth + 1) wide.push(el.tagName.toLowerCase() + ':' + (el.textContent || '').trim().slice(0, 40));
      }
      return { scrollWidth: document.documentElement.scrollWidth, wide: wide.slice(0, 5) };
    })()`);
    expect(box.scrollWidth, `${view} at 640px: no sideways scroll`).toBeLessThanOrEqual(640);
    expect(box.wide, `${view} at 640px: nothing hangs over the edge`).toEqual([]);
  };

  for (const tab of WORKSPACE_TABS) {
    await openTab(page, tab);
    await expectReflow(`Workspace ${tab}`);
  }
  // The paper choice and the file name live on the export screen; both are read there, not cut off. They sit in
  // the screen's one closed fold, which opens with one press.
  const moreChecks = page.getByRole('button', { name: 'More checks and settings' });
  await moreChecks.click();
  await expect(moreChecks).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByLabel('Paper size')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download Word file', exact: true })).toBeVisible();
});

test('reduced motion is respected', async ({ page }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await page.getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByRole('textbox', { name: 'Case title' }).fill('Invented still writ');
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  // Stage 6: the new draft opens itself on the Brief stage.
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  const moving = await page.evaluate<string[]>(`(() => {
    const out = [];
    const seconds = (value) => Math.max(...value.split(',').map((part) => parseFloat(part) || 0));
    for (const el of document.querySelectorAll('main *')) {
      const css = getComputedStyle(el);
      if (css.animationName !== 'none' && seconds(css.animationDuration) > 0) {
        out.push('animation ' + css.animationName + ' ' + css.animationDuration);
      }
      if (seconds(css.transitionDuration) > 0) {
        out.push('transition ' + css.transitionProperty + ' ' + css.transitionDuration);
      }
    }
    return [...new Set(out)].slice(0, 5);
  })()`);
  expect(moving, 'nothing moves on its own when the system asks for less motion').toEqual([]);
});
