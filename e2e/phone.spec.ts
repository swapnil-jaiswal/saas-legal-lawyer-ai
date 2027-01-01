// Every screen on a phone (H5-PHONE) at 360, 375 and 412 px wide and at 812 x 375, a phone on its side.
// Only the outside world is faked (see fixtures/flow.ts): Google, the relay and every other off-origin request.
// The app, its store, its masking, its numbering and its export are the real ones, and every case walks the real
// screens in the order an advocate meets them: sign-in, the drafts list with the due list, a new draft, each tab of
// the matter (Entry with party, dates, annexure and import, Preview, Sections, Questions, Authorities with the
// judgment viewer, Export), the usage meter, the backup screen and the menu.
//
// On every screenshot of every screen this file asserts the same four rules:
//   1. the page never scrolls sideways;
//   2. no text is cut off by a clip box and no control is covered by another element;
//   3. every button, field and link has a 44 x 44 px target, counting the free space around it, except a small link
//      inside a sentence;
//   4. the field that has focus is on screen and not behind a bar.
// Two further cases in every size give a draft a title of 120 characters and a party a long Hindi name: neither may
// widen the page or cut text off.
import { expect, test, type Page } from '@playwright/test';
import {
  addParty, BARE_FACTS, docMeta, fakeWorld, NAME_A, NAME_B, expectNoHorizontalScroll, openMore, openNewDraft, openStep,
  openTab, PASSAGE, selectInJudgment, showDrafts, signIn,
} from './fixtures/flow';
import { PDFDocument, StandardFonts } from 'pdf-lib';

/** A two-page PDF: the first page holds readable text, the second page is blank. */
const partlyBlankPdf = async (): Promise<Buffer> => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage([595.28, 841.89]).drawText(
    'Zorvan Quillfeather filed this invented order on the first page.', { x: 50, y: 700, size: 12, font });
  doc.addPage([595.28, 841.89]);
  return Buffer.from(await doc.save());
};

test('360 px: the import notice for pages with no readable text fits, before Keep imported text', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 740 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented no text pages writ');
  // Parties is the first step still needed at phone width, so the order fold starts closed; open it.
  await openStep(page, 'The order and the facts');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Upload the order' }).click(),
  ]);
  await chooser.setFiles({ name: 'invented-order.pdf', mimeType: 'application/pdf', buffer: await partlyBlankPdf() });
  const notice = page.getByText('Page 2 had no readable text. Type or paste it.');
  await expect(notice).toBeVisible();
  const keep = page.getByRole('button', { name: 'Keep imported text' });
  await expect(keep).toBeVisible();
  const geometry = await page.evaluate<string>(`(() => {
    const el = document.querySelector('.import-panel__no-text');
    if (el === null) return '{"missing":true}';
    const box = el.getBoundingClientRect();
    return JSON.stringify({ left: box.left, right: box.right, width: window.innerWidth });
  })()`);
  const g = JSON.parse(geometry) as { left: number; right: number; width: number };
  expect(g.left).toBeGreaterThanOrEqual(0);
  expect(g.right).toBeLessThanOrEqual(g.width);
  await expectNoHorizontalScroll(page, 360, 'Import notice 360');
});

const SIZES = [
  { width: 360, height: 740, label: '360x740' },
  { width: 375, height: 812, label: '375x812' },
  { width: 412, height: 915, label: '412x915' },
  { width: 812, height: 375, label: '812x375 sideways' },
] as const;

/** A portrait size: the cases that only make sense for a phone held upright. */
const PORTRAIT = SIZES.filter((size) => size.width < size.height);

const MIN_TARGET = 44;

// ---- the measurements, taken in the page ---------------------------------------------------------------

interface Audit {
  /** Text a clip box hides: the element and what it holds. */
  cut: string[];
  /** Controls another element answers for at their centre. */
  covered: string[];
  /** Controls under 44 x 44 px even counting the free space around them. */
  small: string[];
  /** The accessible name of the element measured (its aria-label or the text it is labelled by). */
  scopeName: string;
  /** Every control the audit measured, described the way the lists above describe them. */
  measured: string[];
}

/**
 * The four rules, except the focus rule, measured on the page as it stands. Browser code is a string: the e2e
 * programme has no DOM types (tsconfig.json), as in the other specs.
 */
