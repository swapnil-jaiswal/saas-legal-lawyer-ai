// Accessibility of the page margins on the export screen (same helper and rules as e2e/a11y.spec.ts).
// Screens: the export screen's margins group with Top, Bottom, Left, Right and Reset to court default, an unusable
// typed value tied to its field, and the note for a saved margin outside 0.25 to 3 inches. English at 375 and
// 1280 px and once in Hindi. Only new spec: no existing file is changed.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { ACCOUNT_SUB, fakeWorld, openNewDraft, openTab, reopenDraft, signIn } from './fixtures/flow';

const WIDTHS = [375, 1280] as const;
const CONTROLS = 'button, input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"]';

/** Every visible control on the page (or inside `scope`) has a non-empty accessible name, computed by Playwright. */
const expectNamedControls = async (page: Page, view: string, scope?: Locator): Promise<void> => {
  const controls = (scope ?? page.locator('body')).locator(CONTROLS);
  const count = await controls.count();
  for (let i = 0; i < count; i += 1) {
    const control = controls.nth(i);
    if (!(await control.isVisible())) continue;
    const html = await control.evaluate((el) => el.outerHTML.slice(0, 120));
    await expect(control, `${view}: ${html}`).toHaveAccessibleName(/\S/);
  }
};

/** The focused element shows a focus indicator: an outline or a box shadow that is not none. */
const expectVisibleFocus = async (page: Page, view: string): Promise<void> => {
  const indicator = await page.evaluate<{ focused: boolean; outline: string; shadow: string }>(`(() => {
    const el = document.activeElement;
    if (el === null || el === document.body) return { focused: false, outline: '', shadow: '' };
    const style = getComputedStyle(el);
    return { focused: true, outline: style.outlineStyle + ' ' + style.outlineWidth, shadow: style.boxShadow };
  })()`);
  expect(indicator.focused, `${view}: something has focus`).toBe(true);
  const hasOutline = !indicator.outline.startsWith('none') && !/\b0px\b/.test(indicator.outline);
  expect(hasOutline || indicator.shadow !== 'none', `${view}: visible focus (${indicator.outline}; ${indicator.shadow})`)
    .toBe(true);
};

/** Presses Tab until a control matching `name` has focus; returns the names passed on the way. */
const tabUntil = async (page: Page, name: RegExp, max = 60): Promise<string[]> => {
  const seen: string[] = [];
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press('Tab');
    const label = await page.evaluate<string>(`(() => {
      const el = document.activeElement;
      if (el === null) return '';
      const labelled = el.id === '' ? null : document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      return (el.getAttribute('aria-label') || (labelled && labelled.textContent) || el.textContent || '').trim();
    })()`);
    seen.push(label);
    if (name.test(label)) return seen;
  }
  throw new Error(`Tab never reached ${String(name)}; passed: ${seen.join(' | ')}`);
};

/** Doubles every element's computed text size (text-only zoom, not page zoom), measured before any change. */
const doubleText = async (page: Page): Promise<void> => {
  await page.evaluate(`(() => {
    const all = Array.from(document.querySelectorAll('html, body, body *'));
    const sizes = all.map((el) => parseFloat(getComputedStyle(el).fontSize));
    all.forEach((el, i) => { el.style.setProperty('font-size', String(sizes[i] * 2) + 'px', 'important'); });
  })()`);
};

const scrollWidth = (page: Page): Promise<number> => page.evaluate<number>('document.documentElement.scrollWidth');

const expectReflowAt200 = async (page: Page, view: string): Promise<void> => {
  await doubleText(page);
  expect(await scrollWidth(page), `${view}: no horizontal scroll at 200% text on 375px`).toBeLessThanOrEqual(375);
};

const switchUiHindi = async (page: Page): Promise<void> => {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await page.getByRole('radiogroup', { name: 'Interface language' }).getByRole('radio', { name: 'हिन्दी' }).check();
  await expect(page.getByRole('heading', { name: 'सेटिंग्स', exact: true })).toBeVisible();
};

/** Writes an out-of-range margin straight into the draft's stored metadata, as an older copy would hold it. */
const setStoredMargins = async (page: Page, title: string, margins: Record<string, number>): Promise<void> => {
  const args = JSON.stringify({ dbName: `arzi-${ACCOUNT_SUB}`, title, margins });
  const done = await page.evaluate<boolean>(`(async ({ dbName, title, margins }) => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open(dbName);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction('drafts', 'readwrite');
    const store = tx.objectStore('drafts');
    const records = await new Promise((resolve, reject) => {
      const all = store.getAll();
      all.onsuccess = () => resolve(all.result);
      all.onerror = () => reject(all.error);
    });
    const record = records.find((r) => r.meta.title === title);
    if (record === undefined) return false;
    store.put({ ...record, meta: { ...record.meta, marginsByDoc: { petition: margins } } }, record.meta.id);
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  })(${args})`);
  expect(done, 'the stored draft was found').toBe(true);
};

const openExport = async (page: Page): Promise<void> => {
  await openTab(page, 'Export');
  await expect(page.getByRole('heading', { name: 'Export', exact: true })).toBeVisible();
};

/** The one fold of the shorter Check and download screen: its settings sit under it, closed at first. One press. */
const openMore = async (page: Page): Promise<void> => {
  const more = page.getByRole('button', { name: /^(More checks and settings|और जाँचें और सेटिंग)$/ });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
};

