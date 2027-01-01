// The new screens from the margins, stay-title, manual-citation and own-defect pieces on a phone held upright
// (390 x 844): per-document margins, the stay application's title editor, the manual citation confirmation form,
// the advocate's own registry-defect checks in Settings and in the before-filing checklist. Only the outside world
// is faked (fixtures/flow.ts); the app, its store and its screens are the real ones.
// Every screen is checked for the same two rules: the page never scrolls sideways and every control (button, link,
// field or checkbox) can be scrolled clear of the phone's sticky bottom bar without being covered by it.
import { expect, test, type Page } from '@playwright/test';
import {
  expectNoHorizontalScroll, fakeWorld, openNewDraft, openSettings, openTab, signIn,
} from './fixtures/flow';

const PHONE = { width: 390, height: 844 };

interface ControlBox {
  name: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
  barTop: number;
  covered: boolean;
}

interface ReachResult {
  missing: boolean;
  controls: ControlBox[];
}

/**
 * Finds the shown section, form, fieldset or region whose accessible name is `name`, scrolls each of its controls
 * into the middle of the screen and returns where it ended up relative to the sticky bottom bar. Browser code is a
 * string: the e2e programme has no DOM types (tsconfig.json), as in the other specs.
 */
const reachAboveBar = (page: Page, name: string): Promise<ReachResult> => page.evaluate<ReachResult>(`((name) => {
  const shown = (el) => el.closest('[hidden]') === null && el.getClientRects().length > 0
    && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none';
  const labelOf = (el) => {
    const ids = el.getAttribute('aria-labelledby');
    if (ids) {
      return ids.split(' ').map((id) => (document.getElementById(id) || {}).textContent || '').join(' ');
    }
    if (el.tagName === 'FIELDSET') {
      const legend = el.querySelector('legend');
      return legend === null ? '' : legend.textContent || '';
    }
    return el.getAttribute('aria-label') || '';
  };
  const roots = Array.from(document.querySelectorAll('section, form, fieldset, div[role="region"]'));
  const root = roots.find((el) => shown(el) && labelOf(el).replace(/\\s+/g, ' ').trim() === name);
  if (root === undefined) return { missing: true, controls: [] };
  const nav = document.querySelector('.app-layout__nav');
  const barTop = nav !== null && shown(nav) ? nav.getBoundingClientRect().top : window.innerHeight;
  const controls = Array.from(root.querySelectorAll(
    'button, a[href], input, select, textarea, [role="button"]')).filter(shown);
  const out = [];
  for (const el of controls) {
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    const box = el.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    const covered = hit === null || !(el.contains(hit) || hit.contains(el));
    const label = el.getAttribute('aria-label') || el.textContent || el.getAttribute('value') || el.tagName;
    out.push({
      name: label.replace(/\\s+/g, ' ').trim().slice(0, 60),
      left: box.left, right: box.right, top: box.top, bottom: box.bottom, barTop, covered,
    });
  }
  return { missing: false, controls: out };
})(${JSON.stringify(name)})`);

/** The page does not scroll sideways, every control in the named region stays on screen and above the bottom bar. */
const expectFitsPhone = async (page: Page, regionName: string, view: string): Promise<void> => {
  const width = await page.evaluate<number>('window.innerWidth');
  const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
  expect(scrollWidth, `${view}: no sideways scroll`).toBeLessThanOrEqual(width);
  await expectNoHorizontalScroll(page, PHONE.width, view);

  const result = await reachAboveBar(page, regionName);
  expect(result.missing, `${view}: the region "${regionName}" is on screen`).toBe(false);
  expect(result.controls.length, `${view}: controls measured`).toBeGreaterThan(0);
  for (const control of result.controls) {
    expect(control.left, `${view}: "${control.name}" starts inside the screen`).toBeGreaterThanOrEqual(-1);
    expect(control.right, `${view}: "${control.name}" ends inside the screen`).toBeLessThanOrEqual(PHONE.width + 1);
    expect(control.top, `${view}: "${control.name}" starts on screen`).toBeGreaterThanOrEqual(-1);
    expect(control.bottom, `${view}: "${control.name}" is on screen`).toBeLessThanOrEqual(PHONE.height + 1);
    expect(control.bottom, `${view}: "${control.name}" ends above the phone bottom bar`)
      .toBeLessThanOrEqual(control.barTop + 1);
    expect(control.covered, `${view}: "${control.name}" is not covered`).toBe(false);
  }
};

// The shorter check screen keeps the paper, margins, checks and the before-filing checklist in its one closed fold;
// one press opens it (and it stays open while the draft stays on screen).
const openMore = async (page: Page): Promise<void> => {
  const more = page.getByRole('button', { name: 'More checks and settings' });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
};