const audit = (page: Page, scope = 'body'): Promise<Audit> => page.evaluate<Audit>(`((scope) => {
  const MIN = ${MIN_TARGET};
  // The first element of the scope that is shown: a closed panel still in the page is never the one measured.
  const isShown = (el) => el.closest('[hidden]') === null && el.getClientRects().length > 0;
  const root = Array.from(document.querySelectorAll(scope)).find(isShown) || document.body;
  const labelledBy = root.getAttribute('aria-labelledby');
  const scopeName = (root.getAttribute('aria-label') ||
    (labelledBy === null ? '' : labelledBy.split(' ').map((id) => (document.getElementById(id) || {}).textContent || '').join(' ')))
    .replace(/\\s+/g, ' ').trim();
  const CONTROLS = 'button, a[href], input, select, textarea, [role="button"], [role="tab"]';
  const squeeze = (text) => text.replace(/\\s+/g, ' ').trim().slice(0, 40);
  const desc = (el) => {
    const label = el.getAttribute('aria-label') || el.textContent || el.getAttribute('value') || '';
    const kind = el.tagName.toLowerCase() + (el.id === '' ? '' : '#' + el.id);
    const text = squeeze(label);
    return text === '' ? kind : kind + ' "' + text + '"';
  };
  const shown = (el) => {
    if (el.closest('[hidden]') !== null) return false;
    // Text kept only for a screen reader (the one live region, for instance) is hidden on purpose, not cut off.
    if (el.closest('.visually-hidden') !== null) return false;
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') return false;
    const box = el.getBoundingClientRect();
    return box.width >= 1 && box.height >= 1;
  };

  const cut = [];
  const covered = [];
  const small = [];

  // 2a. A clip box that hides text. A scroll box (auto or scroll) is not a clip: the text is reachable. A text
  // field is not either: a typed value longer than the box scrolls inside it, which is how every text box works.
  for (const el of root.querySelectorAll('*')) {
    const kind = el.tagName.toLowerCase();
    if (kind === 'input' || kind === 'textarea' || kind === 'select') continue;
    if (!shown(el)) continue;
    const style = getComputedStyle(el);
    const clipsX = style.overflowX === 'hidden' || style.overflowX === 'clip';
    const clipsY = style.overflowY === 'hidden' || style.overflowY === 'clip';
    if ((clipsX && el.scrollWidth > el.clientWidth + 1) || (clipsY && el.scrollHeight > el.clientHeight + 1)) {
      cut.push(desc(el));
    }
  }

  const controls = Array.from(root.querySelectorAll(CONTROLS)).filter(shown);

  // 2b. No control covered: at its centre the page answers with that control, not with something laid over it.
  // Each one is brought into view first, so a control far down the page is measured where a finger would reach it.
  const startScroll = window.scrollY;
  for (const el of controls) {
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    const box = el.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) continue;
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    if (hit === null || !(el.contains(hit) || hit.contains(el))) {
      covered.push(desc(el) + ' is under ' + (hit === null ? 'nothing' : desc(hit)));
    }
  }
  window.scrollTo(0, startScroll);

  // 3. A 44 x 44 px target, or free space around it up to that size. A small link inside a sentence is excepted.
  const boxes = controls.map((el) => ({ el, box: el.getBoundingClientRect() }));
  const union = (a, b) => ({
    left: Math.min(a.left, b.left), right: Math.max(a.right, b.right),
    top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom),
    width: Math.max(a.right, b.right) - Math.min(a.left, b.left),
    height: Math.max(a.bottom, b.bottom) - Math.min(a.top, b.top),
  });
  const inSentence = (el) => {
    if (el.tagName.toLowerCase() !== 'a') return false;
    const around = el.closest('p, li, td, span');
    if (around === null) return false;
    return (around.textContent || '').length > (el.textContent || '').length + 10;
  };
  for (const { el, box } of boxes) {
    if (inSentence(el)) continue;
    let own = { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height };
    // A label that activates the control is part of the target: a finger may land on either.
    if (el.id !== '') {
      const label = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      if (label !== null && shown(label)) own = union(own, label.getBoundingClientRect());
    }
    const wrapping = el.closest('label');
    if (wrapping !== null && shown(wrapping)) own = union(own, wrapping.getBoundingClientRect());
    if (own.width >= MIN && own.height >= MIN) continue;

    const pageBottom = box.top + window.scrollY + box.height;
    let left = own.left;
    let right = window.innerWidth - own.right;
    let up = own.top + window.scrollY;
    let down = document.documentElement.scrollHeight - pageBottom;
    for (const other of boxes) {
      if (other.el === el || el.contains(other.el) || other.el.contains(el)) continue;
      const o = other.box;
      const vOverlap = o.top < own.bottom && o.bottom > own.top;
      const hOverlap = o.left < own.right && o.right > own.left;
      if (vOverlap) {
        if (o.right <= own.left) left = Math.min(left, own.left - o.right);
        if (o.left >= own.right) right = Math.min(right, o.left - own.right);
      }
      if (hOverlap) {
        if (o.bottom <= own.top) up = Math.min(up, own.top - o.bottom);
        if (o.top >= own.bottom) down = Math.min(down, o.top - own.bottom);
      }
    }
    const wide = own.width >= MIN || own.width + left + right >= MIN;
    const tall = own.height >= MIN || own.height + up + down >= MIN;
    if (!wide || !tall) {
      small.push(desc(el) + ' is ' + Math.round(own.width) + 'x' + Math.round(own.height) + ' px, free space ' +
        Math.round(left) + '/' + Math.round(right) + '/' + Math.round(up) + '/' + Math.round(down));
    }
  }

  return { cut, covered, small, scopeName, measured: controls.map(desc) };
})(${JSON.stringify(scope)})`);