for (const width of WIDTHS) {
  test(`page margins: named group, keyboard order, visible focus and linked error (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    await openNewDraft(page, `Invented a11y margins writ ${width}`);
    await openExport(page);
    await openMore(page);

    const panel = page.getByRole('tablist', { name: 'Workspace' }).locator('xpath=..');
    const group = page.getByRole('group', { name: 'Margins (inches)' });
    await expect(group).toBeVisible();
    await expectNamedControls(page, 'Export margins', panel);

    const top = group.getByLabel('Top', { exact: true });
    const left = group.getByLabel('Left', { exact: true });
    await top.focus();
    await expectVisibleFocus(page, 'Margins: Top');
    for (const name of ['Bottom', 'Left', 'Right', 'Reset to court default']) {
      await tabUntil(page, new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
      await expectVisibleFocus(page, `Margins: ${name}`);
    }

    // An unusable typed value is tied to its own field with aria-invalid and aria-describedby, and announced.
    await left.focus();
    await left.fill('4');
    await expect(left).toHaveAttribute('aria-invalid', 'true');
    const messageId = await left.getAttribute('aria-describedby');
    expect(messageId, 'Left names its own message').toBeTruthy();
    const message = page.locator(`[id="${messageId ?? ''}"]`);
    await expect(message).toHaveAttribute('role', 'alert');
    await expect(message).toHaveText('Enter 0.25 to 3 inches.');
    await expectVisibleFocus(page, 'Margins: Left with error');
    await left.fill('1.5');
    await expect(left).toHaveAttribute('aria-invalid', 'false');
    await expect(page.locator(`[id="${messageId ?? ''}"]`)).toHaveCount(0);

    // Every margin control is at least 44 by 44 px.
    const targets = group.locator('input, button');
    const count = await targets.count();
    for (let i = 0; i < count; i += 1) {
      const box = await targets.nth(i).boundingBox();
      if (box === null) continue;
      const html = await targets.nth(i).evaluate((el) => el.outerHTML.slice(0, 80));
      expect(box.height, `height of ${html}`).toBeGreaterThanOrEqual(44);
      expect(box.width, `width of ${html}`).toBeGreaterThanOrEqual(44);
    }

    if (width === 375) await expectReflowAt200(page, 'Margins');
  });
}

test('page margins in Hindi: named group, linked error and reset (1280px)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  const title = 'Invented a11y margins hindi';
  await openNewDraft(page, title);
  await switchUiHindi(page);
  await page.getByRole('navigation', { name: /^(Main|मुख्य)$/ }).getByRole('button', { name: 'मसौदे', exact: true }).click();
  await page.getByRole('button', { name: title }).click();
  await expect(page.getByRole('tab', { name: 'सार', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'जाँच और डाउनलोड', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'निर्यात', exact: true })).toBeVisible();
  await openMore(page);

  const group = page.getByRole('group', { name: 'हाशिए (इंच)' });
  await expect(group).toBeVisible();
  await expectNamedControls(page, 'Export margins Hindi');
  const left = group.getByLabel('बाएँ', { exact: true });
  await expect(group.getByLabel('ऊपर', { exact: true })).toBeVisible();
  await expect(group.getByRole('button', { name: 'न्यायालय के मानक पर लौटें' })).toBeVisible();
  await left.focus();
  await left.fill('4');
  await expect(left).toHaveAttribute('aria-invalid', 'true');
  const messageId = await left.getAttribute('aria-describedby');
  const message = page.locator(`[id="${messageId ?? ''}"]`);
  await expect(message).toHaveAttribute('role', 'alert');
  await expect(message).toHaveText('0.25 से 3 इंच तक दर्ज करें।');
  await expectVisibleFocus(page, 'Margins Hindi: Left with error');
});

test('a saved margin outside 0.25 to 3 inches is announced or tied to the margin fields (1280px)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  const title = 'Invented a11y saved margin';
  await openNewDraft(page, title);
  // The workspace writes the chosen type once as it opens. Wait until that save is finished ("Saved") before putting
  // the older margins in the store, so its base meta cannot land over them and hide the note.
  await expect(page.locator('.draft-header__saved')).toHaveText(/^Saved/);
  await setStoredMargins(page, title, { topIn: 3.15, bottomIn: 1, leftIn: 1.75, rightIn: 0.5 });
  await page.reload();
  await signIn(page);
  await reopenDraft(page, title);
  await openExport(page);
  await openMore(page);

  const note = page.getByText('A saved margin of 3.15 in was outside 0.25 to 3 in, so the court default is used.');
  await expect(note).toBeVisible();
  const announced: boolean = await note.evaluate((el) => {
    const node = el as unknown as {
      getAttribute(name: string): string | null;
      id: string;
      ownerDocument: {
        querySelectorAll(selector: string): ArrayLike<{ getAttribute(name: string): string | null }>;
      };
    };
    const role = node.getAttribute('role') ?? '';
    const live = node.getAttribute('aria-live');
    const id = node.id;
    const referenced = id !== ''
      && Array.from(node.ownerDocument.querySelectorAll('[aria-describedby]'))
        .some((one) => (one.getAttribute('aria-describedby') ?? '').split(/\s+/).includes(id));
    return ['alert', 'status', 'note', 'log'].includes(role) || (live !== null && live !== 'off') || referenced;
  });
  expect(announced, 'the saved-margin note is announced or tied to the margin fields').toBe(true);
});