test.describe('new screens on a phone at 390 x 844', () => {
  test('per-document margins fit the phone and their controls end above the bottom bar', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    await openNewDraft(page, 'Invented phone margins writ');
    await openTab(page, 'Export');
    await openMore(page);

    const margins = page.getByRole('group', { name: 'Margins (inches)' });
    await expect(margins).toBeVisible();
    for (const label of ['Top', 'Bottom', 'Left', 'Right']) {
      await expect(margins.getByLabel(label, { exact: true })).toBeVisible();
    }
    const reset = margins.getByRole('button', { name: 'Reset to court default' });
    await expect(reset).toBeVisible();

    // A new value is accepted and does not widen the screen; Reset returns the control to the court default.
    await margins.getByLabel('Top', { exact: true }).fill('1');
    await expect(margins.getByLabel('Top', { exact: true })).toHaveValue('1');
    await expectFitsPhone(page, 'Margins (inches)', 'Export margins');
    await reset.click();
    await expect(margins.getByLabel('Top', { exact: true })).not.toHaveValue('1');
  });

  test('stay application title editing fits the phone and its buttons end above the bottom bar', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    await openNewDraft(page, 'Invented phone stay title writ');
    await openTab(page, 'Sections');
    const editSections = page.getByRole('button', { name: 'Edit sections' });
    if (await editSections.isVisible()) await editSections.click();
    await page.getByRole('tablist', { name: 'Document' }).getByRole('tab', { name: 'Stay application' }).click();

    const editor = page.getByRole('region', { name: 'Title of the stay application' });
    await expect(editor).toBeVisible();
    await editor.getByRole('button', { name: 'Change title' }).click();
    await expect(editor.getByLabel('Line 1', { exact: true })).toBeVisible();
    await editor.getByLabel('Line 1', { exact: true }).fill('Invented edited stay application title');
    await expect(editor).toContainText('This draft prints the title edited here.');
    await editor.getByRole('button', { name: 'Add a line' }).click();
    await expect(editor.getByRole('button', { name: 'Remove line 2' })).toBeVisible();
    await expect(editor.getByRole('button', { name: 'Reset to court default' })).toBeVisible();
    await expectFitsPhone(page, 'Title of the stay application', 'Stay title editor');
  });

  test('manual citation confirmation fits the phone and its buttons end above the bottom bar', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    await openNewDraft(page, 'Invented phone manual citation writ');
    await openTab(page, 'Authorities');

    const open = page.getByRole('button', { name: 'Confirm a judgment manually' });
    await expect(open).toBeVisible();
    await open.click();
    const form = page.getByRole('form', { name: 'Confirm a judgment that is not on Indian Kanoon' });
    await expect(form).toBeVisible();

    await form.getByLabel('Citation').fill('Zorvan Quillfeather v. Mirel Tandakar, (2030) 7 INV 12');
    await form.getByLabel('Supporting passage').fill('An invented passage that states the point made in the draft.');
    await form.getByLabel('Paragraph number').fill('17');
    await form.getByLabel('Source link (https)').fill('https://example.com/invented-source');
    await form.getByLabel('I have read this passage in the judgment and it states the point as the court\'s own view').check();
    await expectFitsPhone(page, 'Confirm a judgment that is not on Indian Kanoon', 'Manual citation form');

    await form.getByRole('button', { name: 'Save confirmation' }).click();
    await expect(page.getByText('Confirmed by advocate')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Authorities' })).toContainText('Zorvan Quillfeather');
    await expectNoHorizontalScroll(page, PHONE.width, 'Authorities after manual confirmation');

    // The saved entry's own buttons stay above the bar too.
    const list = page.getByRole('list', { name: 'Authorities' });
    const remove = list.getByRole('button', { name: 'Remove' });
    await remove.scrollIntoViewIfNeeded();
    const box = await remove.boundingBox();
    const barTop = await page.evaluate<number>(`(() => {
      const nav = document.querySelector('.app-layout__nav');
      return nav === null ? window.innerHeight : nav.getBoundingClientRect().top;
    })()`);
    expect(box).not.toBeNull();
    expect((box?.y ?? 0) + (box?.height ?? 0), 'Remove ends above the phone bottom bar')
      .toBeLessThanOrEqual(barTop + 1);
  });

  test('own registry-defect checks fit the phone in Settings and in the before-filing checklist', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(PHONE);
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);

    // Settings: add an own check and check the check's screen and its controls.
    await openSettings(page);
    const settings = page.getByRole('region', { name: 'Registry defect checks' });
    if (!(await settings.isVisible())) await page.getByText('Court formats (advanced)', { exact: true }).click();
    await settings.scrollIntoViewIfNeeded();
    await expect(settings).toBeVisible();
    await settings.getByLabel('Short title').fill('Invented registry check');
    await settings.getByLabel('Description').fill('An invented reminder to look at the paper before filing.');
    await settings.getByRole('button', { name: 'Add check' }).click();
    await expect(settings).toContainText('Invented registry check');
    const edit = settings.getByRole('button', { name: 'Edit Invented registry check' });
    const remove = settings.getByRole('button', { name: 'Delete Invented registry check' });
    await expect(edit).toBeVisible();
    await expect(remove).toBeVisible();
    await expectFitsPhone(page, 'Registry defect checks', 'Defect checks in Settings');

    // Editing shows Save and Cancel, and both are reachable above the bar.
    await edit.click();
    await settings.getByLabel('Short title').first().fill('Invented edited registry check');
    await expect(settings.getByRole('button', { name: 'Save' })).toBeVisible();
    await expect(settings.getByRole('button', { name: 'Cancel' })).toBeVisible();
    await expectFitsPhone(page, 'Registry defect checks', 'Defect checks editing');
    await settings.getByRole('button', { name: 'Save' }).click();
    await expect(settings).toContainText('Invented edited registry check');

    // Before-filing checklist in a draft: the own check is shown and ticked, the screen fits and the tick ends above
    // the bottom bar.
    await openNewDraft(page, 'Invented phone own check writ');
    await openTab(page, 'Export');
    await openMore(page);
    const checklist = page.getByRole('region', { name: 'Before filing' });
    await checklist.scrollIntoViewIfNeeded();
    await expect(checklist).toBeVisible();
    const own = checklist.getByRole('checkbox', { name: 'Invented edited registry check' });
    await own.scrollIntoViewIfNeeded();
    await expect(own).toBeVisible();
    await expect(checklist).toContainText('Your own check');
    await own.check();
    await expect(own).toBeChecked();
    await expectFitsPhone(page, 'Before filing', 'Checklist with own check');
  });
});