/** Rules 1 and 2: no sideways scroll, nothing cut off, nothing covered on this screen. */
const expectPhoneScreen = async (page: Page, width: number, view: string, scope = 'body'): Promise<Audit> => {
  // A side sheet slides in for 140 ms; measure it once it has come to rest.
  if (scope !== 'body') await page.waitForTimeout(250);
  await expectNoHorizontalScroll(page, width, view);
  const found = await audit(page, scope);
  expect(found.cut, `${view}: text a clip box hides`).toEqual([]);
  expect(found.covered, `${view}: controls another element covers`).toEqual([]);
  return found;
};

/** The send preview: the audit measured the visible confirmation sheet by its name, Confirm button included. */
const expectPreviewMeasured = (found: Audit, view: string): void => {
  expect(found.scopeName, `${view}: the sheet measured`).toBe('This is what will be sent');
  expect(found.measured, `${view}: the Confirm button was measured`).toContain('button "Confirm and send"');
};

/**
 * Rule 4: the focused field is on screen and nothing is laid over it. The browser scrolls a focused field into
 * view itself; a bar fixed to the top or bottom would still cover it, and the field would not answer for itself.
 */
const expectFocusReachable = async (page: Page, field: ReturnType<Page['getByLabel']>, view: string): Promise<void> => {
  await field.focus();
  const state = await page.evaluate<{ focused: boolean; top: number; bottom: number; height: number; under: string;
    covered: boolean }>(`(() => {
    const el = document.activeElement;
    if (el === null || el === document.body) {
      return { focused: false, top: 0, bottom: 0, height: 0, under: 'nothing', covered: false };
    }
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const box = el.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    const label = hit === null ? 'nothing' : hit.tagName.toLowerCase() + ' "' + (hit.textContent || '').trim().slice(0, 30) + '"';
    const covered = hit !== null && !(el.contains(hit) || hit.contains(el));
    return { focused: true, top: box.top, bottom: box.bottom, height: box.height, under: label, covered };
  })()`);
  expect(state.focused, `${view}: the field takes the focus`).toBe(true);
  expect(state.height, `${view}: the focused field has a height`).toBeGreaterThan(0);
  expect(state.top, `${view}: the focused field starts on screen`).toBeGreaterThanOrEqual(0);
  const height = (await page.viewportSize())?.height ?? 0;
  expect(state.bottom, `${view}: the focused field ends on screen`).toBeLessThanOrEqual(height);
  expect(state.covered, `${view}: nothing is laid over the focused field (${state.under} answers for it)`)
    .toBe(false);
};

// ---- the screens, driven the way an advocate drives them ------------------------------------------------

/** Signs in, opens a new draft on the Brief stage and puts one party in the register. */
const openMatter = async (page: Page, title: string): Promise<void> => {
  await signIn(page);
  await openNewDraft(page, title);
  await addParty(page, NAME_A);
};

/**
 * The stage 6 register row is compact: the aliases and the description are edited in the party's own sheet,
 * behind its "Address and other details" fold. Opens the first party's sheet, fills them and closes it.
 */
const editFirstParty = async (page: Page, spellings: string[], description?: string): Promise<void> => {
  await page.getByRole('button', { name: 'Edit' }).first().click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Address and other details' }).click();
  if (description !== undefined) await sheet.getByLabel('Description').first().fill(description);
  const addSpelling = sheet.getByRole('button', { name: 'Add another spelling' });
  for (const [index, spelling] of spellings.entries()) {
    await addSpelling.click();
    await sheet.getByLabel('Other spellings of this name').nth(index).fill(spelling);
  }
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
};

/** Reads the order through "Upload the order": a phone opens the file chooser itself, a wider screen pastes text. */
const importOrder = async (page: Page, width: number, text: string): Promise<void> => {
  if (width < 640) {
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'Upload the order' }).click(),
    ]);
    await chooser.setFiles({ name: 'invented-order.txt', mimeType: 'text/plain', buffer: Buffer.from(text) });
  } else {
    await page.getByRole('button', { name: 'Upload the order' }).click();
    await page.getByLabel('Paste text').fill(text);
    await page.getByRole('button', { name: 'Import pasted text' }).click();
  }
  await expect(page.getByRole('button', { name: 'Keep imported text' })).toBeVisible();
};

/** Entry, interview and preview, then the extraction; the answer makes one fact, which is confirmed. */
const sendMatter = async (page: Page): Promise<void> => {
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  // The facts live in the Facts and dates step, which a hidden panel keeps out of the page's own tree.
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  await expect.poll(async () => page.getByRole('list', { name: 'Facts' }).getByRole('button', { name: 'Confirm' }).count(),
    { message: 'the extract answer lands and the facts can be confirmed' }).toBeGreaterThan(0);
  for (;;) {
    const confirm = page.getByRole('list', { name: 'Facts' }).getByRole('button', { name: 'Confirm' });
    if (await confirm.count() === 0) break;
    await confirm.first().click();
  }
};

