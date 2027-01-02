// End-to-end: the features added after version 1, on the real screens and with the real store, gate, builder and
// .docx writer. Only the outside world is faked (fixtures/flow.ts): Google, the relay and every off-origin request.
//
// What this file adds to the other specs:
//   1. a draft of the new notice type, from the new-draft form to the downloaded file, with the keyboard alone;
//   2. an appeal at 375 px and 320 px: no sideways scroll on any tab, every control reachable and at least 24 px high;
//   3. the interface switched to Hindi while a draft is open with typed text: the text stays and the page says hi;
//   4. a Hindi draft with Devanagari numerals: the file carries Devanagari paragraph numbers, and the unconfirmed
//      notice of its type is on the screen that offers the download;
//   5. the tracker over three drafts of different types, courts and dates: a filter, a clear, the week, an open there;
//   6. a reload in the middle of typing a new document type: the stored text is still there;
//   7. the tracker and the week request nothing from the relay.
//
// Every name is made up and the only email is advocate@example.com, assembled in the fixtures. Labels come from the
// real screens: NewDraftForm "Title" and DocTypePicker "Document type", the Case details "Court", "Bare facts",
// "Check what will be sent", "Confirm and send", the Document tab list, "Download", the Settings groups and the tracker filters.
//
// Run it on port 5327:   ARZI_WEB_PORT=5327 npx playwright test e2e/next.spec.ts --trace off --workers=1
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import {
  ACCOUNT_SUB, BARE_FACTS, expectNoNameSent, fakeWorld, fillRequiredSections, NAME_A, NAME_B, NAME_PARTS, openStep,
  openTab, readDocxPart, signIn, signedInReady, showDrafts, wordText, type World,
} from './fixtures/flow';

/** An invented address for a notice party: a notice prints the sender's and addressee's addresses. */
const PARTY_ADDRESS = '1 Invented Street, Invented Town';

/** Add a party with its role chosen: a party left without a role holds the export gate (piece K3). */
const addPartyWithRole = async (page: Page, name: string, role: 'Petitioner' | 'Respondent' | 'Sender' | 'Addressee'): Promise<void> => {
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await page.getByLabel('Choose the role').last().selectOption({ label: role });
  await page.getByLabel('Name', { exact: true }).last().fill(name);
  await sheet.getByRole('button', { name: 'Address and other details' }).click();
  await sheet.getByLabel('Address', { exact: true }).fill(PARTY_ADDRESS);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
};

const NOTICE = 'notice_tpa_106';
const NOTICE_TITLE = 'Notice under section 106 of the Transfer of Property Act';
const APPEAL = 'first_appeal';
const NOTICE_DATE = '2026-03-03';
const FILED_UNDER_ANSWER = 'Section 106 of the Transfer of Property Act, 1882';

const WORKSPACE_TABS: readonly string[] = ['Brief', 'Draft', 'Authorities', 'Check and download'];

/** The Draft stage opens on the paper sheet on a laptop; the section cards are behind "Edit sections". */
const openCards = async (page: Page): Promise<void> => {
  const edit = page.getByRole('button', { name: 'Edit sections' });
  if (await edit.isVisible()) await edit.click();
};

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

/** The keyboard, as the keyboard spec walks it ----------------------------------------------------------- */

interface Stop {
  what: string;
  ring: boolean;
  visible: boolean;
  innerFocus: boolean;
}

/** The focused element, named the way the keyboard spec names it; browser code is a string (no DOM types in e2e). */
const focusedStop = (page: Page): Promise<Stop | null> =>
  page.evaluate<Stop | null>(`(() => {
    const el = document.activeElement;
    if (el === null || el === document.body) return { what: '(body)', ring: false, visible: false, innerFocus: false };
    const css = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    const label = el.id === '' ? null : document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
    const name = (el.getAttribute('aria-label') || (label && label.textContent) || el.textContent || '').trim();
    const outline = css.outlineStyle !== 'none' && css.outlineWidth !== '0px' && css.outlineWidth !== '';
    const role = el.getAttribute('role');
    return { what: el.tagName.toLowerCase() + (role === null ? '' : '[role=' + role + ']') + ' "' + name.slice(0, 60) + '"',
      ring: outline || (css.boxShadow !== '' && css.boxShadow !== 'none'),
      visible: box.width > 0 && box.height > 0 && css.visibility !== 'hidden', innerFocus: !el.matches(':focus') };
  })()`);