/** Search, add and open the invented judgment, then mark the passage a section will cite. */
const addAuthority = async (page: Page): Promise<void> => {
  await openTab(page, 'Authorities');
  await page.getByLabel('Search Indian Kanoon').fill('dismissal without notice');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const results = page.getByRole('list', { name: 'Search results' });
  await expect(results).toContainText(docMeta.title);
  await results.getByRole('button', { name: 'Add' }).first().click();
  const list = page.getByRole('list', { name: 'Authorities' });
  await list.getByRole('button', { name: 'Open' }).first().click();
  await expect(page.getByRole('region', { name: 'Judgment text' })).toContainText(PASSAGE);
  await selectInJudgment(page, PASSAGE);
  await page.getByRole('button', { name: 'Mark passage' }).click();
  await expect(page.getByRole('list', { name: 'Marked passages' })).toContainText(PASSAGE);
};

/** The Facts section of the petition, drafted by the fake model from the confirmed fact and the marked passage. */
const draftFacts = async (page: Page): Promise<void> => {
  await openTab(page, 'Sections');
  const card = page.getByRole('region', { name: 'Facts', exact: true });
  await card.getByRole('button', { name: 'Draft this section' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(card).toContainText(NAME_A);
};

const openView = async (page: Page, label: 'Dates due' | 'Drafts' | 'Backup'): Promise<void> => {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: label }).click();
};

// ---- sign-in --------------------------------------------------------------------------------------------

for (const size of SIZES) {
  test(`sign-in fits a phone screen (${size.label})`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await fakeWorld(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to Arzi' })).toBeVisible();
    await expectPhoneScreen(page, size.width, `Sign-in ${size.label}`);
    await expectFocusReachable(page, page.getByRole('button', { name: 'Sign in with Google (test)' }), `Sign-in ${size.label}`);
  });
}

// ---- drafts list with the due list, and the usage meter -------------------------------------------------

for (const size of SIZES) {
  test(`drafts list and due list fit a phone screen (${size.label})`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);

    // Final polish: Due carries one quiet line under the work (where drafts are saved, and Back up) instead of the
    // usage meter, which lives in Settings; it must not widen the page either.
    await expect(page.getByRole('link', { name: 'Back up' })).toBeVisible();
    await expect(page.getByText(/of 10 drafts used/)).toHaveCount(0);

    // Two drafts with a due date and an urgent flag, created through the real form and left closed.
    await openView(page, 'Drafts');
    for (const title of [`Invented phone writ ${size.width}`, `Invented urgent writ ${size.width}`]) {
      // Once a draft exists the new-draft form folds behind "+ New draft" (design stage 3); it is opened when hidden.
      const titleBox = page.getByRole('textbox', { name: 'Case title' });
      // Wait until the Drafts view has settled: an instant isVisible() can see it still loading.
      await expect(titleBox.or(page.getByRole('button', { name: '+ New draft' })).first()).toBeVisible();
      if (!(await titleBox.isVisible())) await page.getByRole('button', { name: '+ New draft' }).click();
      await titleBox.fill(title);
      await page.getByRole('button', { name: 'Create and open draft' }).click();
      // The new draft opens at once; go back to the list to see it there.
      await page.getByRole('button', { name: 'Back to drafts' }).click();
      // exact: the title is the open button's whole name (the row's "Dates" button is only described by it).
      await expect(page.getByRole('button', { name: title, exact: true })).toBeVisible();
    }
    const row = page.locator('li.draft-row').filter({ hasText: `Invented urgent writ ${size.width}` });
    await row.getByRole('button', { name: 'Dates' }).click();
    await row.getByRole('textbox', { name: 'Due date' }).fill('2026-12-20');
    // The row writes through the account's store, so the tick arrives a moment after the press.
    await row.getByRole('checkbox', { name: 'Urgent' }).click();
    await expect(row.getByRole('checkbox', { name: 'Urgent' })).toBeChecked();
    await expect(row.getByRole('textbox', { name: 'Due date' })).toHaveValue('2026-12-20');

    await expectPhoneScreen(page, size.width, `Drafts ${size.label}`);
    // After a draft is made the new-draft form folds behind "+ New draft" (design stage 3), so it is opened again
    // before its Title box is focused.
    const titleBoxAfter = page.getByRole('textbox', { name: 'Case title' });
    // Wait until the Drafts view has settled: an instant isVisible() can see it still loading.
    await expect(titleBoxAfter.or(page.getByRole('button', { name: '+ New draft' })).first()).toBeVisible();
    if (!(await titleBoxAfter.isVisible())) await page.getByRole('button', { name: '+ New draft' }).click();
    await expectFocusReachable(page, titleBoxAfter, `Drafts ${size.label}`);
    // The panel is a true modal: the navigation bar is inert behind it, so it is closed (Escape) before a view is
    // chosen, and the focus goes back to "+ New draft".
    await page.keyboard.press('Escape');
    await expect(titleBoxAfter).toBeHidden();
    await expect(page.getByRole('button', { name: '+ New draft' })).toBeFocused();

    // The due list, with the same drafts.
    await openView(page, 'Dates due');
    await expect(page.getByRole('heading', { name: 'Dates due', exact: true })).toBeVisible();
    await expect(page.getByText('Urgent').first()).toBeVisible();
    await expectPhoneScreen(page, size.width, `Due ${size.label}`);
    await expectNoHorizontalScroll(page, size.width, `Due ${size.label} after the meter`);
  });
}

// ---- the bar with the four views -------------------------------------------------------------------------

for (const size of PORTRAIT) {
  test(`the bar with the four views fits and covers nothing that has the focus (${size.label})`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    const nav = page.getByRole('navigation', { name: 'Main' });
    await expect(nav.getByRole('button')).toHaveCount(4);
    await expectPhoneScreen(page, size.width, `Bar ${size.label}`);
    for (const name of ['Dates due', 'Drafts', 'Backup', 'Settings']) {
      await expectFocusReachable(page, nav.getByRole('button', { name, exact: true }), `Bar ${size.label}`);
    }

    // Tab through the longest list of fields: each one stops above the bar.
    await showDrafts(page);
    await page.getByRole('main').getByRole('textbox').first().focus();
    const barTop = (await nav.boundingBox())!.y;
    let checked = 0;
    for (let step = 0; step < 12; step += 1) {
      await page.keyboard.press('Tab');
      const foot = await page.evaluate<number | null>(
        `document.activeElement?.closest('main') ? document.activeElement.getBoundingClientRect().bottom : null`,
      );
      if (foot === null) break;
      expect(foot, `stop ${step + 1} after the title field`).toBeLessThanOrEqual(barTop + 1);
      checked += 1;
    }
    expect(checked, 'stops looked at').toBeGreaterThanOrEqual(5);

    // With no drafts the New draft form is the screen. Make one draft and come back so the list is shown.
    await page.getByRole('textbox', { name: 'Case title' }).fill(`Invented bar writ ${size.width}`);
    await page.getByRole('button', { name: 'Create and open draft' }).click();
    await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('button', { name: 'Back to drafts' }).click();
    await expect(page.getByRole('heading', { name: 'Drafts', exact: true })).toBeVisible();
    // A field that stands behind the bar when it takes the focus moves clear of it. Below 8 drafts there is no search
    // and no filters, so the field is the row's own Due date, inside its "Dates" fold (described by the title).
    const barDates = page.getByRole('button', { name: 'Dates', exact: true });
    await expect(barDates).toHaveCount(1);
    await expect(barDates).toHaveAccessibleDescription(`Invented bar writ ${size.width}`);
    await barDates.click();
    const search = page.getByLabel('Due date', { exact: true });
    await page.evaluate('window.scrollTo(0, 0)');
    const fieldTop = (await search.boundingBox())!.y;
    await page.evaluate(`window.scrollTo(0, ${Math.max(0, Math.round(fieldTop - barTop + 10))})`);
    await search.focus();
    await expect.poll(async () => {
      const field = await search.boundingBox();
      const bar = await nav.boundingBox();
      return field === null || bar === null ? 1e9 : field.y + field.height - bar.y;
    }, { message: 'the focused field stands clear of the bar' }).toBeLessThanOrEqual(0);

    // A list taller than the window may take the focus too, and then the page stays where it is.
    const moved = await page.evaluate<number>(`(() => {
      const tall = document.createElement('div');
      tall.tabIndex = 0;
      tall.style.height = '3000px';
      document.querySelector('main').prepend(tall);
      window.scrollTo(0, 0);
      tall.focus({ preventScroll: true });
      const y = window.scrollY;
      tall.remove();
      return y;
    })()`);
    expect(moved, 'the page does not jump to the end of a tall list').toBe(0);

    // At 200% text the bar is taller, and the last line of the page still ends above it.
    await page.evaluate(`document.documentElement.style.fontSize = '200%'`);
    await page.evaluate('window.scrollTo(0, document.documentElement.scrollHeight)');
    await expect.poll(async () => page.evaluate<number>(
      `document.querySelector('main').getBoundingClientRect().bottom - document.querySelector('nav').getBoundingClientRect().top`,
    ), { message: 'the page body ends above the bar at 200% text' }).toBeLessThanOrEqual(1);
    const wide = await page.evaluate<number>('document.documentElement.scrollWidth');
    expect(wide, 'no sideways scroll at 200% text').toBeLessThanOrEqual(size.width);
  });
}

// ---- a new draft and the Entry tab: party, case details, dates, annexure and import ---------------------