/** Presses Tab (or Shift+Tab) until the focus names `name`; every stop on the way is drawn and shows the focus. */
const walkTo = async (page: Page, name: RegExp, opts: { key?: 'Tab' | 'Shift+Tab'; max?: number } = {}): Promise<void> => {
  const key = opts.key ?? 'Tab';
  const max = opts.max ?? 400;
  const trail: string[] = [];
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press(key);
    const stop = await focusedStop(page);
    if (stop === null || stop.what === '(body)') continue;
    expect(stop.visible, `${key} stop ${i} is drawn: ${stop.what}`).toBe(true);
    if (!stop.innerFocus) expect(stop.ring, `${key} stop ${i} shows the focus: ${stop.what}`).toBe(true);
    trail.push(stop.what);
    if (name.test(stop.what)) return;
  }
  throw new Error(`${key} never reached ${String(name)} in ${max} presses; last stops: ${trail.slice(-20).join(' -> ')}`);
};

/** Signs in with the keyboard only: the fake Google button is the first stop and Enter opens the account. */
const signInByKeyboard = async (page: Page): Promise<void> => {
  // The button is drawn once the sign-in script has answered; a Tab pressed before that has nowhere to go.
  await expect(page.getByRole('button', { name: 'Sign in with Google (test)' })).toBeVisible();
  await walkTo(page, /^button "Sign in with Google \(test\)"$/, { max: 5 });
  await page.keyboard.press('Enter');
  await signedInReady(page);
};

/**
 * Chooses a document type in the stage 6 new-draft form: "Writ petition" and "Stay application only" are rows of a
 * radio group; every other type sits behind the "Other document types" row, which opens the picker of all definitions.
 */
const pickDocType = async (page: Page, docType: string): Promise<void> => {
  if (docType === 'petition') {
    await page.getByRole('radio', { name: 'Writ petition', exact: true }).check();
    return;
  }
  await page.getByRole('radio', { name: 'Other document types', exact: true }).check();
  await page.getByRole('combobox', { name: 'Document type', exact: true }).selectOption(docType);
};

/** Creates a draft of `docType` with the keyboard only and opens it. */
const createDraftByKeyboard = async (page: Page, title: string, docType: string): Promise<void> => {
  await walkTo(page, /^button "Drafts"$/, { max: 20 });
  await page.keyboard.press('Enter');
  // Once the drafts are read the app itself puts the focus on the title: a Tab pressed after that would leave the field.
  await expect(page.getByLabel('Case title', { exact: true })).toBeVisible();
  if ((await focusedStop(page))?.what !== 'input "Case title"') await walkTo(page, /^input "Case title"$/, { max: 20 });
  await page.keyboard.type(title);
  // The type is a radio group: the tab stops on the chosen row, then the arrow keys walk the choices in order.
  await walkTo(page, /^input "Writ petition"$/, { max: 20 });
  for (let i = 0; i < 4 && !/^input "Other document types"$/.test((await focusedStop(page))?.what ?? ''); i += 1) {
    await page.keyboard.press('ArrowDown');
  }
  expect((await focusedStop(page))?.what, 'the arrow keys reached the Other document types row')
    .toBe('input "Other document types"');
  // The picker is a native select: Home goes to the first choice, then the arrow keys walk the definitions in order,
  // the way an advocate without a mouse reaches a type far down the list.
  await walkTo(page, /^select "Document type"$/, { max: 20 });
  await page.keyboard.press('Home');
  for (let i = 0; i < 40 && (await page.getByRole('combobox', { name: 'Document type' }).inputValue()) !== docType; i += 1) {
    await page.keyboard.press('ArrowDown');
  }
  await expect(page.getByRole('combobox', { name: 'Document type' }), 'the arrow keys chose the type').toHaveValue(docType);
  await walkTo(page, /^button "Create and open draft"$/, { max: 20 });
  await page.keyboard.press('Enter');
  // The new draft opens itself: Brief is the stage it stands on.
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('heading', { name: title }).first()).toBeVisible();
}

/** Switches the workspace to a tab with the arrow keys of the tab list. Its stops are named by the stage word alone. */
const isNamedTab = (stop: Stop | null, name: string): boolean => {
  if (stop === null) return false;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^button\\[role=tab\\] "${escaped}"$`).test(stop.what);
};

const openTabByKeyboard = async (page: Page, name: string): Promise<void> => {
  await walkTo(page, /^button\[role=tab\] "(Brief|Draft|Authorities|Check and download)"$/, { max: 300 });
  for (let i = 0; i < WORKSPACE_TABS.length; i += 1) {
    if (isNamedTab(await focusedStop(page), name)) break;
    await page.keyboard.press('ArrowRight');
  }
  expect(isNamedTab(await focusedStop(page), name), `the arrow keys reached the ${name} tab`).toBe(true);
  await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true');
};

// ---- the layout measurements for a small phone -------------------------------------------------------------

interface Small {
  /** Controls under 24 px high, even counting the label that activates them. */
  small: string[];
  /** Controls another element answers for at their centre. */
  covered: string[];
}

/** The 24 px rule and reachability, measured on the page as it stands. */
const audit24 = (page: Page): Promise<Small> => page.evaluate<Small>(`(() => {
  const MIN = 24;
  const shown = (el) => {
    if (el.closest('[hidden]') !== null) return false;
    const css = getComputedStyle(el);
    if (css.visibility === 'hidden' || css.display === 'none' || css.opacity === '0') return false;
    const box = el.getBoundingClientRect();
    return box.width >= 1 && box.height >= 1;
  };
  const desc = (el) => {
    const forLabel = el.id === '' ? null : document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
    const label = el.getAttribute('aria-label') || (forLabel && forLabel.textContent) || el.getAttribute('value') ||
      el.textContent || '';
    return el.tagName.toLowerCase() + ' "' + label.replace(/\\s+/g, ' ').trim().slice(0, 40) + '"';
  };
  const controls = Array.from(document.querySelectorAll(
    'button, a[href], input, select, textarea, [role="button"], [role="tab"]')).filter(shown);
  const small = [];
  const covered = [];
  for (const el of controls) {
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    const box = el.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    if (hit === null || !(el.contains(hit) || hit.contains(el))) {
      covered.push(desc(el) + ' is under ' + (hit === null ? 'nothing' : desc(hit)));
    }
    let height = box.height;
    const label = el.id === '' ? null : document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
    if (label !== null && shown(label)) {
      const l = label.getBoundingClientRect();
      height = Math.max(box.bottom, l.bottom) - Math.min(box.top, l.top);
    }
    if (height < MIN) small.push(desc(el) + ' is ' + Math.round(box.width) + 'x' + Math.round(box.height) + ' px');
  }
  return { small, covered };
})()`);

// ---- the account's store, read straight from IndexedDB ------------------------------------------------------

/** Every stored draft of the fake account, as the store holds it. */
const storedDrafts = (page: Page): Promise<string> =>
  page.evaluate<string>(`(async (dbName) => {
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

/** Waits until the store holds the text, so a reload is not raced against the autosave. */
const expectStored = async (page: Page, needle: string): Promise<void> => {
  await expect.poll(() => storedDrafts(page), { message: `the store holds ${needle}`, timeout: 20_000 })
    .toContain(needle);
};

// ---- 1. the notice, by keyboard alone, to the downloaded file ----------------------------------------------

test('keyboard only: a notice from the new-draft form to the downloaded file', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signInByKeyboard(page);

  const title = 'Invented keyboard notice';
  await createDraftByKeyboard(page, title, NOTICE);

  // The type's own date field lives in the Brief's Court and counsel step, typed with the keyboard into the native date control.
  await openStep(page, 'Court and counsel');
  await walkTo(page, /^input "Date of the notice"$/, { max: 200 });
  await page.keyboard.type('03032026');
  await expect(page.getByLabel('Date of the notice'), 'the date is typed with the keyboard').toHaveValue(NOTICE_DATE);

  await openStep(page, 'The order and the facts');
  await walkTo(page, /^textarea "Bare facts"$/, { max: 40 });
  await page.keyboard.type(BARE_FACTS);
  // The reading found the two names in the typed facts, so the register offers them with role buttons and its plain
  // button is "Add another person"; the sheet it opens works the same by keyboard.
  await openStep(page, 'Parties');
  const parties: readonly (readonly [string, 'petitioner' | 'respondent'])[] = [
    [NAME_A, 'petitioner'], [NAME_B, 'respondent'],
  ];
  for (const [index, [name, expectedRole]] of parties.entries()) {
    await walkTo(page, /^button "Add another person"$/, { max: 80 });
    await page.keyboard.press('Enter');
    // The party sheet puts the focus in the Name box as it opens.
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await expect(page.getByLabel('Name', { exact: true }).last(), 'the sheet focuses the Name box').toBeFocused();
    await page.keyboard.type(name);
    await expect(page.getByLabel('Name', { exact: true }).last()).toHaveValue(name);
    // The role starts unchosen: Tab reaches the role select and ArrowDown picks the first role (Petitioner, shown as
    // Sender on a notice) or the second (Respondent, shown as Addressee).
    await page.keyboard.press('Tab');
    const role = page.getByLabel('Choose the role').last();
    await expect(role).toBeFocused();
    for (let press = 0; press <= index; press += 1) await page.keyboard.press('ArrowDown');
    await expect(role).toHaveValue(expectedRole);
    // A notice prints each party's address; the box sits behind "Address and other details" in the sheet.
    await walkTo(page, /^button "Address and other details"$/, { max: 20 });
    await page.keyboard.press('Enter');
    await walkTo(page, /^input "Address"$/, { max: 20 });
    await page.keyboard.type(PARTY_ADDRESS);
    await expect(page.getByLabel('Address', { exact: true }).last()).toHaveValue(PARTY_ADDRESS);
    // The sheet stays open until its own Close button says so.
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toBeHidden();
  }

  // Send previews the masked text in its sheet and its own button sends; the fake model answers with one fact.
  await openStep(page, 'The order and the facts');
  await walkTo(page, /^button "Check what will be sent"$/, { max: 200 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Masked text' })).toBeVisible();
  await walkTo(page, /^button "Confirm and send"$/, { max: 60 });
  await page.keyboard.press('Enter');
  await expect.poll(() => modelCalls(world, 'extract')).toBe(1);
  expectNoNameSent(world);

  // The fact is confirmed from its own list, by keyboard, then a section of this type is drafted the same way.
  await openTabByKeyboard(page, 'Brief');
  await openStep(page, 'Check facts and dates');
  await walkTo(page, /^button "Confirm( this fact)?"$/, { max: 120 });
  await page.keyboard.press('Enter');
  await openTabByKeyboard(page, 'Draft');
  await openCards(page);
  // The first section card of this type, reached by the keyboard, is the one its first Generate belongs to.
  const card = page.getByRole('region', { name: 'Subject of the notice' });
  await walkTo(page, /^button "Draft this section"$/, { max: 120 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'What will be sent' })).toBeVisible();
  await walkTo(page, /^button "Confirm and send"$/, { max: 40 });
  await page.keyboard.press('Enter');
  await expect.poll(() => modelCalls(world, 'draft_section')).toBe(1);
  await expect(card).toContainText('dismissed by');

  // A new draft stops while a required section is empty; give the required sections text (the drafted one keeps its
  // unapproved state) and leave case details blank, so the paper still stands open.
  await fillRequiredSections(page, title, { keepCaseDetails: true });
  await openTabByKeyboard(page, 'Check and download');
  await expect(page.getByRole('heading', { name: 'Export', exact: true })).toBeVisible();
  // Filed under is prefilled for a section 106 notice, so nothing blocks the download; the drafted section is
  // not approved yet, so the screen offers the deliberate "Download anyway".
  await expect(page.getByRole('button', { name: 'Download anyway', exact: true })).toBeEnabled();
  // The prefilled Filed under stands on the Brief, reached by the keyboard.
  await openTabByKeyboard(page, 'Brief');
  await openStep(page, 'Questions about the case');
  await walkTo(page, /^textarea "Filed under \(section, order or rule, and the Act\)"$/, { max: 200 });
  await expect(page.getByLabel('Filed under (section, order or rule, and the Act)')).toHaveValue(FILED_UNDER_ANSWER);
  await openTabByKeyboard(page, 'Check and download');
  await expect(page.getByRole('heading', { name: 'Export', exact: true })).toBeVisible();
  // The drafted section is not approved yet and case details are blank, so the paper still stands open: the screen
  // offers the deliberate "Download anyway", which asks once before it makes the file, and the file downloads with
  // Enter.
  await walkTo(page, /^button "Download anyway"$/, { max: 80 });
  await expect(page.getByRole('button', { name: 'Download Word file', exact: true })).toHaveCount(0);
  const [file] = await (async () => {
    await page.keyboard.press('Enter');
    const ask = page.getByRole('region', { name: 'Download anyway?' });
    await expect(ask).toBeVisible();
    await walkTo(page, /^button "Yes, download anyway"$/, { max: 8 });
    return Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
  })();
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  for (const part of NAME_PARTS) expect(file.suggestedFilename()).not.toContain(part);

  // The saved file is a real .docx and prints this type's own section, not a petition's.
  const bytes = new Uint8Array(await readFile(await file.path()));
  expect(Array.from(bytes.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
  const xml = await readDocxPart(bytes, 'word/document.xml');
  expect(xml).not.toBeNull();
  const text = wordText(xml ?? '');
  expect(text).toContain('dismissed by');
  expect(text).not.toContain('SYNOPSIS');
  expect(text).not.toContain('GROUNDS');
  expect(text).not.toContain('{{');
  expect(world.escaped, 'no request left the fakes').toEqual([]);
});

// ---- 2. an appeal at 375 px and at 320 px ------------------------------------------------------------------
// The sideways scroll, the reachability of every control and the 24 px target all hold on every tab at both widths.
// The three checkboxes that used to be 20 x 20 px — "Urgent" in a drafts list row, "Not applicable" and "Stay
// sought" in the entry interview — now carry a 24 px box on a row at least 32 px tall with a label that covers the
// row, and the second test below proves it at both widths.

/** Opens an appeal draft at `width` and walks its six tabs, measuring each one. */
const walkAppeal = async (page: Page, width: number, measure: (view: string) => Promise<void>): Promise<void> => {
  await page.setViewportSize({ width, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(`Invented appeal ${width}`);
  await pickDocType(page, APPEAL);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  // The new draft opens itself on its Brief overview.
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });

  for (const tab of WORKSPACE_TABS) {
    await openTab(page, tab);
    await measure(tab);
  }
  // The drafts list is the same phone, and the new-draft form is where the type is chosen.
  await showDrafts(page);
  await measure('Drafts');
};

for (const width of [375, 320]) {
  test(`an appeal fits ${width}px: no sideways scroll and every control reachable`, async ({ page }) => {
    test.setTimeout(120_000);
    await walkAppeal(page, width, async (view) => {
      const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
      expect(scrollWidth, `${view} at ${width}px: no sideways scroll`).toBeLessThanOrEqual(width);
      const found = await audit24(page);
      expect(found.covered, `${view} at ${width}px: every control is reachable`).toEqual([]);
    });
  });

  // The 24 px rule, on every control of every tab and of the drafts list. A mistap on "Urgent" marks the wrong file
  // urgent, and a mistap on "Stay sought" changes what is filed, so the three checkboxes it once failed on are the
  // reason this test exists.
  test(`an appeal at ${width}px: every control is at least 24 px high`, async ({ page }) => {
    test.setTimeout(120_000);
    await walkAppeal(page, width, async (view) => {
      const found = await audit24(page);
      expect(found.small, `${view} at ${width}px: every control is at least 24 px high`).toEqual([]);
    });
  });
}

// ---- 3. the interface switched to Hindi while a draft is open ----------------------------------------------

test('the interface switches to Hindi while a draft is open and the typed text stays', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill('Invented Hindi switch writ');
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  // Settings is a view beside the open draft, so the draft stays mounted while the language changes.
  await page.getByRole('button', { name: 'Settings' }).click();
  // The interface choice is the first group, the draft language the second; the group's own name changes with the
  // language, so the group is found by its position on this screen.
  const ui = page.getByRole('radiogroup').first();
  await ui.getByRole('radio', { name: 'हिन्दी' }).check();
  await expect(page.locator('html'), 'the page now says it is in Hindi').toHaveAttribute('lang', 'hi');
  await expect(page.getByRole('heading', { level: 1 }).first()).toHaveText('सेटिंग्स');

  // The typed text is still in the field, which now has a Hindi label.
  const kept = await page.evaluate<boolean>(`(needle => [...document.querySelectorAll('textarea, input')]
    .some((el) => el.value === needle))(${JSON.stringify(BARE_FACTS)})`);
  expect(kept, 'the text typed before the switch is still in its field').toBe(true);

  // Back to English: the page's language and the field's words return.
  await ui.getByRole('radio', { name: 'English' }).check();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByLabel('Bare facts')).toHaveValue(BARE_FACTS);
});

// ---- 4. a Hindi draft with Devanagari numerals -------------------------------------------------------------

test('a Hindi draft prints Devanagari paragraph numbers in the file and says its type is unconfirmed', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);

  // The draft language and the numerals are the defaults a new draft starts from.
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radiogroup', { name: 'Draft language' }).getByRole('radio', { name: 'हिन्दी' }).check();
  const numerals = page.getByLabel('Write numbers in Devanagari');
  await expect(numerals).toBeEnabled();
  await numerals.check();
  await expect(numerals).toBeChecked();

  await showDrafts(page);
  const title = 'Invented Hindi notice';
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await pickDocType(page, NOTICE);
  // The new-draft form now carries the draft language itself and starts on English: Hindi is chosen here, in the
  // "More choices" fold, which starts closed (item 12 of the phone review).
  await page.getByRole('button', { name: 'More choices' }).click();
  await page.getByRole('radio', { name: 'हिन्दी', exact: true }).check();
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  // The unconfirmed notice of this type stands on every screen of its draft.
  await expect(page.getByRole('status').filter({ hasText: 'Not yet confirmed' }).first()).toBeVisible();

  await openStep(page, 'Court and counsel');
  await page.getByLabel('Date of the notice').fill(NOTICE_DATE);
  await addPartyWithRole(page, NAME_A, 'Sender');
  await addPartyWithRole(page, NAME_B, 'Addressee');
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect.poll(() => modelCalls(world, 'extract')).toBe(1);
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  const facts = page.getByRole('list', { name: 'Facts' });
  await expect(facts.getByRole('button', { name: 'Confirm' }).first()).toBeVisible();
  while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
    await facts.getByRole('button', { name: 'Confirm' }).first().click();
  }

  // One paragraph of this type is drafted, so the file holds a numbered paragraph: the numerals of the draft are
  // written on the paragraph number itself.
  await openTab(page, 'Sections');
  await openCards(page);
  const card = page.getByRole('region', { name: 'Body of the notice' });
  await card.getByRole('button', { name: 'Draft this section' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect.poll(() => modelCalls(world, 'draft_section')).toBe(1);
  await expect(card).toContainText('dismissed by');

  // A new draft stops while a required section is empty; give the required sections text (the drafted one keeps its
  // unapproved state) and leave case details blank, so the paper still stands open.
  await fillRequiredSections(page, title, { keepCaseDetails: true });
  await openTab(page, 'Export');
  const panel = page.locator('#panel-check');
  await expect(panel.getByText(NOTICE_TITLE)).toBeVisible();
  await expect(panel.getByText(/not yet confirmed/i)).toBeVisible();
  // A section 106 notice starts with Filed under filled in, so nothing blocks the download.
  await openTab(page, 'Brief');
  await openStep(page, 'Questions about the case');
  await expect(page.getByLabel('Filed under (section, order or rule, and the Act)')).toHaveValue(FILED_UNDER_ANSWER);
  await openTab(page, 'Export');
  // The drafted section is not approved yet, so the paper still stands open: the screen offers the deliberate
  // "Download anyway", which asks once before it makes the file.
  const anyway = page.getByRole('button', { name: 'Download anyway', exact: true });
  await expect(page.getByRole('button', { name: 'Download Word file', exact: true })).toHaveCount(0);
  await expect(anyway).toBeEnabled();
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    (async () => {
      await anyway.click();
      const ask = page.getByRole('region', { name: 'Download anyway?' });
      await expect(ask).toBeVisible();
      await ask.getByRole('button', { name: 'Yes, download anyway' }).click();
    })(),
  ]);
  expect(file.suggestedFilename()).toMatch(/\.docx$/);

  const bytes = new Uint8Array(await readFile(await file.path()));
  const xml = await readDocxPart(bytes, 'word/document.xml');
  expect(xml).not.toBeNull();
  const text = wordText(xml ?? '');
  // A paragraph number written in Devanagari digits: the draft's own numeral choice reached the file.
  // The heading of the section stands right before it: the text of the file is read as one run of words.
  expect(text, 'a paragraph number in Devanagari digits').toMatch(/[०-९]+\s/);
  expect(text, 'no paragraph number in other digits').not.toMatch(/(^|[a-z\s])\d+\.?\s+Zorvan/);
  expect(text).not.toContain('{{');
  // The Hindi language mark the writer puts on the run properties, beside the Devanagari font.
  const styles = await readDocxPart(bytes, 'word/styles.xml');
  expect(styles ?? '').toContain('w:bidi="hi-IN"');
  expect(styles ?? '').toContain('Mangal');
  expect(world.escaped, 'no request left the fakes').toEqual([]);
});