for (const size of SIZES) {
  test(`entry tab fits a phone screen with a party, dates, an annexure and an import (${size.label})`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: size.width, height: size.height });
    await fakeWorld(page);
    await page.goto('/');
    await openMatter(page, `Invented entry writ ${size.width}`);

    // Party register: the row's sheet holds the aliases and the description.
    await editFirstParty(page, ['Zorv', 'Quill F'], 'Invented description for a phone test');
    await openStep(page, 'The order and the facts');
    await page.getByLabel('Bare facts').fill(BARE_FACTS);

    // Case details: the Court is shown from the profile as a "Court: ..." line with its own Change button.
    await openStep(page, 'Court and counsel');
    const details = page.getByRole('region', { name: 'Case details' });
    await expect(details.getByText(/^Court: /)).toBeVisible();
    await details.getByText(/^Court: /).locator('..').getByRole('button', { name: 'Change' }).click();
    await details.getByLabel('Court', { exact: true }).fill('Invented Court Line');
    // An annexure, attached and dated.
    await openStep(page, 'Annexures');
    await page.getByRole('button', { name: 'Add annexure' }).click();
    await page.getByLabel('Description', { exact: true }).last().fill('Invented annexure');
    await page.getByLabel('Date', { exact: true }).last().fill('2026-03-03');
    await page.getByLabel('Attached', { exact: true }).last().check();

    // The import panel sits behind "Upload the order" inside the order box; it asks a question before keeping text.
    // On a phone the press opens the file chooser itself, with no second paste box (item 11 of the mobile review).
    await importOrder(page, size.width, `${NAME_B} signed the invented order.`);

    await expectPhoneScreen(page, size.width, `Entry ${size.label}`);
    await expectFocusReachable(page, page.getByLabel('Bare facts'), `Entry ${size.label}`);
    if (size.width < 640) {
      await expectFocusReachable(page, page.getByLabel('Impugned order'), `Entry ${size.label} upload`);
    } else {
      await expectFocusReachable(page, page.getByLabel('Paste text'), `Entry ${size.label} lower down`);
    }
  });
}

// ---- preview --------------------------------------------------------------------------------------------

for (const size of SIZES) {
  test(`preview fits a phone screen and shows the masked text (${size.label})`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await fakeWorld(page);
    await page.goto('/');
    await openMatter(page, `Invented preview writ ${size.width}`);
    await addParty(page, NAME_B);
    await openStep(page, 'The order and the facts');
    await page.getByLabel('Bare facts').fill(BARE_FACTS);
    await page.getByRole('button', { name: 'Check what will be sent' }).click();
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Masked text' })).toContainText('[[PARTY_1]]');
    // The preview is the review sheet now, drawn over the page: the sheet's own content is the screen measured.
    expectPreviewMeasured(await expectPhoneScreen(page, size.width, `Preview ${size.label}`, '[role="dialog"]'), `Preview ${size.label}`);
    await expectFocusReachable(page, page.getByRole('button', { name: 'Confirm and send' }), `Preview ${size.label}`);
  });
}

// ---- sections -------------------------------------------------------------------------------------------

for (const size of SIZES) {
  test(`sections fit a phone screen, also with a drafted paragraph (${size.label})`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: size.width, height: size.height });
    await fakeWorld(page);
    await page.goto('/');
    await openMatter(page, `Invented sections writ ${size.width}`);
    await addParty(page, NAME_B);
    await sendMatter(page);
    await addAuthority(page);
    await draftFacts(page);

    // The card now holds a paragraph, the instruction box and the Redraft button. Final design polish: the revision
    // picker waits behind "Earlier versions" and appears only when there is more than one revision to choose from.
    const card = page.getByRole('region', { name: 'Facts', exact: true });
    await expect(card.getByLabel('Tell Arzi what to change')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Redraft' })).toBeVisible();
    await expect(card.getByLabel('Revision', { exact: true })).toHaveCount(0);
    await expectPhoneScreen(page, size.width, `Sections ${size.label}`);
    await expectFocusReachable(page, card.getByLabel('Tell Arzi what to change'), `Sections ${size.label}`);
  });
}

// ---- questions ------------------------------------------------------------------------------------------

for (const size of SIZES) {
  test(`questions fit a phone screen (${size.label})`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await fakeWorld(page);
    await page.goto('/');
    await openMatter(page, `Invented questions writ ${size.width}`);
    // The stage 6 questions fold lives in the Draft stage; with nothing asked it says so and stays closed.
    await openTab(page, 'Draft');
    await expect(page.getByRole('button', { name: /^Questions \(\d+\)$|^No open questions$/ })).toBeVisible();
    await expectPhoneScreen(page, size.width, `Questions ${size.label}`);
  });
}

// ---- authorities with the judgment viewer ---------------------------------------------------------------

for (const size of SIZES) {
  test(`authorities and the judgment viewer fit a phone screen (${size.label})`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: size.width, height: size.height });
    await fakeWorld(page);
    await page.goto('/');
    await openMatter(page, `Invented authorities writ ${size.width}`);
    await addAuthority(page);

    // The viewer holds the judgment in its own scroll box, the marked passage and the mark controls.
    await expect(page.getByRole('region', { name: 'Judgment text' })).toContainText(PASSAGE);
    await expectPhoneScreen(page, size.width, `Authorities ${size.label}`);
    await expectFocusReachable(page, page.getByLabel('Search Indian Kanoon'), `Authorities ${size.label}`);
  });
}