// ---- 5. the tracker ----------------------------------------------------------------------------------------

test('the tracker over three drafts: a filter, a clear, the week and an open from the week', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  // The dates below are written out, so the day is too: Sunday 2026-12-13, whatever day the test runs on.
  await page.clock.setFixedTime(new Date('2026-12-13T06:00:00Z'));
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);

  // Three drafts of different types, each with its own court. The court is a case detail, written to the draft's own
  // meta by the workspace's autosave, and that is what the tracker filters by.
  const drafts: { title: string; docType: string; court: string }[] = [
    { title: 'Invented tracker writ', docType: 'petition', court: 'Invented District Court' },
    { title: 'Invented tracker notice', docType: NOTICE, court: 'Invented High Court' },
    { title: 'Invented tracker appeal', docType: APPEAL, court: 'Invented Appellate Court' },
  ];
  await showDrafts(page);
  for (const draft of drafts) {
    // Once a draft exists the new-draft form folds behind "+ New draft" (design stage 3); wait for the Drafts screen
    // to finish rendering before asking whether the form is open, then open it when hidden.
    const titleBox = page.getByRole('textbox', { name: 'Case title' });
    // Wait until the Drafts view has settled: an instant isVisible() can see it still loading.
    await expect(titleBox.or(page.getByRole('button', { name: '+ New draft' })).first()).toBeVisible();
    if (!(await titleBox.isVisible())) await page.getByRole('button', { name: '+ New draft' }).click();
    await titleBox.fill(draft.title);
    await pickDocType(page, draft.docType);
    await page.getByRole('button', { name: 'Create and open draft' }).click();
    await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
    await openStep(page, 'Court and counsel');
    const details = page.getByRole('region', { name: 'Case details' });
    // The Court is filled from the profile: its line shows "Court: ..." with a Change button before the box.
    await expect(details.getByText(/^Court: /)).toBeVisible();
    await details.getByText(/^Court: /).locator('..').getByRole('button', { name: 'Change' }).click();
    await details.getByLabel('Court', { exact: true }).fill(draft.court);
    await expect.poll(() => storedDrafts(page), { message: `the court of ${draft.title} is stored` })
      .toContain(draft.court);
    await page.getByRole('button', { name: 'Back to drafts' }).click();
  }

  // The due dates are the version 1 row's own fields, on the list the drafts view opens with. A row is found by its
  // title, because the list sorts itself the moment a date is written.
  const rowOf = (title: string) => page.locator('li').filter({ hasText: title });
  const dueDates: [string, string][] = [
    [drafts[0]?.title ?? '', '2026-12-09'],
    [drafts[1]?.title ?? '', '2027-01-20'],
    [drafts[2]?.title ?? '', '2026-12-22'],
  ];
  for (const [title, date] of dueDates) {
    await rowOf(title).getByRole('button', { name: 'Dates' }).click();
    await rowOf(title).getByLabel('Due date').fill(date);
    await expect.poll(() => storedDrafts(page), { message: `the due date ${date} is stored` }).toContain(date);
  }

  // The tracker: one row per open draft, and the filter narrows to one type. The table is a page of its own when it
  // has rows and the sentence of an empty tracker when it has none, so rows are counted with or without it.
  await page.getByRole('button', { name: 'Tracker', exact: true }).click();
  const rowsIn = page.locator('table tbody tr');
  await expect(rowsIn).toHaveCount(3);
  // Filters sit inside the "Filters (n)" fold (design stage 3), which is opened first when it is closed.
  const filtersFold = page.getByRole('button', { name: /^Filters \(\d+\)$/ });
  if ((await filtersFold.getAttribute('aria-expanded')) !== 'true') await filtersFold.click();
  const filters = page.getByRole('region', { name: 'Filters' });
  await filters.getByLabel('Document type').selectOption(NOTICE);
  await expect(rowsIn, 'one notice among three drafts').toHaveCount(1);
  const table = page.locator('table');
  await expect(table).toContainText('Invented tracker notice');
  await expect(table).toContainText(NOTICE_TITLE);
  // A court added to the type leaves no row: the two filters are one value, not two lists.
  await filters.getByLabel('Court').selectOption(drafts[2]?.court ?? '');
  await expect(table, 'no notice of that court').toHaveCount(0);
  await expect(page.getByText('No drafts yet.')).toBeVisible();

  // Clear drops every field, so all three drafts are back.
  await filters.getByRole('button', { name: 'Clear' }).click();
  await expect(filters.getByLabel('Document type')).toHaveValue('');
  await expect(filters.getByLabel('Court')).toHaveValue('');
  await expect(rowsIn).toHaveCount(3);

  // The week that holds the fixed day, 2026-12-13 (a Sunday): the Monday to Sunday week starts on 2026-12-07.
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible();
  await expect(page.getByText('Week of 7 Dec 2026 to 13 Dec 2026')).toBeVisible();
  // The week line and the week's day headings both show dates in words ("Wed 9 Dec 2026").
  const wednesday = page.getByRole('region', { name: 'Wed 9 Dec 2026' });
  await expect(wednesday).toContainText('Invented tracker writ');
  await expect(page.getByRole('region', { name: 'Mon 7 Dec 2026' })).toContainText('Nothing is due on this day');

  // A draft opens straight from its day in the week.
  await wednesday.getByRole('button', { name: 'Invented tracker writ' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Invented tracker writ' }).first()).toBeVisible();
  expect(world.sent, 'the tracker asked the relay for nothing').toEqual([]);
  expect(world.escaped, 'no request left the fakes').toEqual([]);
});

// ---- 6. a reload in the middle of typing -------------------------------------------------------------------

test('a reload in the middle of typing a new document type keeps the text', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);
  const title = 'Invented reload notice';
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await pickDocType(page, NOTICE);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');

  const typed = `${BARE_FACTS} The notice is dated 3 March 2026.`;
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(typed);
  await expectStored(page, 'The notice is dated 3 March 2026.');

  // The page goes away while the draft is open; the store is what the next load reads. The next load opens the app's
  // own address: an address naming the draft would open it straight away (design stage 3), and this test reopens it
  // from the list.
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);
  await page.getByRole('button', { name: title }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await openStep(page, 'The order and the facts');
  await expect(page.getByLabel('Bare facts')).toHaveValue(typed);
  expect(world.escaped, 'no request left the fakes').toEqual([]);
});

// ---- 7. the tracker requests nothing -----------------------------------------------------------------------

test('the tracker and the week request nothing from the relay', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  const before = world.meCalls();

  await showDrafts(page)
  for (const [title, docType] of [['Invented quiet writ', 'petition'], ['Invented quiet appeal', APPEAL]] as const) {
    // Once a draft exists the new-draft form folds behind "+ New draft" (design stage 3); wait for the Drafts screen
    // to finish rendering before asking whether the form is open, then open it when hidden.
    const titleBox = page.getByRole('textbox', { name: 'Case title' });
    // Wait until the Drafts view has settled: an instant isVisible() can see it still loading.
    await expect(titleBox.or(page.getByRole('button', { name: '+ New draft' })).first()).toBeVisible();
    if (!(await titleBox.isVisible())) await page.getByRole('button', { name: '+ New draft' }).click();
    await titleBox.fill(title);
    await pickDocType(page, docType);
    await page.getByRole('button', { name: 'Create and open draft' }).click();
    // The new draft opens itself; the Back to drafts button returns to the list for the next one.
    await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('heading', { name: title }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Back to drafts' }).click();
  }
  await expect(page.getByRole('button', { name: 'Dates' }).first()).toBeVisible();
  // The list sorts itself as each due date is stored, so find each row by its title and open its own Dates fold.
  for (const [title, date] of [['Invented quiet writ', '2026-12-09'], ['Invented quiet appeal', '2027-02-02']] as const) {
    // Only a row of the drafts list: an outer list item or a row elsewhere that also shows the title is not it.
    const row = page.locator('li.draft-row').filter({ hasText: title });
    await expect(row).toHaveCount(1);
    const dates = row.getByRole('button', { name: 'Dates' });
    if ((await dates.getAttribute('aria-expanded')) !== 'true') await dates.click();
    await row.getByLabel('Due date').fill(date);
  }

  await page.getByRole('button', { name: 'Tracker', exact: true }).click();
  const filtersFold = page.getByRole('button', { name: /^Filters \(\d+\)$/ });
  if ((await filtersFold.getAttribute('aria-expanded')) !== 'true') await filtersFold.click();
  const filters = page.getByRole('region', { name: 'Filters' });
  await filters.getByLabel('Status').selectOption('in_progress');
  await filters.getByLabel('Urgent only').check();
  await filters.getByRole('button', { name: 'Clear' }).click();
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible();
  await page.getByRole('button', { name: 'List', exact: true }).click();

  // The fixture records every body that reached the fake relay and every request that left the app's origin. The
  // tracker is the store and the page only: no model call, no Indian Kanoon call, nothing refused.
  expect(world.sent, 'the tracker sent the relay nothing').toEqual([]);
  expect(world.escaped, 'no request left the fakes').toEqual([]);
  expect(world.meCalls(), 'the only relay calls are the account check of the sign-in').toBe(before);
});