// ---- export ---------------------------------------------------------------------------------------------

for (const size of SIZES) {
  test(`export fits a phone screen and says why Download is blocked (${size.label})`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await fakeWorld(page);
    await page.goto('/');
    await openMatter(page, `Invented export writ ${size.width}`);
    await openTab(page, 'Export');
    await expect(page.getByRole('heading', { name: 'Export', exact: true })).toBeVisible();
    // Why Download is blocked stands in the open, above the button; the checks and page settings (where the keyboard
    // test goes next) sit under the one fold of the shorter check screen.
    await expect(page.getByRole('list', { name: 'To fix before Download' })).toBeVisible();
    await openMore(page);
    await expectPhoneScreen(page, size.width, `Export ${size.label}`);
    await expectFocusReachable(page, page.getByLabel('Paper size'), `Export ${size.label}`);
  });
}

// ---- the backup screen ----------------------------------------------------------------------------------

for (const size of SIZES) {
  test(`backup screen fits a phone screen, also with a message on it (${size.label})`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: size.width, height: size.height });
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    await openView(page, 'Backup');
    await expect(page.getByRole('heading', { name: 'Export a backup' })).toBeVisible();
    await expectPhoneScreen(page, size.width, `Backup ${size.label}`);
    await expectFocusReachable(page, page.getByLabel('Password', { exact: true }), `Backup ${size.label}`);

    // A password too short for the panel: the message must not widen the page or hide the button under it.
    await page.getByLabel('Password', { exact: true }).fill(['short', 'pw'].join('-'));
    await page.getByLabel('Confirm password').fill(['short', 'pw'].join('-'));
    await page.getByRole('button', { name: 'Export backup' }).click();
    await expect(page.getByRole('alert').first()).toBeVisible();
    await expectPhoneScreen(page, size.width, `Backup with a message ${size.label}`);

    // Import, with the backup password box and its own button.
    await expectFocusReachable(page, page.getByLabel('Backup password'), `Backup import ${size.label}`);
    await expectPhoneScreen(page, size.width, `Backup import ${size.label}`);
  });
}

// ---- a long title and a long Hindi name ------------------------------------------------------------------

/** 120 characters: whole words, then one run of 40 or more letters that has no space to break at. */
const LONG_TITLE_HEAD = (() => {
  const words = 'Invented petition challenging the impugned order and asking for a stay of its operation till the '
    .trim().split(' ');
  let head = '';
  for (const word of words) {
    const next = head === '' ? word : `${head} ${word}`;
    if (next.length > 79) break;
    head = next;
  }
  return head;
})();
const LONG_TITLE = `${LONG_TITLE_HEAD} ${'X'.repeat(120 - LONG_TITLE_HEAD.length - 1)}`;

const HINDI_NAME = ['श्रीमती', 'रुक्मिणी', 'देवी', 'पत्नी', 'स्वर्गीय', 'रामनाथ', 'प्रसाद', 'श्रीवास्तव'].join(' ');

/** The same made-up name as one word of 36 letters, with no space for the browser to break at. */
const HINDI_UNBROKEN = HINDI_NAME.split(' ').join('');

for (const size of SIZES) {
  test(`a 120-character title and a long Hindi name do not break the phone layout (${size.label})`, async ({ page }) => {
    test.setTimeout(60_000);
    expect(LONG_TITLE.length, 'the title is 120 characters').toBe(120);
    await page.setViewportSize({ width: size.width, height: size.height });
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);

    // The title in the list, on the open draft's own page and as the workspace heading.
    await openView(page, 'Drafts');
    await page.getByRole('textbox', { name: 'Case title' }).fill(LONG_TITLE);
    await page.getByRole('button', { name: 'Create and open draft' }).click();
    await page.getByRole('button', { name: 'Back to drafts' }).click();
    await expect(page.getByRole('button', { name: LONG_TITLE, exact: true })).toBeVisible();
    await expectPhoneScreen(page, size.width, `Drafts with a 120-character title ${size.label}`);

    await page.getByRole('button', { name: LONG_TITLE, exact: true }).click();
    // Delete sits in the "Draft actions" menu (design stage 3): the menu is opened first when it is closed.
    const actions = page.getByRole('button', { name: 'More', exact: true });
    if ((await actions.getAttribute('aria-expanded')) !== 'true') await actions.click();
    await expect(page.getByRole('button', { name: 'Delete this draft' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expectPhoneScreen(page, size.width, `Open draft with a 120-character title ${size.label}`);

    // The same title as the workspace heading, with a party whose name is long and in Devanagari.
    await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
    await addParty(page, HINDI_NAME);
    // One long Hindi word with no space to break at, and a run of Latin letters in the facts: neither may widen
    // the page or cut a name off.
    await editFirstParty(page, [HINDI_NAME, HINDI_UNBROKEN]);
    await openStep(page, 'The order and the facts');
    await page.getByLabel('Bare facts').fill(`${HINDI_NAME} was dismissed on 3 March 2026 after ${'Y'.repeat(60)}.`);
    await expect(page.getByRole('heading', { level: 1, name: LONG_TITLE })).toBeVisible();
    await expectPhoneScreen(page, size.width, `Entry with a 120-character title and a Hindi name ${size.label}`);

    // The preview carries the same name, masked.
    await page.getByRole('button', { name: 'Check what will be sent' }).click();
    await expect(page.getByRole('region', { name: 'Masked text' })).toContainText('[[PARTY_1]]');
    expectPreviewMeasured(
      await expectPhoneScreen(page, size.width, `Preview with a Hindi name ${size.label}`, '[role="dialog"]'),
      `Preview with a Hindi name ${size.label}`,
    );
    // The review sheet is full-screen on a phone: it is closed before the nav bar can be reached.
    const previewSheet = page.getByRole('dialog');
    await previewSheet.getByRole('button', { name: 'Close' }).click();
    await expect(previewSheet).toBeHidden();

    // The due list holds the same long title.
    await openView(page, 'Dates due');
    await expect(page.getByRole('button', { name: LONG_TITLE, exact: true })).toBeVisible();
    await expectPhoneScreen(page, size.width, `Due with a 120-character title ${size.label}`);
  });
}

// ---- rule 3, on every screen in one walk -----------------------------------------------------------------
// A control smaller than 44 x 44 px with no free space around it is a mistap on a phone. This walks the same
// screens as the cases above, in the same order, and names every such control with the screen it sits on.
//
// Stage 6 gave the paper-size rows, the annexure check rows and the attribution link a 44 px target each, so
// this walk now passes; any control under the rule is named in the failure message.

for (const size of SIZES) {
  test(`every button, field and link is a 44 px target on every screen (${size.label})`, async ({ page }) => {
    test.setTimeout(180_000);
    const small: string[] = [];
    const walk = async (view: string, scope = 'body'): Promise<Audit> => {
      const found = await expectPhoneScreen(page, size.width, `${view} ${size.label}`, scope);
      for (const item of found.small) small.push(`${view} ${size.label}: ${item}`);
      return found;
    };

    await page.setViewportSize({ width: size.width, height: size.height });
    await fakeWorld(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to Arzi' })).toBeVisible();
    await walk('Sign-in');

    await signIn(page);
    await showDrafts(page);
    // With no drafts the New draft form is the Drafts screen itself: no dialog, no dim, no Cancel.
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
    await walk('New draft');

    await openView(page, 'Dates due');
    await expect(page.getByRole('heading', { name: 'Dates due', exact: true })).toBeVisible();
    await walk('Dates due');

    await openView(page, 'Backup');
    await expect(page.getByRole('heading', { name: 'Export a backup' })).toBeVisible();
    await walk('Backup');

    // A draft with a party, an annexure and an import waiting, so the Entry tab holds every shape of control.
    await openView(page, 'Drafts');
    await page.getByRole('textbox', { name: 'Case title' }).fill(`Invented targets writ ${size.width}`);
    await page.getByRole('button', { name: 'Create and open draft' }).click();
    await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
    await addParty(page, NAME_A);
    await addParty(page, NAME_B);
    await openStep(page, 'Annexures');
    await page.getByRole('button', { name: 'Add annexure' }).click();
    await openStep(page, 'The order and the facts');
    await page.getByLabel('Bare facts').fill(BARE_FACTS);
    await importOrder(page, size.width, `${NAME_B} signed the invented order.`);
    await walk('Entry');
    // The imported text is kept, so the export gate below has nothing left to wait for.
    await page.getByRole('button', { name: 'Keep imported text' }).click();
    await expect(page.getByRole('button', { name: 'Keep imported text' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Check what will be sent' }).click();
    await expect(page.getByRole('region', { name: 'Masked text' })).toBeVisible();
    expectPreviewMeasured(await walk('Preview', '[role="dialog"]'), `Preview ${size.label}`);
    await page.getByRole('button', { name: 'Confirm and send' }).first().click();
    await openTab(page, 'Entry');
    await openStep(page, 'Check facts and dates');
    await expect.poll(async () => page.getByRole('list', { name: 'Facts' }).getByRole('button', { name: 'Confirm' }).count(),
      { message: 'the extract answer lands' }).toBeGreaterThan(0);
    for (;;) {
      const confirm = page.getByRole('list', { name: 'Facts' }).getByRole('button', { name: 'Confirm' });
      if (await confirm.count() === 0) break;
      await confirm.first().click();
    }

    await addAuthority(page);
    await walk('Authorities');

    // A drafted section, with its revision controls.
    await draftFacts(page);
    await walk('Sections');

    await walk('Questions');

    await openTab(page, 'Export');
    await expect(page.getByRole('heading', { name: 'Export', exact: true })).toBeVisible();
    await walk('Export');

    expect(small, `${size.label}: controls under 44 x 44 px, with the free space around them`).toEqual([]);
  });
}
